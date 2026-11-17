import { ErrorGastos } from '../../gastos/errores'
import { armarCorreo, PLANTILLAS, type IdPlantilla } from './lib/dominio/notificaciones'
import { ahora, hoy } from './lib/dominio/calendario'
import { COM, NOTARIAS, regionalDe } from './lib/datos/catalogos'
import type { EntradaGestion, DatosNuevoCaso } from './lib/dominio/motor'
import type { Caso, Escritura, Usuario } from './lib/dominio/tipos'

// =====================================
// LO QUE LLEGA DEL NAVEGADOR
// En el prototipo la pantalla arma la gestión completa: el correo (plantilla llena, destinatarios,
// cuerpo), el texto de la trazabilidad, quién, cuándo y desde dónde. En el servidor no se confía en
// eso: aquí se toman solo los campos permitidos y el servidor pone el resto.
//   · quién (usuarioId), cuándo (fechaHora, hoyIso), origen y lote: los pone el servidor;
//   · el correo: llega solo { plantilla, anexos, observacion } y se arma con armarCorreo, igual que
//     la pantalla (notaría del caso, firma de la analista, matrículas del contrato). Así nadie puede
//     mandar un correo a otra dirección ni con otro texto desde el buzón de Finalizaciones;
//   · los cambios de datos: la trazabilidad se calcula aquí (detalleCambios de la ficha).
// =====================================

type Cualquiera = Record<string, unknown>
const texto = (v: unknown, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : undefined)
const fecha = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined)
const listaTextos = (v: unknown, max = 50) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, max).map(x => x.slice(0, 200)) : undefined)
const sinVacios = <T extends Cualquiera>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

// Campos de la escritura que se registran con una gestión o al editar los datos (tipos.ts Escritura)
const CAMPOS_ESCRITURA: (keyof Escritura)[] = [
  'notariaId', 'notariaNombre', 'notariaCorreo', 'notariaTelefonos', 'notariaDireccion', 'protocolista', 'apoderadoId',
  'numeroEscritura', 'fechaEscritura', 'fechaFirmaAcordada', 'orip', 'turno', 'corresponsal', 'fechaProgramacion',
  'firmanteTipo', 'firmanteNombre', 'firmanteTelefono', 'fechaFirmaApoderado', 'fechaFirmaLocatario',
  'recepcionMinutaConfirmada', 'valorNegociacionPrivada', 'notariaApoyaPazSalvos', 'listasEstado', 'tipoCorreccion',
  'radicacionCorreccion', 'finCorreccion', 'soporteMutacion', 'numeroRadicadoMutacion'
]
const datosEscritura = (v: unknown): Partial<Escritura> | undefined => {
  if (!v || typeof v !== 'object') return undefined
  const o = v as Cualquiera
  const r: Cualquiera = {}
  for (const k of CAMPOS_ESCRITURA) {
    const x = o[k]
    if (x === null || typeof x === 'boolean' || typeof x === 'number' || (typeof x === 'string' && x.length <= 300)) r[k] = x
  }
  return Object.keys(r).length ? (r as Partial<Escritura>) : undefined
}

// ── Correo de la gestión (armado en el servidor) ──

export type PedidoCorreo = { plantilla: IdPlantilla, anexos?: string[], observacion?: string, escritura?: Partial<Escritura> }

export const leerPedidoCorreo = (v: unknown): PedidoCorreo | undefined => {
  if (!v || typeof v !== 'object') return undefined
  const o = v as Cualquiera
  if (typeof o.plantilla !== 'string' || !(o.plantilla in PLANTILLAS)) throw new ErrorGastos(`Plantilla de correo no válida: ${String(o.plantilla)}`)
  return { plantilla: o.plantilla as IdPlantilla, anexos: listaTextos(o.anexos, 20), observacion: texto(o.observacion, 2000), escritura: datosEscritura(o.escritura) }
}

// Equivalente a correoDe + notif de la pantalla del prototipo (components/notificaciones.tsx y gestion-guiada.tsx)
export const armarNotificacion = (pedido: PedidoCorreo, caso: Caso, hermanos: Caso[], usuarios: Usuario[]) => {
  const c = pedido.escritura ? { ...caso, escritura: { ...caso.escritura, ...pedido.escritura } } : caso
  const n = NOTARIAS.find(x => x.id === c.escritura.notariaId)
  const analista = usuarios.find(u => u.id === c.analistaId)
  const delContrato = [caso, ...hermanos].filter(x => x.contratos.some(k => caso.contratos.includes(k)))
  const correo = armarCorreo(pedido.plantilla, c, {
    nombre: n?.nombre ?? c.escritura.notariaNombre,
    telefonos: c.escritura.notariaTelefonos ?? n?.telefonos,
    correo: c.escritura.notariaCorreo ?? n?.correo,
    protocolista: c.escritura.protocolista,
    direccion: c.escritura.notariaDireccion ?? n?.direccion
  }, {
    comercial: c.comerciales.map(k => COM[k]?.correo ?? ''),
    firma: analista ? { nombre: analista.nombre, cargo: analista.cargo, correo: analista.correo } : undefined,
    matriculas: [...new Set(delContrato.map(x => x.matricula))],
    anexos: pedido.anexos,
    observacion: pedido.observacion
  })
  if (!correo.para.length) return undefined
  return { plantilla: correo.plantilla, asunto: correo.asunto, para: correo.para, cc: correo.cc, adjuntos: correo.adjuntos, cuerpo: correo.cuerpo, valores: correo.valores, automatica: true }
}

// ── Gestión ──

// Solo lo que una persona registra. Fuera: origen, notificacion (correo armado), clasificacionAuto y
// lote, que pone el servidor
export const leerEntradaGestion = (v: unknown): { entrada: EntradaGestion, correo?: PedidoCorreo } => {
  if (!v || typeof v !== 'object') throw new ErrorGastos('Envíe la gestión')
  const o = v as Cualquiera
  const contacto = o.contacto && typeof o.contacto === 'object' ? o.contacto as Cualquiera : null
  const agendar = o.agendarLlamada && typeof o.agendarLlamada === 'object' ? o.agendarLlamada as Cualquiera : null
  const escalamiento = o.escalamiento && typeof o.escalamiento === 'object' ? o.escalamiento : undefined
  const entrada = sinVacios({
    comentario: texto(o.comentario, 4000) ?? '',
    nuevaActividadId: texto(o.nuevaActividadId, 80),
    nuevoEstado: ['EN TRÁMITE', 'SUSPENDIDO', 'FINALIZADO', 'DESISTIDO'].includes(o.nuevoEstado as string) ? o.nuevoEstado as EntradaGestion['nuevoEstado'] : undefined,
    motivo: texto(o.motivo, 500),
    gestionARealizar: texto(o.gestionARealizar, 500),
    fechaReal: fecha(o.fechaReal),
    fechaBizagi: fecha(o.fechaBizagi),
    proximaGestion: fecha(o.proximaGestion),
    proximaBizagi: fecha(o.proximaBizagi),
    interno: typeof o.interno === 'boolean' ? o.interno : undefined,
    datos: datosEscritura(o.datos),
    agendarLlamada: agendar ? sinVacios({ fecha: fecha(agendar.fecha) ?? '', franja: texto(agendar.franja, 60) ?? '', nota: texto(agendar.nota, 500), tipo: texto(agendar.tipo, 30) as never }) : undefined,
    listas: ['CARGADO', 'RECHAZADO', 'RECHAZO_DEFINITIVO', 'APROBADO'].includes(o.listas as string) ? o.listas as EntradaGestion['listas'] : undefined,
    cancelarLlamada: o.cancelarLlamada === true ? true : undefined,
    llamadaRealizada: o.llamadaRealizada === true ? true : undefined,
    contacto: contacto ? sinVacios({ resultado: texto(contacto.resultado, 40) as never, intento: Number(contacto.intento) || 1, franja: texto(contacto.franja, 60) ?? '', fechaCompromiso: fecha(contacto.fechaCompromiso) }) : undefined,
    escaladoBanco: o.escaladoBanco === true ? true : undefined,
    docsFaltantes: listaTextos(o.docsFaltantes),
    // La tipificación del escalamiento la revisa errorEscalamiento de las reglas (validarGestion)
    escalamiento: escalamiento as EntradaGestion['escalamiento'],
    tipificacionIlocalizado: texto(o.tipificacionIlocalizado, 40) as EntradaGestion['tipificacionIlocalizado']
  }) as EntradaGestion
  return { entrada, correo: leerPedidoCorreo(o.correo) }
}

// Lo que el servidor agrega a toda operación: quién y cuándo, con su propio reloj
export const sello = (usuarioId: string) => ({ usuarioId, fechaHora: ahora(), hoyIso: hoy() })

// ── Caso nuevo ──

export const leerDatosNuevoCaso = (v: unknown, creacion: 'MANUAL' | 'MASIVO'): DatosNuevoCaso => {
  if (!v || typeof v !== 'object') throw new ErrorGastos('Envíe los datos del caso')
  const o = v as Cualquiera
  const contactos = Array.isArray(o.contactos) ? (o.contactos as Cualquiera[]).slice(0, 5).map(c => sinVacios({
    rol: c.rol === 'ADQUIRIENTE' ? 'ADQUIRIENTE' as const : undefined,
    nombre: texto(c.nombre, 200) ?? '', correo: texto(c.correo, 200) ?? '', telefono: texto(c.telefono, 30) ?? '', telefonoFijo: texto(c.telefonoFijo, 30)
  })) : []
  const mercurio = o.mercurio && typeof o.mercurio === 'object' ? o.mercurio as Caso['mercurio'] : undefined
  return sinVacios({
    creacion,
    mercurio,
    fechaAsignacion: fecha(o.fechaAsignacion) ?? '',
    flujoAsignacion: texto(o.flujoAsignacion, 60) as DatosNuevoCaso['flujoAsignacion'],
    prg: (texto(o.prg, 40) ?? '').trim().toUpperCase(),
    tipoContrato: o.tipoContrato === 'AO' ? 'AO' : 'LF',
    contratos: listaTextos(o.contratos, 10)?.map(x => x.trim()) ?? [],
    locatario: texto(o.locatario, 255) ?? '',
    tipoDocumento: o.tipoDocumento === 'NIT' ? 'NIT' : 'CC',
    documento: texto(o.documento, 20) ?? '',
    municipioLocatario: texto(o.municipioLocatario, 120) ?? '',
    contactos,
    comerciales: listaTextos(o.comerciales, 5) ?? [],
    opcionCompra: Number(o.opcionCompra) || 0,
    tipoInmueble: texto(o.tipoInmueble, 60) ?? '',
    descripcionInmueble: texto(o.descripcionInmueble, 1000) ?? '',
    matricula: texto(o.matricula, 50) ?? '',
    municipio: texto(o.municipio, 120) ?? '',
    // La regional sale del municipio, como en la creación del prototipo
    regional: regionalDe(texto(o.municipio, 120) ?? '') || (texto(o.regional, 60) ?? ''),
    responsableManualId: texto(o.responsableManualId, 40) ?? null,
    proximaGestionBizagi: fecha(o.proximaGestionBizagi) ?? null
  }) as DatosNuevoCaso
}

// ── Datos del caso (ficha) ──

// Los campos que edita la ficha del prototipo (components/ficha.tsx, Datos). La facturación solo la
// cambia la coordinación (la revisa la ruta)
export const CAMPOS_DATOS = ['mercurio', 'contactos', 'comerciales', 'tipoInmueble', 'descripcionInmueble', 'transferenciaTercero', 'adquiriente', 'escritura', 'honorarios', 'facturado', 'fechaFacturacion', 'numeroFactura', 'municipioLocatario', 'municipio', 'contratos', 'opcionCompra'] as const
export const CAMPOS_FACTURACION = ['honorarios', 'facturado', 'fechaFacturacion', 'numeroFactura']
const NOMBRES: Record<string, string> = { mercurio: 'documentos de Mercurio', contactos: 'contactos', comerciales: 'gerentes comerciales', tipoInmueble: 'tipo de inmueble', descripcionInmueble: 'descripción', transferenciaTercero: 'transferencia a tercero', adquiriente: 'adquiriente', escritura: 'escritura/registro', honorarios: 'honorarios', facturado: 'facturado', fechaFacturacion: 'fecha factura', numeroFactura: 'n.º factura', municipioLocatario: 'ciudad locatario', municipio: 'municipio', contratos: 'contratos', opcionCompra: 'opción de compra' }

// detalleCambios de la ficha del prototipo: texto legible de lo que cambió («Contacto 1, teléfono: … → …»)
const detalleCambios = (a: Caso, b: Caso, claves: string[]) => {
  const v = (x: unknown): string => (x == null || x === '' ? '(vacío)' : typeof x === 'boolean' ? (x ? 'Sí' : 'No') : Array.isArray(x) ? x.join(', ') || '(vacío)' : String(x))
  const out: string[] = []
  for (const k of claves) {
    if (k === 'contactos') {
      const n = Math.max(a.contactos.length, b.contactos.length)
      for (let i = 0; i < n; i++) {
        const x = a.contactos[i], y = b.contactos[i]
        if (!x && y) out.push(`Contacto agregado: ${[y.nombre, y.telefono, y.correo].filter(Boolean).join(' · ')}`)
        else if (x && !y) out.push(`Contacto quitado: ${[x.nombre, x.telefono, x.correo].filter(Boolean).join(' · ')}`)
        else if (x && y) for (const [c, t] of [['nombre', 'nombre'], ['telefono', 'teléfono'], ['correo', 'correo']] as const) if ((x[c] ?? '') !== (y[c] ?? '')) out.push(`Contacto ${i + 1}, ${t}: ${v(x[c])} → ${v(y[c])}`)
      }
    } else if (k === 'comerciales') out.push(`Gerente comercial: ${a.comerciales.map(id => COM[id]?.nombre ?? id).join(', ') || '(vacío)'} → ${b.comerciales.map(id => COM[id]?.nombre ?? id).join(', ') || '(vacío)'}`)
    else if (k === 'escritura' || k === 'mercurio') {
      const x = ((a as unknown as Cualquiera)[k] ?? {}) as Cualquiera, y = ((b as unknown as Cualquiera)[k] ?? {}) as Cualquiera
      for (const c of new Set([...Object.keys(x), ...Object.keys(y)])) if (JSON.stringify(x[c]) !== JSON.stringify(y[c])) out.push(`${NOMBRES[k]} · ${c}: ${v(x[c])} → ${v(y[c])}`)
    } else out.push(`${NOMBRES[k] ?? k}: ${v((a as unknown as Cualquiera)[k])} → ${v((b as unknown as Cualquiera)[k])}`)
  }
  return out.join('; ')
}

// Del cuerpo de la petición a { patch, resumen }: solo campos de la ficha, solo los que cambiaron
export const leerCambioDatos = (v: unknown, caso: Caso) => {
  if (!v || typeof v !== 'object') throw new ErrorGastos('Envíe los cambios')
  const o = v as Cualquiera
  const patch: Cualquiera = {}
  for (const k of CAMPOS_DATOS) {
    if (!(k in o)) continue
    const valor = k === 'escritura' ? { ...caso.escritura, ...datosEscritura(o[k]) } : o[k]
    if (JSON.stringify(valor) !== JSON.stringify((caso as unknown as Cualquiera)[k])) patch[k] = valor
  }
  const correoMalo = Array.isArray(patch.contactos) && (patch.contactos as Cualquiera[]).find(c => typeof c.correo === 'string' && c.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.correo))
  if (correoMalo) throw new ErrorGastos(`Correo no válido: ${String(correoMalo.correo)}`)
  const despues = { ...caso, ...patch } as Caso
  if (despues.transferenciaTercero && !despues.adquiriente?.trim()) throw new ErrorGastos('Indica el nombre del adquiriente.')
  if (typeof patch.municipio === 'string') patch.regional = regionalDe(patch.municipio)
  const claves = Object.keys(patch).filter(k => k !== 'regional')
  return { patch: patch as Partial<Caso>, claves, resumen: detalleCambios(caso, despues, claves) }
}

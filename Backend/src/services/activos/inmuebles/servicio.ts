import { Op as Sq, QueryTypes } from 'sequelize'
import { db } from '../../../config/db'
import { ErrorGastos } from '../../gastos/errores'
import ActivosCasos from '../../../models/activos/casos'
import ActivosAusencias from '../../../models/activos/ausencias'
import ActivosPerfilesLinea from '../../../models/activos/perfilesLinea'
import ActivosComerciales from '../../../models/activos/comerciales'
import ActivosCambiosConfig from '../../../models/activos/cambiosConfig'
import { nuevoId, type EntradaGestion } from './lib/dominio/motor'
import { hoy } from './lib/dominio/calendario'
import { aplicarCambio, type CambioConfig } from './lib/datos/configuracion'
import { registrarComercial } from './lib/datos/catalogos'
import { ACT } from './lib/dominio/actividades'
import type { Caso, EstadoDocumento } from './lib/dominio/tipos'
import { ejecutar, type OpEntrada } from './ejecutar'
import { hermanosDe } from './reductor'
import { leerCasosPorId } from './persistencia'
import { refrescarDerivados } from './derivados'
import { sincronizarActividadesInmuebles } from './actividades'
import { idDeNodex } from './usuarios'
import {
  acceso, coordina, esBanco, exigirAcceso, exigirCargarDocumento, exigirCoordinacion, exigirOperativa, exigirRevisarDocumento,
  paraQuienPide, type Contexto
} from './acceso'
import { armarNotificacion, CAMPOS_FACTURACION, leerCambioDatos, leerDatosNuevoCaso, leerEntradaGestion, sello } from './entrada'

// =====================================
// SERVICIO DE LA API DE INMUEBLES (/api/activos/inmuebles)
// Cada acción: permiso del perfil → ejecutar() (candado, permiso sobre el caso, validación de las
// reglas, aplicar y guardar). Nunca se llama aplicar() directo.
// =====================================

const unCaso = (casos: Caso[], codigo: string) => {
  const c = casos.find(x => x.codigo === codigo)
  if (!c) throw new ErrorGastos('No existe el caso', 404)
  return c
}

// ── Lectura ──

export type FiltrosCasos = { alcance?: string, estado?: string, actividad?: string, analista?: string, buscar?: string, pagina?: number, tamano?: number }

// Lista con los indicadores precalculados. Cada persona ve lo que el prototipo le muestra: la
// coordinación, el banco y las abogadas todo; la analista sus casos, los que cubre, los de
// contingencia y aquellos en los que participó
export const listarCasos = async (ctx: Contexto, f: FiltrosCasos) => {
  const condiciones: string[] = ['c.linea_id = :lineaId']
  const r: Record<string, unknown> = { lineaId: ctx.lineaId, yo: ctx.usuario ? Number(ctx.usuario.id) : 0, yoTexto: ctx.usuario?.id ?? '' }
  const veTodo = coordina(ctx) || esBanco(ctx) || ctx.usuario?.rol === 'ABOGADO'
  if (!veTodo) {
    if (!ctx.usuario) return { total: 0, casos: [] }
    r.cubiertos = ctx.cubiertos.length ? ctx.cubiertos.map(Number) : [0]
    r.companeras = ctx.usuarios.filter(u => u.grupo === 'CONTACTO').map(u => Number(u.id))
    condiciones.push(`(
      c.analista_id = :yo OR c.analista_id IN (:cubiertos)
      OR (${ctx.usuario.grupo === 'CONTACTO' && ctx.usuario.rol === 'ANALISTA' ? `a.etapa = 'CONTACTO CON EL LOCATARIO' AND c.analista_id IN (:companeras)` : 'FALSE'})
      OR EXISTS (SELECT 1 FROM activos_gestiones g WHERE g.caso_id = c.id AND g.usuario_id = :yo)
      OR c.datos->'historial' @> jsonb_build_array(jsonb_build_object('analistaId', CAST(:yoTexto AS text)))
      OR c.datos->'solicitudPortal'->>'tipo' = 'JURIDICA'
    )`)
  }
  if (f.alcance === 'mios' && ctx.usuario) { condiciones.push('(c.analista_id = :yo OR c.analista_id IN (:cubiertos2))'); r.cubiertos2 = ctx.cubiertos.length ? ctx.cubiertos.map(Number) : [0] }
  if (f.estado) { condiciones.push('c.estado = :estado'); r.estado = f.estado }
  if (f.actividad) { condiciones.push('a.codigo = :actividad'); r.actividad = f.actividad }
  if (f.analista) { condiciones.push('c.analista_id = :analista'); r.analista = Number(f.analista) || 0 }
  if (f.buscar?.trim()) {
    condiciones.push(`(c.codigo ILIKE :b OR c.locatario ILIKE :b OR c.documento ILIKE :b OR c.matricula ILIKE :b
      OR EXISTS (SELECT 1 FROM activos_inm_contratos k WHERE k.caso_id = c.id AND k.contrato_digitos LIKE :bd)
      OR EXISTS (SELECT 1 FROM activos_inm_prg p WHERE p.caso_id = c.id AND p.prg ILIKE :b))`)
    r.b = `%${f.buscar.trim()}%`
    r.bd = `%${f.buscar.replace(/\D/g, '') || '¤'}%`
  }
  const donde = condiciones.join(' AND ')
  const tamano = Math.min(Math.max(Number(f.tamano) || 50, 1), 500)
  const pagina = Math.max(Number(f.pagina) || 1, 1)
  const desde = `FROM activos_casos c LEFT JOIN activos_actividades a ON a.id = c.actividad_id WHERE ${donde}`
  const [{ total }] = await db.query<{ total: number }>(`SELECT count(*)::int AS total ${desde}`, { replacements: r, type: QueryTypes.SELECT })
  const ids = await db.query<{ id: number, participo: boolean }>(`
    SELECT c.id, EXISTS (SELECT 1 FROM activos_gestiones g WHERE g.caso_id = c.id AND g.usuario_id = :yo) AS participo
    ${desde} ORDER BY c.proxima_gestion ASC NULLS LAST, c.id ASC LIMIT :tamano OFFSET :desplazamiento`,
  { replacements: { ...r, tamano, desplazamiento: (pagina - 1) * tamano }, type: QueryTypes.SELECT })
  // Los indicadores dependen del día: los de un día anterior se recalculan antes de responder
  await refrescarDerivados(ids.map(x => x.id))
  const filas = await ActivosCasos.findAll({ where: { id: { [Sq.in]: ids.map(x => x.id) } }, attributes: ['id', 'codigo', 'datos', 'derivados'] })
  const casos = ids.map(({ id, participo }) => {
    const f = filas.find(x => x.id === id)!
    const caso = { ...(f.datos as unknown as Caso), codigo: f.codigo, gestiones: [], documentos: [] }
    return { caso, derivados: f.derivados, acceso: acceso(ctx, caso, participo) }
  }).filter(x => x.acceso)
  return { total, pagina, tamano, casos }
}

export const fichaCaso = async (ctx: Contexto, codigo: string) => {
  const fila = await ActivosCasos.findOne({ where: { lineaId: ctx.lineaId, codigo }, attributes: ['id'] })
  if (!fila) throw new ErrorGastos('No existe el caso', 404)
  await refrescarDerivados([fila.id])
  const [caso] = await leerCasosPorId([fila.id])
  const nivel = exigirAcceso(ctx, caso, 'consulta')
  const conDerivados = await ActivosCasos.findByPk(fila.id, { attributes: ['derivados'] })
  return { caso: paraQuienPide(ctx, caso), derivados: conDerivados?.derivados ?? null, acceso: nivel }
}

// ── Acciones sobre casos ──

export const crearCaso = async (ctx: Contexto, usuarioId: string, cuerpo: Record<string, unknown>) => {
  exigirOperativa(ctx)
  const datos = leerDatosNuevoCaso(cuerpo.datos ?? cuerpo, 'MANUAL')
  const r = await ejecutar({ t: 'crear', datos, ...sello(usuarioId), notificar: cuerpo.notificar !== false } as OpEntrada)
  return r.casos.find(c => c.prgs.at(-1)?.prg === datos.prg) ?? r.casos[0]
}

// Cargue masivo de la pantalla «Nuevo caso»: cada caso en su propia transacción; los que fallan se informan
export const crearVarios = async (ctx: Contexto, usuarioId: string, lista: unknown) => {
  exigirOperativa(ctx)
  if (!Array.isArray(lista) || !lista.length) throw new ErrorGastos('Envíe la lista de casos')
  if (lista.length > 500) throw new ErrorGastos('Máximo 500 casos por cargue')
  const creados: string[] = []
  const errores: { fila: number, error: string }[] = []
  for (const [i, item] of lista.entries()) {
    try {
      const datos = leerDatosNuevoCaso(item, 'MASIVO')
      const r = await ejecutar({ t: 'crear', datos, ...sello(usuarioId), notificar: true } as OpEntrada)
      creados.push(r.casos.find(c => c.prgs.at(-1)?.prg === datos.prg)?.codigo ?? r.codigos[0])
    } catch (e) {
      errores.push({ fila: i + 1, error: e instanceof Error ? e.message : String(e) })
    }
  }
  return { creados, errores }
}

// Una gestión en uno o varios casos (gestión masiva: mismo lote). Cada caso en su transacción
export const gestionar = async (ctx: Contexto, usuarioId: string, codigos: string[], cuerpo: unknown) => {
  exigirOperativa(ctx)
  const { entrada, correo } = leerEntradaGestion(cuerpo)
  const unicos = [...new Set(codigos.filter(c => typeof c === 'string'))].slice(0, 500)
  if (!unicos.length) throw new ErrorGastos('Indique el caso')
  if (unicos.length > 1) entrada.lote = nuevoId('lote')
  const ok: string[] = []
  const errores: { codigo: string, error: string, status?: number }[] = []
  for (const codigo of unicos) {
    try {
      await ejecutar({ t: 'gestion', codigo, e: { ...entrada }, ...sello(usuarioId) }, undefined, (op, casos, mundo) => {
        const caso = unCaso(casos, codigo)
        exigirAcceso(ctx, caso, 'gestion')
        // El correo lo arma el servidor con la plantilla (nunca el que mande el navegador)
        if (correo && op.t === 'gestion') {
          const notificacion = armarNotificacion(correo, caso, hermanosDe(mundo, codigo), mundo.usuarios)
          op.e = { ...op.e, notificacion } as EntradaGestion
        }
      })
      ok.push(codigo)
    } catch (e) {
      errores.push({ codigo, error: e instanceof Error ? e.message : String(e), status: (e as ErrorGastos).status })
    }
  }
  // Una sola gestión que falla se responde como error (no como «0 de 1»)
  if (unicos.length === 1 && errores.length) throw new ErrorGastos(errores[0].error, errores[0].status ?? 400)
  return { ok, errores, lote: entrada.lote ?? null }
}

export const actualizarDatos = async (ctx: Contexto, usuarioId: string, codigo: string, cuerpo: unknown) =>
  ejecutar({ t: 'datos', codigo, patch: {}, resumen: '', ...sello(usuarioId) }, undefined, (op, casos) => {
    const caso = unCaso(casos, codigo)
    exigirAcceso(ctx, caso, 'gestion')
    const { patch, claves, resumen } = leerCambioDatos(cuerpo, caso)
    if (!claves.length) throw new ErrorGastos('No hay cambios para guardar')
    if (claves.some(k => CAMPOS_FACTURACION.includes(k))) exigirCoordinacion(ctx)
    if (op.t === 'datos') { op.patch = patch; op.resumen = resumen }
  })

// Revisión de los documentos de Mercurio (components/documentos.tsx): el resumen empieza por «Revisión de
// Mercurio», que es lo que el reductor usa para el aviso al banco (PM) cuando faltan
export const revisarMercurio = async (ctx: Contexto, usuarioId: string, codigo: string, cuerpo: Record<string, unknown>) =>
  ejecutar({ t: 'datos', codigo, patch: {}, resumen: '', ...sello(usuarioId) }, undefined, (op, casos) => {
    const caso = unCaso(casos, codigo)
    exigirAcceso(ctx, caso, 'gestion')
    const m = cuerpo.mercurio as Record<string, unknown> | undefined
    if (!m || typeof m !== 'object') throw new ErrorGastos('Envíe la revisión de Mercurio')
    const mercurio = { contrato: !!m.contrato, escritura: !!m.escritura, anexo: !!m.anexo, cesion: m.cesion === null ? null : !!m.cesion }
    const noAportado = Array.isArray(cuerpo.mercurioNoAportado) ? (cuerpo.mercurioNoAportado as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 10) : []
    const completa = cuerpo.mercurioRevisionCompleta === true
    const cesionAplica = cuerpo.cesionAplica === null || cuerpo.cesionAplica === undefined ? caso.cesionAplica ?? null : !!cuerpo.cesionAplica
    const cargados = (['contrato', 'escritura', 'anexo', 'cesion'] as const).filter(k => mercurio[k] === true)
    const partes = [cargados.length && `cargados: ${cargados.join(', ')}`, noAportado.length && `no encontrados: ${noAportado.join(', ')}`].filter(Boolean)
    if (op.t === 'datos') {
      op.patch = { mercurio, mercurioNoAportado: noAportado, cesionAplica, mercurioRevisionCompleta: completa }
      op.resumen = `Revisión de Mercurio ${completa ? 'completada' : 'guardada'}: ${partes.join(' · ') || 'sin cambios'}.`
    }
  })

// El banco cambia el PRG: se agrega al caso (el último es el actual)
export const agregarPrg = async (ctx: Contexto, usuarioId: string, codigo: string, prgPedido: unknown) => {
  const prg = typeof prgPedido === 'string' ? prgPedido.trim().toUpperCase() : ''
  if (!prg || prg.length > 40) throw new ErrorGastos('Indique el PRG')
  const [repetido] = await db.query(`SELECT 1 FROM activos_inm_prg WHERE upper(prg) = :prg LIMIT 1`, { replacements: { prg }, type: QueryTypes.SELECT })
  if (repetido) throw new ErrorGastos('Este PRG ya está registrado en otro caso.')
  return ejecutar({ t: 'datos', codigo, patch: {}, resumen: '', ...sello(usuarioId) }, undefined, (op, casos) => {
    const caso = unCaso(casos, codigo)
    exigirAcceso(ctx, caso, 'gestion')
    if (op.t === 'datos') {
      op.patch = { prgs: [...caso.prgs, { ...caso.prgs[caso.prgs.length - 1], prg, fecha: hoy() }] }
      op.resumen = `Banco cambia PRG: ${caso.prgs.at(-1)?.prg ?? '—'} → ${prg}`
    }
  })
}

export const reasignar = async (ctx: Contexto, usuarioId: string, codigo: string, cuerpo: Record<string, unknown>) => {
  exigirCoordinacion(ctx)
  const nuevo = cuerpo.nuevoId === null ? null : String(cuerpo.nuevoId ?? '')
  const motivo = typeof cuerpo.motivo === 'string' ? cuerpo.motivo.trim().slice(0, 500) : ''
  if (!motivo) throw new ErrorGastos('Indique el motivo de la reasignación')
  if (nuevo !== null && !ctx.usuarios.some(u => u.id === nuevo)) throw new ErrorGastos('La persona no tiene perfil en la línea')
  return ejecutar({ t: 'reasignar', codigo, nuevoId: nuevo, usuarioId, motivo, fecha: hoy() })
}

// Registro del documento (el archivo en Azure llega en la etapa 3)
export const registrarDocumento = async (ctx: Contexto, usuarioId: string, codigo: string, cuerpo: Record<string, unknown>) => {
  const tipo = String(cuerpo.tipo ?? '')
  exigirCargarDocumento(ctx, tipo)
  const nombreArchivo = typeof cuerpo.nombreArchivo === 'string' ? cuerpo.nombreArchivo.trim().slice(0, 255) : ''
  if (!nombreArchivo) throw new ErrorGastos('Indique el nombre del archivo')
  const tamanoKb = Math.max(0, Math.round(Number(cuerpo.tamanoKb) || 0))
  if (tamanoKb > 10 * 1024) throw new ErrorGastos('El archivo puede pesar máximo 10 MB')
  return ejecutar({ t: 'doc', codigo, doc: { id: nuevoId('d'), tipo, nombreArchivo, tamanoKb, origen: 'GPA', cargadoPor: usuarioId, fechaCarga: hoy(), estado: 'POR REVISAR' } }, undefined, (_op, casos) => {
    exigirAcceso(ctx, unCaso(casos, codigo), 'gestion')
  })
}

const ESTADOS_REVISION: EstadoDocumento[] = ['POR REVISAR', 'REVISADO', 'FALTA', 'RECHAZADO']
export const revisarDocumento = async (ctx: Contexto, usuarioId: string, codigo: string, docId: string, cuerpo: Record<string, unknown>) => {
  const estado = cuerpo.estado as EstadoDocumento
  if (!ESTADOS_REVISION.includes(estado)) throw new ErrorGastos('Estado de revisión no válido')
  const obs = typeof cuerpo.observacion === 'string' ? cuerpo.observacion.trim().slice(0, 1000) : undefined
  const checklist = cuerpo.checklist && typeof cuerpo.checklist === 'object'
    ? Object.fromEntries(Object.entries(cuerpo.checklist as Record<string, unknown>).slice(0, 50).map(([k, v]) => [k.slice(0, 100), v === true]))
    : undefined
  return ejecutar({ t: 'revisar', codigo, docId, estado, obs, usuarioId, fecha: hoy(), checklist }, undefined, (_op, casos) => {
    const caso = unCaso(casos, codigo)
    exigirAcceso(ctx, caso, 'consulta')
    const doc = caso.documentos.find(d => d.id === docId)
    if (!doc) throw new ErrorGastos('El documento no existe en el caso', 404)
    exigirRevisarDocumento(ctx, doc.tipo)
  })
}

// ── Equipo: ausencias y horarios (coordinación) ──

export const listarAusencias = async (ctx: Contexto) =>
  ActivosAusencias.findAll({ where: { lineaId: ctx.lineaId }, order: [['desde', 'DESC']], limit: 200 })

export const registrarAusencia = async (ctx: Contexto, porId: number, cuerpo: Record<string, unknown>) => {
  exigirCoordinacion(ctx)
  const usuarioId = idDeNodex(String(cuerpo.usuarioId ?? ''))
  const reemplazoId = idDeNodex(String(cuerpo.reemplazoId ?? ''))
  const desde = String(cuerpo.desde ?? '')
  const hasta = String(cuerpo.hasta ?? '')
  const motivo = typeof cuerpo.motivo === 'string' ? cuerpo.motivo.trim().slice(0, 300) : ''
  const enLinea = (id: number | null) => !!id && ctx.usuarios.some(u => u.id === String(id))
  if (!enLinea(usuarioId) || !enLinea(reemplazoId) || usuarioId === reemplazoId) throw new ErrorGastos('Elija la persona ausente y quien la cubre (dos personas de la línea)')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta) || hasta < desde) throw new ErrorGastos('Fechas no válidas')
  if (!motivo) throw new ErrorGastos('Indique el motivo')
  return ActivosAusencias.create({ lineaId: ctx.lineaId, usuarioId, reemplazoId, desde, hasta, motivo, creadaPor: porId })
}

export const terminarAusencia = async (ctx: Contexto, id: number) => {
  exigirCoordinacion(ctx)
  const a = await ActivosAusencias.findOne({ where: { id, lineaId: ctx.lineaId } })
  if (!a) throw new ErrorGastos('No existe la ausencia', 404)
  if (!a.terminadaEl) await a.update({ terminadaEl: hoy() })
  return a
}

export const fijarHorario = async (ctx: Contexto, usuarioId: number, cuerpo: unknown) => {
  exigirCoordinacion(ctx)
  let horario: Record<string, unknown> | null = null
  if (cuerpo && typeof cuerpo === 'object' && Object.keys(cuerpo).length) {
    const o = cuerpo as Record<string, unknown>
    const fraccion = Number(o.fraccion)
    const dias = Array.isArray(o.dias) ? [...new Set((o.dias as unknown[]).map(Number).filter(d => d >= 0 && d <= 6))] : []
    const hora = (v: unknown) => (typeof v === 'string' && /^\d{2}:\d{2}$/.test(v) ? v : null)
    if (!(fraccion > 0 && fraccion <= 1) || !dias.length || !hora(o.entrada) || !hora(o.salida)) throw new ErrorGastos('Horario no válido')
    horario = { fraccion, dias, entrada: o.entrada, salida: o.salida, ...(typeof o.nota === 'string' && o.nota.trim() ? { nota: o.nota.trim().slice(0, 200) } : {}) }
  }
  const [n] = await ActivosPerfilesLinea.update({ horario }, { where: { lineaId: ctx.lineaId, usuarioId, activo: true } })
  if (!n) throw new ErrorGastos('La persona no tiene perfil en la línea', 404)
  return horario
}

// ── Configuración (coordinación) ──

export const listarConfiguracion = async (ctx: Contexto) =>
  ActivosCambiosConfig.findAll({ where: { lineaId: ctx.lineaId }, order: [['id', 'ASC']] })

// Igual que el prototipo: el cambio se aplica sobre las reglas en memoria y queda guardado para
// reaplicarlo al arrancar. Notarías y comerciales no van por aquí: se editan en sus tablas
const TIPOS_CAMBIO = ['actividad', 'actividad-nueva', 'actividad-retirar', 'plantilla', 'catalogo', 'parametro', 'factura-mes']
export const guardarCambioConfig = async (ctx: Contexto, porId: number, cuerpo: Record<string, unknown>) => {
  exigirCoordinacion(ctx)
  const cambio = cuerpo.cambio as CambioConfig | undefined
  if (!cambio || typeof cambio !== 'object' || !TIPOS_CAMBIO.includes((cambio as { c?: string }).c ?? '')) throw new ErrorGastos('Cambio de configuración no válido')
  if (cambio.c === 'catalogo' && ['notarias', 'comerciales'].includes(cambio.cat)) throw new ErrorGastos('Las notarías y los comerciales se editan en su catálogo')
  if (JSON.stringify(cambio).length > 50_000) throw new ErrorGastos('El cambio es demasiado grande')
  const resumen = typeof cuerpo.resumen === 'string' ? cuerpo.resumen.slice(0, 500) : null
  const area = typeof cuerpo.area === 'string' ? cuerpo.area.slice(0, 40) : null
  return db.transaction(async transaction => {
    const fila = await ActivosCambiosConfig.create({ lineaId: ctx.lineaId, tipo: 'config', area, cambio, resumen, porId }, { transaction })
    // Si las reglas rechazan el cambio, no queda guardado
    aplicarCambio(cambio)
    await sincronizarActividadesInmuebles(transaction)
    return fila
  })
}

// Gerente comercial nuevo (desde la creación de casos): queda en el catálogo del banco de la línea
export const crearComercial = async (ctx: Contexto, cuerpo: Record<string, unknown>) => {
  exigirOperativa(ctx)
  const nombre = typeof cuerpo.nombre === 'string' ? cuerpo.nombre.trim().slice(0, 200) : ''
  const correo = typeof cuerpo.correo === 'string' ? cuerpo.correo.trim().toLowerCase().slice(0, 200) : ''
  if (!nombre) throw new ErrorGastos('Indique el nombre')
  if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo)) throw new ErrorGastos('Correo no válido')
  return db.transaction(async transaction => {
    const [{ n }] = await db.query<{ n: number }>(`SELECT COALESCE(MAX(NULLIF(regexp_replace(codigo, '\\D', '', 'g'), '')::int), 0) + 1 AS n FROM activos_comerciales`, { type: QueryTypes.SELECT, transaction })
    const linea = await db.model('ActivosLineas').findByPk(ctx.lineaId, { transaction }) as unknown as { clienteEmpresarialId: number | null }
    const fila = await ActivosComerciales.create({ codigo: `com-${n}`, nombre, correo: correo || null, clienteEmpresarialId: linea?.clienteEmpresarialId ?? null }, { transaction })
    registrarComercial({ id: fila.codigo, nombre, correo })
    return { id: fila.codigo, nombre, correo }
  })
}

// Datos para las pantallas: personas de la línea, actividades vigentes y quién soy
export const sesionInmuebles = (ctx: Contexto) => ({
  usuario: ctx.usuario,
  general: ctx.general,
  coordina: coordina(ctx),
  cubiertos: ctx.cubiertos,
  usuarios: ctx.usuarios,
  actividades: Object.values(ACT).map(a => ({ id: a.id, nombre: a.nombre, etapa: a.etapa, orden: a.orden, grupo: a.grupo, responsable: a.responsable }))
})

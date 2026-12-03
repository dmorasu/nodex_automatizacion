import ExcelJS from 'exceljs'
import XLSX from 'xlsx'
import { Op, QueryTypes, type Transaction } from 'sequelize'
import { db } from '../config/db'
import SolicitudTramites from '../models/solicitudTramites'
import Clientes from '../models/clientes'
import Operaciones from '../models/operaciones'
import Entidad from '../models/entidad'
import Tramites from '../models/tramite'
import Bolsas from '../models/gastos/bolsas'
import TiposGasto from '../models/gastos/tiposGasto'
import FormasPago from '../models/gastos/formasPago'
import Terceros from '../models/gastos/terceros'
import { crearGastoEnTransaccion, validarGasto, type DatosGasto } from './gastos/solicitudesGasto'
import { ErrorGastos } from './gastos/errores'
import { TIPOS_BOLSA } from './gastos/constantes'
import { ubicarEnSegundoPlano, ubicarManual } from './mensajeria/ubicacion'
import { anotarDependenciaAlCrear, enviosRelacionables, type EnvioRelacionable } from './dependenciaEnvio'
import { MAXIMO_PLACAS, separarPlacas, textoDePlacas } from './placasTramite'

// =====================================
// CARGUE MASIVO DE TRÁMITES EN PANTALLA
// El usuario arma las filas en pantalla (a mano, pegando desde Excel o importando el archivo),
// las valida y las guarda. Cada fila es un trámite y, si se marca, su gasto. Se guarda todo o
// nada en una transacción. Los catálogos se eligen por nombre; aquí llegan ya como ids
// (el cliente puede venir como identificación o nombre: se resuelve aquí).
// =====================================

export const MAXIMO_FILAS = 300

export type GastoDeFila = {
  tipoGastoId?: number | null
  bolsaId?: number | null
  formaPagoId?: number | null
  conceptoPago?: string | null
  valorSolicitado?: number | string | null
  transito?: string | null
  reembolsable?: boolean | null
  beneficiarioId?: number | null
  beneficiario?: { tipoIdentificacion?: string | null, identificacion?: string | null, nombre?: string | null } | null
  observacion?: string | null
}

export type FilaCargue = {
  clienteId?: number | null
  // Si no hay clienteId: identificación o nombre exacto del cliente (pegado o importado)
  clienteTexto?: string | null
  municipioId?: number | null
  operacionId?: number | null
  entidadId?: number | null
  tramiteId?: number | null
  detalle?: string | null
  direccion?: string | null
  placa?: string | null
  matricula?: string | null
  fechaEntregaResultado?: string | null
  documentosAportados?: string | null
  // ¿Depende de un envío de documentos? (como en el formulario). El envío puede quedar por relacionar
  dependeEnvio?: boolean | string | null
  envioTramiteId?: number | string | null
  gasto?: GastoDeFila | null
  // Lugar exacto elegido en Google al escribir la dirección (Gestión de Activos, como el formulario de
  // Trámites): se guarda tal cual en vez de ubicar la dirección en segundo plano
  ubicacion?: { latitud: number, longitud: number } | null
}

export type ResultadoFila = {
  fila: number
  errores: string[]
  avisos: string[]
  cliente: { id: number, nombre: string, identificacion: string | null } | null
  // Solo en las filas que dependen de un envío: los envíos de su placa o matrícula y el que queda
  // relacionado (el elegido o, si no eligió y hay uno solo, ese)
  envios: EnvioRelacionable[] | null
  envioTramiteId: number | null
}

const texto = (valor: unknown) => String(valor ?? '').trim()
const normalizar = (valor: unknown) => texto(valor).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').toUpperCase()
const fechaValida = (valor: string) => /^\d{4}-\d{2}-\d{2}$/.test(valor) && !Number.isNaN(new Date(`${valor}T12:00:00`).getTime())

// ── Catálogos para la pantalla ──

export const catalogosCargue = async (conGastos: boolean) => {
  const [operaciones, entidades, tramites, municipios, gastos] = await Promise.all([
    Operaciones.findAll({ attributes: ['id', 'nombreOperacion'], order: [['nombreOperacion', 'ASC']] }),
    Entidad.findAll({ attributes: ['id', 'nombreEntidad'], order: [['nombreEntidad', 'ASC']] }),
    Tramites.findAll({ where: { activo: true }, attributes: ['id', 'nombreTramite'], order: [['nombreTramite', 'ASC']] }),
    // Cada municipio una sola vez (la tabla tiene copias; se toma la de menor id, como el buscador)
    db.query<{ id: number, nombreMunicipio: string, departamento: string | null }>(`
      SELECT DISTINCT ON (UPPER(TRIM("nombreMunicipio")), UPPER(TRIM(departamento))) id, TRIM("nombreMunicipio") AS "nombreMunicipio", TRIM(departamento) AS departamento
      FROM "Municipios"
      ORDER BY UPPER(TRIM("nombreMunicipio")), UPPER(TRIM(departamento)), id
    `, { type: QueryTypes.SELECT }),
    conGastos
      ? Promise.all([
        // Generales y cajas menores: la pantalla lista las cajas solo con la forma de pago Caja menor
        Bolsas.findAll({ where: { activo: true, tipo: [TIPOS_BOLSA.GENERAL, TIPOS_BOLSA.CAJA_MENOR] }, attributes: ['id', 'nombre', 'tipo'], order: [['nombre', 'ASC']] }),
        TiposGasto.findAll({ where: { activo: true }, attributes: ['id', 'codigo', 'nombre'], order: [['id', 'ASC']] }),
        FormasPago.findAll({ where: { activo: true }, attributes: ['id', 'codigo', 'nombre'], order: [['nombre', 'ASC']] })
      ])
      : Promise.resolve(null)
  ])

  return {
    operaciones: operaciones.map(o => ({ id: o.id, nombre: o.nombreOperacion })),
    entidades: entidades.map(e => ({ id: e.id, nombre: e.nombreEntidad })),
    tramites: tramites.map(t => ({ id: t.id, nombre: t.nombreTramite })),
    municipios: municipios.map(m => ({ id: Number(m.id), nombre: m.nombreMunicipio, departamento: m.departamento })),
    gastos: gastos ? {
      bolsas: gastos[0].filter(b => b.tipo === TIPOS_BOLSA.GENERAL).map(b => ({ id: b.id, nombre: b.nombre })),
      cajas: gastos[0].filter(b => b.tipo === TIPOS_BOLSA.CAJA_MENOR).map(b => ({ id: b.id, nombre: b.nombre })),
      tiposGasto: gastos[1].map(t => ({ id: t.id, codigo: t.codigo, nombre: t.nombre })),
      formasPago: gastos[2].map(f => ({ id: f.id, codigo: f.codigo, nombre: f.nombre }))
    } : null
  }
}

// Clientes por nombre o identificación (selector de la pantalla)
export const buscarClientes = async (busqueda: string) => {
  const t = texto(busqueda)
  if (t.length < 2) return []
  const clientes = await Clientes.findAll({
    where: { [Op.or]: [{ nombreCliente: { [Op.iLike]: `%${t}%` } }, { identificacionCliente: { [Op.iLike]: `${t}%` } }] },
    attributes: ['id', 'nombreCliente', 'identificacionCliente'],
    order: [[db.literal(`"nombreCliente" ILIKE ${db.escape(`${t}%`)}`), 'DESC'], ['nombreCliente', 'ASC']],
    limit: 20
  })
  return clientes.map(c => ({ id: c.id, nombre: c.nombreCliente, identificacion: c.identificacionCliente ?? null }))
}

// ── Validación ──

// Los clientes que llegan como texto se buscan por identificación exacta o nombre exacto
const resolverClientes = async (filas: FilaCargue[]) => {
  const ids = [...new Set(filas.map(f => Number(f.clienteId)).filter(Boolean))]
  const textos = [...new Set(filas.filter(f => !f.clienteId && texto(f.clienteTexto)).map(f => texto(f.clienteTexto)))]

  const [porId, porTexto] = await Promise.all([
    ids.length ? Clientes.findAll({ where: { id: ids }, attributes: ['id', 'nombreCliente', 'identificacionCliente'] }) : [],
    textos.length
      ? Clientes.findAll({
        where: { [Op.or]: [{ identificacionCliente: textos }, { nombreCliente: { [Op.iLike]: { [Op.any]: textos } } }] },
        attributes: ['id', 'nombreCliente', 'identificacionCliente']
      })
      : []
  ])

  return (fila: FilaCargue) => {
    if (fila.clienteId) return { encontrados: porId.filter(c => c.id === Number(fila.clienteId)) }
    const t = texto(fila.clienteTexto)
    if (!t) return { encontrados: [] }
    const exactos = porTexto.filter(c => texto(c.identificacionCliente) === t)
    return { encontrados: exactos.length ? exactos : porTexto.filter(c => normalizar(c.nombreCliente) === normalizar(t)) }
  }
}

const esPlaca = (fila: FilaCargue) => Boolean(texto(fila.placa))

// Sí / Si / true / 1 (de la pantalla, lo pegado o el Excel)
export const dependeDeEnvio = (fila: FilaCargue) => {
  const v = fila.dependeEnvio
  return v === true || /^(s[ií]|true|1)$/i.test(texto(v))
}

// Envíos de documentos de cada placa o matrícula de las filas que dependen de uno (una consulta por placa)
const enviosDeLasFilas = async (filas: FilaCargue[]) => {
  const claveEnvio = (f: FilaCargue) => (texto(f.placa) ? `P:${normalizar(f.placa)}` : texto(f.matricula) ? `M:${normalizar(f.matricula)}` : null)
  const porClave = new Map<string, EnvioRelacionable[]>()
  for (const fila of filas) {
    const clave = claveEnvio(fila)
    if (!dependeDeEnvio(fila) || !clave || porClave.has(clave)) continue
    porClave.set(clave, await enviosRelacionables(clave.startsWith('P:') ? { placa: fila.placa } : { matricula: fila.matricula }))
  }
  return (fila: FilaCargue) => {
    const clave = claveEnvio(fila)
    return clave ? porClave.get(clave) ?? [] : []
  }
}

// Datos del gasto de la fila en el formato del módulo de gastos
const datosGasto = (fila: FilaCargue, operacionId: number, solicitudTramiteId: number | null): DatosGasto => {
  const g = fila.gasto!
  return {
    operacionId,
    bolsaId: Number(g.bolsaId),
    solicitudTramiteId,
    tipoGastoId: Number(g.tipoGastoId),
    formaPagoId: Number(g.formaPagoId),
    conceptoPago: texto(g.conceptoPago),
    valorSolicitado: Number(String(g.valorSolicitado ?? '').replace(/[^\d.]/g, '')),
    placa: textoDePlacas(separarPlacas(fila.placa)),
    matriculaInmobiliaria: texto(fila.matricula) || null,
    transito: texto(g.transito) || null,
    reembolsable: g.reembolsable ?? true,
    observacion: texto(g.observacion) || null,
    beneficiarioId: g.beneficiarioId ? Number(g.beneficiarioId) : null,
    beneficiario: g.beneficiarioId ? null : {
      tipoIdentificacion: texto(g.beneficiario?.tipoIdentificacion) || 'NIT',
      identificacion: texto(g.beneficiario?.identificacion),
      nombre: texto(g.beneficiario?.nombre)
    }
  }
}

// Revisa todas las filas sin guardar nada. Errores = no se puede guardar; avisos = se puede,
// pero conviene revisarlo (ej: ya hay un trámite abierto igual)
export const validarCargue = async (filas: FilaCargue[]) => {
  if (!filas.length) throw new ErrorGastos('Agregue al menos una fila')
  if (filas.length > MAXIMO_FILAS) throw new ErrorGastos(`Máximo ${MAXIMO_FILAS} trámites por cargue`)

  const [clientes, catalogos, abiertos, envios] = await Promise.all([
    resolverClientes(filas),
    Promise.all([
      Operaciones.findAll({ attributes: ['id'] }), Entidad.findAll({ attributes: ['id'] }),
      Tramites.findAll({ attributes: ['id', 'nombreTramite', 'activo'] }),
      db.query<{ id: number }>('SELECT id FROM "Municipios"', { type: QueryTypes.SELECT })
    ]),
    // Trámites abiertos (ni Finalizado ni Desistido) con alguna de las placas o la misma matrícula.
    // Las placas se cruzan con solicitud_tramite_placas: una fila por cada placa en común
    (async () => {
      const placas = [...new Set(filas.flatMap(f => separarPlacas(f.placa)))]
      const matriculas = [...new Set(filas.map(f => normalizar(f.matricula)).filter(Boolean))]
      if (!placas.length && !matriculas.length) return []
      return db.query<{ id: number, placa: string | null, matricula: string | null, tramiteId: number | null }>(`
        SELECT t.id, pt.placa, NULL AS matricula, t."tramiteId"
        FROM solicitud_tramite_placas pt
        JOIN "SolicitudTramites" t ON t.id = pt.solicitud_tramite_id
        LEFT JOIN "Estados" e ON e.id = t."estadoActualTramite"
        WHERE pt.placa IN (:placas) AND COALESCE(e."nombreEstado", '') NOT IN ('Finalizado', 'Desistido')
        UNION ALL
        SELECT t.id, NULL, UPPER(TRIM(t."matriculaInmobiliaria")), t."tramiteId"
        FROM "SolicitudTramites" t
        LEFT JOIN "Estados" e ON e.id = t."estadoActualTramite"
        WHERE UPPER(TRIM(t."matriculaInmobiliaria")) IN (:matriculas) AND COALESCE(e."nombreEstado", '') NOT IN ('Finalizado', 'Desistido')
      `, { replacements: { placas: placas.length ? placas : [''], matriculas: matriculas.length ? matriculas : [''] }, type: QueryTypes.SELECT })
    })(),
    enviosDeLasFilas(filas)
  ])
  const [operaciones, entidades, tramites, municipios] = catalogos
  const existe = (lista: { id?: number }[], id: unknown) => lista.some(x => Number(x.id) === Number(id))
  const nombreTramite = (id: unknown) => tramites.find(t => t.id === Number(id))?.nombreTramite ?? 'este tipo'

  const resultados: ResultadoFila[] = []
  for (const [i, fila] of filas.entries()) {
    const errores: string[] = []
    const avisos: string[] = []

    const { encontrados } = clientes(fila)
    if (!fila.clienteId && !texto(fila.clienteTexto)) errores.push('Falta el cliente')
    else if (!encontrados.length) errores.push(`No existe el cliente "${texto(fila.clienteTexto) || fila.clienteId}" (búsquelo por nombre o créelo primero)`)
    else if (encontrados.length > 1) errores.push(`Hay ${encontrados.length} clientes llamados "${texto(fila.clienteTexto)}": elíjalo en la lista`)

    if (!existe(municipios, fila.municipioId)) errores.push('Falta el municipio')
    if (!existe(operaciones, fila.operacionId)) errores.push('Falta la operación')
    if (!existe(entidades, fila.entidadId)) errores.push('Falta la entidad')
    if (!existe(tramites, fila.tramiteId)) errores.push('Falta el tipo de trámite')
    else if (tramites.find(t => Number(t.id) === Number(fila.tramiteId))?.activo === false) errores.push(`El tipo de trámite "${nombreTramite(fila.tramiteId)}" está inactivo`)
    if (!texto(fila.detalle)) errores.push('Falta el detalle')
    else if (texto(fila.detalle).length > 200) errores.push('El detalle supera 200 caracteres')
    if (!texto(fila.direccion)) errores.push('Falta la dirección')
    if (!fechaValida(texto(fila.fechaEntregaResultado))) errores.push('Falta la fecha de entrega del resultado')
    if (!texto(fila.placa) && !texto(fila.matricula)) errores.push('Falta la placa o la matrícula inmobiliaria')
    const placas = separarPlacas(fila.placa)
    if (texto(fila.placa) && !placas.length) errores.push(`"${texto(fila.placa)}" no es una placa válida`)
    if (placas.length > MAXIMO_PLACAS) errores.push(`Máximo ${MAXIMO_PLACAS} placas por trámite (hay ${placas.length})`)

    // Repetidos: en el mismo cargue y contra trámites abiertos del mismo tipo (con varias placas,
    // basta una en común)
    const matricula = esPlaca(fila) ? '' : normalizar(fila.matricula)
    const coincide = (otrasPlacas: string[], otraMatricula: string | null) =>
      esPlaca(fila) ? otrasPlacas.some(p => placas.includes(p)) : Boolean(matricula) && otraMatricula === matricula
    if (placas.length || matricula) {
      const repetida = filas.findIndex((otra, j) => j !== i && Number(otra.tramiteId) === Number(fila.tramiteId)
        && coincide(separarPlacas(otra.placa), esPlaca(otra) ? null : normalizar(otra.matricula)))
      if (repetida !== -1) avisos.push(`La fila ${repetida + 1} tiene la misma ${esPlaca(fila) ? 'placa' : 'matrícula'} y el mismo tipo de trámite`)
      const abierto = abiertos.find(t => Number(t.tramiteId) === Number(fila.tramiteId) && coincide(t.placa ? [t.placa] : [], t.matricula))
      if (abierto) avisos.push(`Ya existe el trámite #${abierto.id} abierto de ${nombreTramite(fila.tramiteId)} para esta ${esPlaca(fila) ? 'placa' : 'matrícula'}`)
    }

    // Gasto: mismas reglas que al crearlo uno por uno (sin guardar)
    if (fila.gasto) {
      try {
        if (!fila.gasto.bolsaId || !fila.gasto.tipoGastoId || !fila.gasto.formaPagoId) throw new ErrorGastos('el gasto necesita bolsa, tipo de gasto y forma de pago')
        await validarGasto(datosGasto(fila, Number(fila.operacionId) || 0, null))
      } catch (error) {
        errores.push(`Gasto: ${error instanceof ErrorGastos ? error.message : 'no se pudo validar'}`)
      }
    }

    // Envío de documentos: mismas reglas del formulario (envío de esta placa o matrícula; puede
    // quedar por relacionar y se relaciona después al editar el trámite)
    let enviosFila: EnvioRelacionable[] | null = null
    let envioTramiteId: number | null = null
    if (dependeDeEnvio(fila)) {
      enviosFila = envios(fila)
      const elegido = Number(fila.envioTramiteId) > 0 ? Number(fila.envioTramiteId) : null
      const identificador = esPlaca(fila) ? 'placa' : 'matrícula'
      if (elegido) {
        if (enviosFila.some(e => e.id === elegido)) envioTramiteId = elegido
        else errores.push(`El trámite #${elegido} no es un envío de documentos de esta ${identificador}`)
      } else if (enviosFila.length === 1) {
        // Uno solo: se relaciona ese (la pantalla lo muestra elegido antes de guardar)
        envioTramiteId = enviosFila[0].id
      } else if (enviosFila.length > 1) {
        avisos.push(`Hay ${enviosFila.length} envíos de documentos de esta ${identificador}: elija cuál o relaciónelo después al editar el trámite`)
      } else if (texto(fila.placa) || texto(fila.matricula)) {
        avisos.push(`No hay envíos de documentos de esta ${identificador}: el trámite queda sin poder programarse hasta relacionarlo al editarlo`)
      }
    }

    const cliente = encontrados.length === 1 ? encontrados[0] : null
    resultados.push({
      fila: i + 1,
      errores,
      avisos,
      cliente: cliente ? { id: cliente.id, nombre: cliente.nombreCliente, identificacion: cliente.identificacionCliente ?? null } : null,
      envios: enviosFila,
      envioTramiteId
    })
  }

  return {
    filas: resultados,
    conErrores: resultados.filter(r => r.errores.length).length,
    conAvisos: resultados.filter(r => r.avisos.length).length,
    conGasto: filas.filter(f => f.gasto).length,
    conEnvio: filas.filter(dependeDeEnvio).length
  }
}

// ── Guardar ──

// Crea todos los trámites (y sus gastos) o ninguno. Antes valida: con un solo error no guarda.
// `transaccionExterna`: Gestión de Activos crea el trámite dentro de la transacción del caso (vínculo y
// bitácora quedan juntos con el trámite); lo de después de guardar espera a que esa transacción confirme
export const crearCargue = async (filas: FilaCargue[], usuarioId: number, transaccionExterna?: Transaction) => {
  const validacion = await validarCargue(filas)
  if (validacion.conErrores) {
    return { ok: false as const, validacion }
  }

  const guardar = async (transaction: Transaction) => {
    const lista: { fila: number, tramiteId: number, gastoId: number | null, gastoCodigo: string | null, dependeEnvio: boolean, envioTramiteId: number | null, ubicacion: FilaCargue['ubicacion'] }[] = []
    for (const [i, fila] of filas.entries()) {
      const cliente = validacion.filas[i].cliente!
      const dependeEnvio = dependeDeEnvio(fila)
      const envioTramiteId = dependeEnvio ? validacion.filas[i].envioTramiteId : null
      const tramite = await SolicitudTramites.create({
        dependeEnvio,
        envioTramiteId,
        clienteId: cliente.id,
        municipiosId: Number(fila.municipioId),
        operacionesId: Number(fila.operacionId),
        entidadId: Number(fila.entidadId),
        tramiteId: Number(fila.tramiteId),
        usuarioId,
        detalleSolicitud: texto(fila.detalle),
        direccionTramite: texto(fila.direccion),
        // Placas normalizadas ("ABC123, DEF456"); el hook del modelo llena la tabla de placas
        placa: textoDePlacas(separarPlacas(fila.placa)),
        matriculaInmobiliaria: texto(fila.matricula) || null,
        documentosAportados: texto(fila.documentosAportados) || 'No',
        // Medianoche de Colombia, como el formulario
        fechaEntregaResultado: new Date(`${texto(fila.fechaEntregaResultado)}T00:00:00-05:00`)
      }, { transaction })

      let gasto = null
      if (fila.gasto) gasto = await crearGastoEnTransaccion(datosGasto(fila, tramite.operacionesId, tramite.id), usuarioId, transaction)
      lista.push({ fila: i + 1, tramiteId: tramite.id, gastoId: gasto?.id ?? null, gastoCodigo: gasto?.codigo ?? null, dependeEnvio, envioTramiteId, ubicacion: fila.ubicacion ?? null })
    }
    return lista
  }

  // La dependencia marcada al crear queda en el historial, como en el formulario (ya confirmada la
  // transacción: el historial nunca frena el cargue)
  const despuesDeGuardar = async (creados: Awaited<ReturnType<typeof guardar>>) => {
    for (const c of creados) {
      if (c.dependeEnvio) await anotarDependenciaAlCrear(c.tramiteId, c.envioTramiteId)
    }
    // Después de guardar: ubicar las direcciones para las rutas de mensajeros (en segundo plano)
    // (si se eligió el lugar en Google, ese punto; si falla, se ubica la dirección como siempre)
    for (const c of creados) {
      const u = c.ubicacion
      if (u && Number.isFinite(u.latitud) && Number.isFinite(u.longitud)) {
        await ubicarManual(c.tramiteId, u, 'GOOGLE').catch(() => ubicarEnSegundoPlano(c.tramiteId))
      } else ubicarEnSegundoPlano(c.tramiteId)
    }
  }

  if (transaccionExterna) {
    const creados = await guardar(transaccionExterna)
    transaccionExterna.afterCommit(() => {
      despuesDeGuardar(creados).catch(error => console.error('❌ Después del cargue de trámites:', error instanceof Error ? error.message : error))
    })
    return { ok: true as const, creados }
  }
  const creados = await db.transaction(guardar)
  await despuesDeGuardar(creados)
  return { ok: true as const, creados }
}

// ── Plantilla e importación de Excel ──

const COLUMNAS_EXCEL = [
  { titulo: 'Placa', ancho: 14, nota: 'Placa del vehículo; hasta 10 separadas por coma (o deje vacía y use Matrícula)' },
  { titulo: 'Matrícula', ancho: 14, nota: 'Matrícula inmobiliaria (si no es vehículo)' },
  { titulo: 'Detalle', ancho: 40, nota: 'Obligatorio. Máximo 200 caracteres' },
  { titulo: 'Dirección', ancho: 34, nota: 'Obligatoria' },
  { titulo: 'Municipio', ancho: 22, nota: 'Nombre del municipio (si se repite en otro departamento: "Municipio - Departamento")' },
  { titulo: 'Tipo de trámite', ancho: 26, nota: 'Elija de la lista' },
  { titulo: 'Cliente', ancho: 26, nota: 'Identificación o nombre exacto del cliente' },
  { titulo: 'Operación', ancho: 22, nota: 'Elija de la lista' },
  { titulo: 'Entidad', ancho: 22, nota: 'Elija de la lista' },
  { titulo: 'Fecha entrega', ancho: 13, nota: 'Fecha de entrega del resultado (dd/mm/aaaa)' },
  { titulo: 'Documentos aportados', ancho: 12, nota: 'Si o No' },
  { titulo: 'Gasto: concepto', ancho: 26, nota: 'Opcional: si la fila tiene gasto, el concepto del pago' },
  { titulo: 'Gasto: valor', ancho: 14, nota: 'Valor del gasto, sin puntos ni $' },
  { titulo: 'Gasto: beneficiario', ancho: 20, nota: 'Identificación del beneficiario del pago' },
  { titulo: 'Gasto: tránsito', ancho: 20, nota: 'Solo vehículos: tránsito donde se paga' },
  { titulo: 'Depende de envío', ancho: 12, nota: 'Si o No: ¿el trámite depende de un envío de documentos? Mientras el envío no esté Finalizado y sus gastos pagados, no se programa' },
  { titulo: 'N° del envío', ancho: 12, nota: 'Opcional: número del trámite de envío de documentos de la misma placa o matrícula. Vacío: si hay uno solo se relaciona ese; si no, se elige en la pantalla o después al editar' }
] as const

// Plantilla con listas desplegables (por nombre, sin ids). Se importa en la pantalla, donde se
// revisa y completa antes de guardar
export const plantillaExcel = async () => {
  const catalogos = await catalogosCargue(false)
  const libro = new ExcelJS.Workbook()
  const hoja = libro.addWorksheet('Trámites')
  const listas = libro.addWorksheet('Listas', { state: 'veryHidden' })

  hoja.columns = COLUMNAS_EXCEL.map(c => ({ header: c.titulo, width: c.ancho }))
  hoja.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
  hoja.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0284C7' } }
  COLUMNAS_EXCEL.forEach((c, i) => { hoja.getCell(1, i + 1).note = c.nota })
  hoja.views = [{ state: 'frozen', ySplit: 1 }]

  const columnaLista = (col: number, valores: string[]) => {
    valores.forEach((v, i) => { listas.getCell(i + 1, col).value = v })
    return `Listas!$${String.fromCharCode(64 + col)}$1:$${String.fromCharCode(64 + col)}$${Math.max(1, valores.length)}`
  }
  const rangoTramites = columnaLista(1, catalogos.tramites.map(t => t.nombre))
  const rangoOperaciones = columnaLista(2, catalogos.operaciones.map(o => o.nombre))
  const rangoEntidades = columnaLista(3, catalogos.entidades.map(e => e.nombre))
  for (let fila = 2; fila <= MAXIMO_FILAS + 1; fila++) {
    hoja.getCell(fila, 6).dataValidation = { type: 'list', allowBlank: true, formulae: [rangoTramites] }
    hoja.getCell(fila, 8).dataValidation = { type: 'list', allowBlank: true, formulae: [rangoOperaciones] }
    hoja.getCell(fila, 9).dataValidation = { type: 'list', allowBlank: true, formulae: [rangoEntidades] }
    hoja.getCell(fila, 11).dataValidation = { type: 'list', allowBlank: true, formulae: ['"Si,No"'] }
    hoja.getCell(fila, 16).dataValidation = { type: 'list', allowBlank: true, formulae: ['"Si,No"'] }
    hoja.getCell(fila, 10).numFmt = 'dd/mm/yyyy'
  }
  return Buffer.from(await libro.xlsx.writeBuffer())
}

const fechaDeCelda = (valor: unknown): string => {
  if (valor instanceof Date && !Number.isNaN(valor.getTime())) {
    return `${valor.getFullYear()}-${String(valor.getMonth() + 1).padStart(2, '0')}-${String(valor.getDate()).padStart(2, '0')}`
  }
  const t = texto(valor)
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(t)
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`
  return /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : ''
}

// Lee el Excel (la plantilla nueva por nombres o la vieja con ids) y devuelve las filas tal
// cual, como texto, para que la pantalla las resuelva contra los catálogos y las muestre
export const leerExcel = (buffer: Buffer) => {
  const libro = XLSX.read(buffer, { cellDates: true })
  const hoja = libro.Sheets[libro.SheetNames[0]]
  const filas = XLSX.utils.sheet_to_json<Record<string, unknown>>(hoja, { defval: '', raw: true })
  if (filas.length > MAXIMO_FILAS) throw new ErrorGastos(`El archivo tiene ${filas.length} filas: máximo ${MAXIMO_FILAS}`)

  const valor = (f: Record<string, unknown>, ...nombres: string[]) => {
    const clave = Object.keys(f).find(k => nombres.some(n => normalizar(k) === normalizar(n)))
    return clave ? f[clave] : ''
  }
  return filas
    .map(f => ({
      placa: texto(valor(f, 'Placa', 'placa')),
      matricula: texto(valor(f, 'Matrícula', 'matriculaInmobiliaria', 'Matricula inmobiliaria')),
      detalle: texto(valor(f, 'Detalle', 'detalleSolicitud')),
      direccion: texto(valor(f, 'Dirección', 'direccionTramite')),
      municipio: texto(valor(f, 'Municipio', 'municipiosId')),
      tramite: texto(valor(f, 'Tipo de trámite', 'tramiteId')),
      cliente: texto(valor(f, 'Cliente', 'clienteId')),
      operacion: texto(valor(f, 'Operación', 'operacionesId')),
      entidad: texto(valor(f, 'Entidad', 'entidadId')),
      fechaEntregaResultado: fechaDeCelda(valor(f, 'Fecha entrega', 'fechaEntregaResultado')),
      documentosAportados: texto(valor(f, 'Documentos aportados', 'documentosAportados')),
      gastoConcepto: texto(valor(f, 'Gasto: concepto')),
      gastoValor: texto(valor(f, 'Gasto: valor')),
      gastoBeneficiario: texto(valor(f, 'Gasto: beneficiario')),
      gastoTransito: texto(valor(f, 'Gasto: tránsito', 'Gasto: transito')),
      dependeEnvio: texto(valor(f, 'Depende de envío', 'dependeEnvio')),
      envio: texto(valor(f, 'N° del envío', 'Envío', 'envioTramiteId')).replace(/^#/, '')
    }))
    // Se ignoran las filas totalmente vacías
    .filter(f => Object.values(f).some(Boolean))
}

// Beneficiarios por identificación (para las filas pegadas o importadas con gasto)
export const beneficiariosPorIdentificacion = async (identificaciones: string[]) =>
  identificaciones.length
    ? (await Terceros.findAll({ where: { identificacion: identificaciones }, attributes: ['id', 'identificacion', 'nombre'] }))
      .map(t => ({ id: t.id, identificacion: t.identificacion, nombre: t.nombre }))
    : []


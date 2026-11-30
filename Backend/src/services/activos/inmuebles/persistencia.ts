import { Op as Sq, QueryTypes, type Transaction } from 'sequelize'
import { db } from '../../../config/db'
import ActivosCasos from '../../../models/activos/casos'
import ActivosGestiones from '../../../models/activos/gestiones'
import ActivosDocumentos from '../../../models/activos/documentos'
import { archivoDeDocumento } from './rutaArchivo'
import ActivosActividades from '../../../models/activos/actividades'
import ActivosInmContratos from '../../../models/activos/inmContratos'
import ActivosInmPrg from '../../../models/activos/inmPrg'
import ActivosInmAsignacionContrato from '../../../models/activos/inmAsignacionContrato'
import ActivosInmAsignacionHistorial from '../../../models/activos/inmAsignacionHistorial'
import type { Caso, Documento, Gestion } from './lib/dominio/tipos'
import type { RegistroAsignacion, TablaAsignaciones } from './lib/dominio/asignacion'
import { proximaGestion } from './lib/dominio/indicadores'
import { hoy } from './lib/dominio/calendario'
import { calcularDerivados } from './derivados'
import { idDeNodex } from './usuarios'

// =====================================
// GUARDAR Y LEER LOS CASOS DE INMUEBLES (modelo mixto, decisión de la etapa 2)
//   · activos_casos.datos: el caso de las reglas completo, sin gestiones ni documentos;
//   · activos_gestiones / activos_documentos: una fila por gestión o documento, con el objeto de las
//     reglas en `datos` y su id en `clave` (las reglas a veces actualizan una gestión ya escrita);
//   · columnas sueltas, contratos y PRG: copias para buscar, listar y reportar.
// Leer arma el mismo objeto Caso que usa el prototipo; guardar escribe solo lo que cambió.
// =====================================

export const soloDigitos = (s: string) => s.replace(/\D/g, '')

// ── Referencias que no cambian dentro de una operación ──

// Municipio del caso: «MEDELLÍN, ANT» → Municipios por nombre y abreviatura (se cachea: casi no cambia)
const normalizar = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
let municipios: Map<string, number> | null = null
const municipioId = async (etiqueta: string | null | undefined, transaction?: Transaction) => {
  if (!etiqueta) return null
  if (!municipios) {
    const filas = await db.query<{ id: number, nombre: string, abreviatura: string | null }>(
      `SELECT id, "nombreMunicipio" AS nombre, abreviatura FROM "Municipios" ORDER BY id`, { type: QueryTypes.SELECT, transaction })
    municipios = new Map()
    for (const f of filas) {
      const clave = `${normalizar(f.nombre)}|${normalizar(f.abreviatura ?? '')}`
      if (!municipios.has(clave)) municipios.set(clave, f.id)
    }
  }
  const i = etiqueta.lastIndexOf(',')
  const nombre = i >= 0 ? etiqueta.slice(0, i) : etiqueta
  const abreviatura = i >= 0 ? etiqueta.slice(i + 1) : ''
  return municipios.get(`${normalizar(nombre)}|${normalizar(abreviatura)}`) ?? null
}

export const actividadesDe = async (lineaId: number, transaction?: Transaction) => {
  const filas = await ActivosActividades.findAll({ where: { lineaId }, attributes: ['id', 'codigo'], transaction })
  return new Map(filas.map(a => [a.codigo, a.id]))
}

// ── Leer ──

// Casos por código y todos los que comparten alguno de sus contratos (o los contratos dados): las
// reglas miran a los PRG hermanos (un solo P1 por contrato, documentos y reasignación por contrato)
export const cargarCasos = async (lineaId: number, codigos: string[], contratos: string[], transaction: Transaction): Promise<Caso[]> => {
  const digitos = [...new Set(contratos.map(soloDigitos).filter(Boolean))]
  const propios = codigos.length
    ? await ActivosCasos.findAll({ where: { lineaId, codigo: { [Sq.in]: codigos } }, attributes: ['id'], transaction })
    : []
  const ids = new Set(propios.map(c => c.id))
  const deContrato = await db.query<{ caso_id: number }>(`
    SELECT DISTINCT k.caso_id FROM activos_inm_contratos k JOIN activos_casos c ON c.id = k.caso_id
    WHERE c.linea_id = :lineaId AND (
      k.contrato_digitos IN (SELECT contrato_digitos FROM activos_inm_contratos WHERE caso_id IN (:ids))
      OR k.contrato_digitos IN (:digitos)
    )`, { replacements: { lineaId, ids: ids.size ? [...ids] : [0], digitos: digitos.length ? digitos : [''] }, type: QueryTypes.SELECT, transaction })
  for (const f of deContrato) ids.add(f.caso_id)
  return leerCasosPorId([...ids], transaction)
}

export const leerCasosPorId = async (ids: number[], transaction?: Transaction): Promise<Caso[]> => {
  if (!ids.length) return []
  const [filas, gestiones, documentos] = await Promise.all([
    ActivosCasos.findAll({ where: { id: { [Sq.in]: ids } }, attributes: ['id', 'codigo', 'datos'], order: [['id', 'ASC']], transaction }),
    ActivosGestiones.findAll({ where: { casoId: { [Sq.in]: ids } }, attributes: ['casoId', 'datos'], order: [['id', 'ASC']], transaction }),
    ActivosDocumentos.findAll({ where: { casoId: { [Sq.in]: ids } }, attributes: ['casoId', 'datos'], order: [['id', 'ASC']], transaction })
  ])
  // Agrupadas una sola vez (con filter por caso eran casos × gestiones vueltas: lento con la base real)
  const gPor = new Map<number, Gestion[]>()
  for (const g of gestiones) { const l = gPor.get(g.casoId) ?? []; l.push(g.datos as unknown as Gestion); gPor.set(g.casoId, l) }
  const dPor = new Map<number, Documento[]>()
  for (const d of documentos) { const l = dPor.get(d.casoId) ?? []; l.push(d.datos as unknown as Documento); dPor.set(d.casoId, l) }
  return filas.map(f => ({
    ...(f.datos as unknown as Caso),
    codigo: f.codigo,
    gestiones: gPor.get(f.id) ?? [],
    documentos: dPor.get(f.id) ?? []
  }))
}

export const cargarTabla = async (transaction: Transaction): Promise<TablaAsignaciones> => {
  const filas = await ActivosInmAsignacionContrato.findAll({ transaction })
  const actual = new Map<string, RegistroAsignacion>()
  const posiciones = new Map<string, number>()
  for (const f of filas) {
    actual.set(f.contrato, {
      contrato: f.contrato, analistaId: f.analistaId, origen: f.origen as RegistroAsignacion['origen'], regla: f.regla,
      fecha: f.fecha, usuarioId: f.usuarioId, motivo: f.motivo ?? undefined, posicion: f.posicion ?? undefined
    })
    if (f.posicion) posiciones.set(f.contrato, f.posicion)
  }
  // El historial ya guardado no hace falta para aplicar las reglas: solo se agregan las entradas nuevas
  return { actual, historial: [], posiciones }
}

// Casos activos por analista (la carga que reparte el trabajo fuera de la regla por contrato)
export const cargaPorAnalista = async (lineaId: number, transaction: Transaction) => {
  const filas = await db.query<{ analista_id: number, n: number }>(`
    SELECT analista_id, count(*)::int AS n FROM activos_casos
    WHERE linea_id = :lineaId AND estado IN ('EN TRÁMITE', 'SUSPENDIDO') AND analista_id IS NOT NULL
    GROUP BY analista_id`, { replacements: { lineaId }, type: QueryTypes.SELECT, transaction })
  return Object.fromEntries(filas.map(f => [String(f.analista_id), f.n]))
}

// Siguiente código COD<n> de la línea (dentro del candado del ejecutor: no se repite)
export const siguienteCodigo = async (lineaId: number, transaction: Transaction) => {
  const [fila] = await db.query<{ n: number }>(`
    SELECT COALESCE(MAX(NULLIF(regexp_replace(codigo, '\\D', '', 'g'), '')::int), 0) AS n
    FROM activos_casos WHERE linea_id = :lineaId`, { replacements: { lineaId }, type: QueryTypes.SELECT, transaction })
  return `COD${Number(fila?.n ?? 0) + 1}`
}

// ── Guardar ──

const sinPesados = ({ gestiones: _g, documentos: _d, ...resto }: Caso) => resto
// En la versión de pruebas el documento podía traer el archivo en base64: en la base nunca
// dataUrl era del navegador del prototipo; archivoKey solo se guarda si es de Azure (etapa 3)
const documentoParaGuardar = ({ dataUrl: _u, archivoKey, ...resto }: Documento) =>
  (archivoDeDocumento({ archivoKey }) ? { ...resto, archivoKey } : resto)

export const filaCaso = async (lineaId: number, c: Caso, actividades: Map<string, number>, transaction: Transaction) => ({
  lineaId,
  codigo: c.codigo,
  municipioId: await municipioId(c.municipio, transaction),
  matricula: c.matricula || null,
  estado: c.estado,
  motivoEstado: c.motivoEstado ?? null,
  actividadId: actividades.get(c.actividadId) ?? null,
  analistaId: idDeNodex(c.analistaId),
  responsableManualId: idDeNodex(c.responsableManualId ?? null),
  gestionARealizar: c.gestionARealizar ?? null,
  proximaGestion: proximaGestion(c),
  proximaGestionBizagi: c.proximaGestionBizagi ?? null,
  fechaAsignacion: c.fechaAsignacion || null,
  fechaCierre: c.fechaCierre ?? null,
  // Las reglas manejan pesos; en Nodex el dinero va en centavos
  honorarios: c.honorarios === undefined || c.honorarios === null ? null : String(Math.round(c.honorarios * 100)),
  facturado: !!c.facturado,
  fechaFacturacion: c.fechaFacturacion ?? null,
  numeroFactura: c.numeroFactura ?? null,
  locatario: c.locatario ?? null,
  documento: c.documento ?? null,
  derivados: calcularDerivados(c),
  derivadosFecha: hoy(),
  datos: sinPesados(c)
})

export const filaGestion = (casoId: number, g: Gestion, actividades: Map<string, number>) => ({
  casoId,
  clave: g.id,
  fechaReal: g.fechaReal ?? g.fecha.slice(0, 10),
  fechaBizagi: g.fechaBizagi ?? null,
  usuarioId: idDeNodex(g.usuarioId),
  origen: g.origen ?? 'GPA',
  comentario: g.comentario ?? '',
  actividadAnteriorId: g.actividadAnterior ? actividades.get(g.actividadAnterior) ?? null : null,
  actividadNuevaId: g.actividadNueva ? actividades.get(g.actividadNueva) ?? null : null,
  estadoNuevo: g.estadoNuevo ?? null,
  gestionARealizar: g.gestionARealizar ?? null,
  interno: !!g.interno,
  lote: g.lote ?? null,
  datos: g
})

const filaDocumento = (casoId: number, d: Documento) => ({
  casoId,
  clave: d.id,
  tipo: d.tipo,
  nombreArchivo: d.nombreArchivo,
  tamanoKb: d.tamanoKb ?? null,
  origen: d.origen,
  cargadoPor: idDeNodex(d.cargadoPor),
  estado: d.estado,
  observacion: d.observacion ?? null,
  revisadoPor: idDeNodex(d.revisadoPor ?? null),
  fechaRevision: d.fechaRevision ? new Date(d.fechaRevision) : null,
  rutaDirectorio: archivoDeDocumento(d)?.rutaDirectorio ?? null,
  nombreAzure: archivoDeDocumento(d)?.nombreAzure ?? null,
  tipoMime: archivoDeDocumento(d)?.tipoMime ?? null,
  datos: documentoParaGuardar(d)
})

const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

// Guarda un caso nuevo o cambiado. `antes` es como se leyó (null = nuevo)
export const guardarCaso = async (lineaId: number, c: Caso, antes: Caso | null, transaction: Transaction) => {
  const actividades = await actividadesDe(lineaId, transaction)
  const datos = await filaCaso(lineaId, c, actividades, transaction)

  let fila = antes ? await ActivosCasos.findOne({ where: { lineaId, codigo: c.codigo }, transaction }) : null
  if (fila) {
    await fila.update({ ...datos, version: fila.version + 1 }, { transaction })
  } else {
    fila = await ActivosCasos.create(datos, { transaction })
  }
  const casoId = fila.id

  // Gestiones: nuevas en el orden de las reglas; las que cambiaron (las reglas acumulan en una
  // misma gestión las cargas del día) se actualizan. Nunca se borra una gestión
  const previas = new Map((antes?.gestiones ?? []).map(g => [g.id, g]))
  const nuevas = c.gestiones.filter(g => !previas.has(g.id))
  if (nuevas.length) await ActivosGestiones.bulkCreate(nuevas.map(g => filaGestion(casoId, g, actividades)), { transaction })
  for (const g of c.gestiones) {
    const previa = previas.get(g.id)
    if (previa && !igual(previa, g)) {
      await ActivosGestiones.update(filaGestion(casoId, g, actividades), { where: { casoId, clave: g.id }, transaction })
    }
  }

  // Documentos: igual (la revisión cambia el estado del mismo documento)
  const docsPrevios = new Map((antes?.documentos ?? []).map(d => [d.id, d]))
  const docsNuevos = c.documentos.filter(d => !docsPrevios.has(d.id))
  if (docsNuevos.length) await ActivosDocumentos.bulkCreate(docsNuevos.map(d => filaDocumento(casoId, d)), { transaction })
  for (const d of c.documentos) {
    const previo = docsPrevios.get(d.id)
    if (previo && !igual(documentoParaGuardar(previo), documentoParaGuardar(d))) {
      await ActivosDocumentos.update(filaDocumento(casoId, d), { where: { casoId, clave: d.id }, transaction })
    }
  }

  // Contratos y PRG: copias para buscar, se reescriben si cambiaron
  if (!antes || !igual(antes.contratos, c.contratos)) {
    await ActivosInmContratos.destroy({ where: { casoId }, transaction })
    const unicos = [...new Set(c.contratos.filter(Boolean))]
    if (unicos.length) await ActivosInmContratos.bulkCreate(unicos.map(contrato => ({ casoId, contrato, contratoDigitos: soloDigitos(contrato) })), { transaction })
  }
  if (!antes || !igual(antes.prgs, c.prgs)) {
    await ActivosInmPrg.destroy({ where: { casoId }, transaction })
    const prgs = c.prgs.filter(p => p.prg)
    if (prgs.length) await ActivosInmPrg.bulkCreate(prgs.map((p, i) => ({ casoId, prg: p.prg, fecha: p.fecha || null, actual: i === prgs.length - 1 })), { transaction })
  }
  return casoId
}

// Tabla de reparto: las asignaciones que cambiaron y las entradas nuevas del historial
export const guardarTabla = async (antes: TablaAsignaciones, despues: TablaAsignaciones, transaction: Transaction) => {
  for (const [contrato, r] of despues.actual) {
    const previo = antes.actual.get(contrato)
    if (previo && igual(previo, r)) continue
    const posicion = despues.posiciones.get(contrato) ?? r.posicion ?? null
    const datos = { contrato, analistaId: r.analistaId, origen: r.origen, regla: r.regla, posicion, fecha: r.fecha, usuarioId: r.usuarioId, motivo: r.motivo ?? null }
    const fila = await ActivosInmAsignacionContrato.findOne({ where: { contrato }, transaction })
    if (fila) await fila.update({ ...datos, version: fila.version + 1 }, { transaction })
    else await ActivosInmAsignacionContrato.create(datos, { transaction })
  }
  const historial = despues.historial.slice(antes.historial.length)
  if (historial.length) {
    await ActivosInmAsignacionHistorial.bulkCreate(historial.map(r => ({
      contrato: r.contrato, analistaId: r.analistaId, origen: r.origen, regla: r.regla,
      posicion: r.posicion ?? null, fecha: r.fecha, usuarioId: r.usuarioId, motivo: r.motivo ?? null
    })), { transaction })
  }
}

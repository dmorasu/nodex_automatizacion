import { createHash } from 'crypto'
import { QueryTypes, type Transaction } from 'sequelize'
import { db } from '../../../config/db'
import { ErrorGastos } from '../../gastos/errores'
import ActivosCasos from '../../../models/activos/casos'
import ActivosCargues from '../../../models/activos/cargues'
import ActivosComerciales from '../../../models/activos/comerciales'
import ActivosGestiones from '../../../models/activos/gestiones'
import ActivosInmContratos from '../../../models/activos/inmContratos'
import ActivosInmPrg from '../../../models/activos/inmPrg'
import ActivosInmAsignacionContrato from '../../../models/activos/inmAsignacionContrato'
import ActivosInmAsignacionHistorial from '../../../models/activos/inmAsignacionHistorial'
import { HOJA_BASE, leerHojaPorNombre, migrarFilas, type FilaMigrada } from './lib/datos/migracion'
import { registrarComercial } from './lib/datos/catalogos'
import type { DecisionFecha } from './lib/datos/coherencia-fechas'
import { FLUJOS_ASIGNACION, ACT } from './lib/dominio/actividades'
import { esElegible, type RegistroAsignacion } from './lib/dominio/asignacion'
import { hoy } from './lib/dominio/calendario'
import type { Caso, FlujoAsignacion } from './lib/dominio/tipos'
import { LLAVE_CANDADO, ejecutar } from './ejecutar'
import { usuariosInmuebles } from './usuarios'
import { actividadesDe, filaCaso, filaGestion, soloDigitos } from './persistencia'
import { exigirCoordinacion, type Contexto } from './acceso'
import { sello } from './entrada'

// =====================================
// CARGUE INICIAL DE INMUEBLES (etapa 2d)
// La base Excel «OP-F-INM 08 … DÍA A DÍA CANCELADOS» se convierte con migrarFilas() de las reglas (la
// misma función del prototipo) y se guarda en una sola transacción, por lotes de inserciones. Los
// casos conservan sus fechas reales; las que no cuadran quedan por aprobar en «Revisión de fechas».
// Decisiones del usuario (2026-11-17):
//   · si una persona de la base (columna C) no tiene perfil en la línea, NO se carga nada hasta que la
//     coordinación se lo cree (el prototipo creaba la persona; aquí no se crean usuarios solos);
//   · un código que ya existe en la plataforma se omite y se informa (se puede cargar por partes);
//   · un cargue se puede deshacer mientras sus casos no tengan trabajo hecho en la plataforma.
// Diferencias con el prototipo, propias del servidor: un PRG que ya está en otro caso (o repetido en
// la misma base) es error de esa fila, porque el PRG es único en toda la base; los gerentes
// comerciales nuevos reciben código del catálogo (com-N) en lugar de com-mN; si un contrato ya tiene
// analista en la tabla de reparto, se respeta y los casos de contacto quedan con ella.
// =====================================

const TAMANO_LOTE = 200
const sinTilde = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim()

type Fila = { fila: number, codigo: string }
export type VistaPrevia = {
  sha256: string
  archivo: string
  flujo: FlujoAsignacion
  filas: number
  cargables: number
  // No se puede cargar mientras haya personas de la base sin perfil en la línea
  bloqueado: boolean
  personasSinPerfil: { nombre: string, casos: number }[]
  omitidos: Fila[]
  errores: (Fila & { errores: string[] })[]
  avisos: (Fila & { avisos: string[] })[]
  comercialesNuevos: { nombre: string, correo: string }[]
  dudasFechas: { casos: number, fechas: number }
  porEstado: Record<string, number>
}

type Preparado = { vista: VistaPrevia, casos: Caso[], tabla: RegistroAsignacion[], comerciales: { id: string, nombre: string, correo: string }[] }

const leerFlujo = (v: unknown): FlujoAsignacion => {
  if (v === undefined || v === null || v === '') return FLUJOS_ASIGNACION[0]
  const f = FLUJOS_ASIGNACION.find(x => sinTilde(x) === sinTilde(String(v)))
  if (!f) throw new ErrorGastos(`Flujo de asignación no válido. Opciones: ${FLUJOS_ASIGNACION.join(', ')}`)
  return f
}

const leerHoja = async (datos: Buffer) => {
  try {
    return await leerHojaPorNombre(datos, HOJA_BASE)
  } catch (error) {
    const msg = error instanceof Error ? error.message : ''
    // leerHojaPorNombre dice qué hojas trae el archivo cuando no encuentra la de la base
    throw new ErrorGastos(msg.startsWith('No se encontró la hoja') ? msg : 'No se pudo leer el archivo: debe ser un Excel .xlsx')
  }
}

// AAAA-MM-DD que existe en el calendario (vacío cuenta como válido: esas columnas aceptan nulo)
const fechaExiste = (v: unknown) => {
  if (v == null || v === '') return true
  const s = String(v).slice(0, 10)
  const d = new Date(`${s}T00:00:00Z`)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

// Fechas del caso que irían a columnas de fecha de la base y no existen (dd/mm/aaaa, sin repetir)
const fechasInexistentes = (c: Caso) => {
  const caso = c as unknown as Record<string, unknown>
  const valores = [
    ...['fechaAsignacion', 'fechaCierre', 'fechaFacturacion', 'proximaGestion', 'proximaGestionBizagi'].map(k => caso[k]),
    ...c.prgs.map(p => p.fecha),
    ...c.gestiones.flatMap(g => { const x = g as unknown as Record<string, unknown>; return [x.fecha, x.fechaReal, x.fechaBizagi] })
  ]
  return [...new Set(valores.filter(v => !fechaExiste(v)).map(v => String(v).slice(0, 10).split('-').reverse().join('/')))]
}

// Textos que no caben en su columna de la base (largos de los modelos de activos_casos, _inm_prg e _inm_contratos)
const textosMuyLargos = (c: Caso) => {
  const caso = c as unknown as Record<string, unknown>
  const revisar: [string, unknown, number][] = [
    ['El código', c.codigo, 30], ['El documento del locatario', caso.documento, 30], ['La matrícula', caso.matricula, 50],
    ['El número de factura', caso.numeroFactura, 50], ['El locatario', caso.locatario, 255],
    ...c.prgs.map((p): [string, unknown, number] => ['El PRG', p.prg, 40]),
    ...c.contratos.map((k): [string, unknown, number] => ['El contrato', k, 40])
  ]
  return revisar.filter(([, v, max]) => v != null && String(v).length > max)
    .map(([q, v, max]) => `${q} «${String(v).slice(0, 60)}» tiene ${String(v).length} caracteres (máximo ${max}): si hay varios en la misma celda, deje uno.`)
}

// Convierte la hoja y decide qué entra. No escribe nada: sirve para la vista previa y para cargar
const preparar = async (lineaId: number, datos: Buffer, archivo: string, flujoPedido: unknown, transaction?: Transaction): Promise<Preparado> => {
  const flujo = leerFlujo(flujoPedido)
  const hoja = await leerHoja(datos)
  // Solo quienes trabajan casos: el perfil Banco es de consulta y nunca recibe casos (si alguien de
  // la base solo tiene ese perfil, queda como persona sin perfil y bloquea el cargue)
  const usuarios = (await usuariosInmuebles(transaction)).filter(u => u.rol !== 'BANCO')
  const r = migrarFilas(hoja, usuarios, hoy(), flujo)

  // Personas de la base que no son usuarios de la línea: el prototipo las crea; aquí bloquean
  const sinPerfil = new Map(r.usuariosNuevos.map(u => [u.id, { nombre: u.nombre, casos: 0 }]))
  for (const f of r.filas) {
    const p = f.caso?.analistaId ? sinPerfil.get(f.caso.analistaId) : undefined
    if (p) p.casos++
  }
  // El aviso del prototipo («se crea para que el caso siga…») no aplica: se informa aparte
  for (const f of r.filas) f.avisos = f.avisos.filter(a => !a.includes('no era usuario de la plataforma'))

  const codigos = r.filas.map(f => f.codigo)
  const existentes = new Set(codigos.length
    ? (await db.query<{ codigo: string }>(`SELECT codigo FROM activos_casos WHERE linea_id = :lineaId AND codigo IN (:codigos)`,
      { replacements: { lineaId, codigos }, type: QueryTypes.SELECT, transaction })).map(x => x.codigo)
    : [])
  const prgs = r.casos.flatMap(c => c.prgs.map(p => p.prg.toUpperCase()))
  const prgsEnBase = new Set(prgs.length
    ? (await db.query<{ prg: string }>(`SELECT upper(prg) AS prg FROM activos_inm_prg WHERE upper(prg) IN (:prgs)`,
      { replacements: { prgs }, type: QueryTypes.SELECT, transaction })).map(x => x.prg)
    : [])

  const omitidos: Fila[] = []
  const entran: FilaMigrada[] = []
  const prgsDelCargue = new Map<string, string>()
  for (const f of r.filas) {
    if (existentes.has(f.codigo)) { omitidos.push({ fila: f.fila, codigo: f.codigo }); continue }
    if (!f.caso) continue
    // Las reglas no validan el calendario: una fecha que no existe (31/04, 29/02 de un año no bisiesto,
    // escrita en la trazabilidad) llega como texto y Postgres rechaza todo el cargue. Se informa en la fila
    const malas = fechasInexistentes(f.caso)
    if (malas.length) { f.errores.push(`Fecha que no existe en el calendario: ${malas.join(', ')}. Corríjala en el Excel (columna de la trazabilidad o de fechas).`); f.caso = null; continue }
    // Igual con los textos más largos que su columna (ej. tres PRG escritos en una sola celda)
    const largos = textosMuyLargos(f.caso)
    if (largos.length) { f.errores.push(...largos); f.caso = null; continue }
    const choques = f.caso.prgs.map(p => p.prg.toUpperCase()).flatMap(prg =>
      prgsEnBase.has(prg) ? [`El PRG ${prg} ya está registrado en otro caso de la plataforma.`]
        : prgsDelCargue.has(prg) ? [`El PRG ${prg} está repetido en la base (caso ${prgsDelCargue.get(prg)}).`] : [])
    if (choques.length) { f.errores.push(...choques); f.caso = null; continue }
    for (const p of f.caso.prgs) prgsDelCargue.set(p.prg.toUpperCase(), f.codigo)
    entran.push(f)
  }
  const casos = entran.map(f => f.caso!)

  // Tabla de reparto: lo que ya está en la plataforma manda. Lo nuevo sigue en turno después de lo existente
  const contratosDelCargue = new Set(casos.flatMap(c => c.contratos))
  const enBase = new Map((await ActivosInmAsignacionContrato.findAll({ attributes: ['contrato', 'analistaId', 'posicion'], transaction }))
    .map(x => [x.contrato, x]))
  const desplazamiento = Math.max(0, ...[...enBase.values()].map(x => x.posicion ?? 0))
  const tabla = r.tabla.historial
    .filter(x => contratosDelCargue.has(x.contrato) && !enBase.has(x.contrato))
    .map(x => ({ ...x, posicion: x.posicion ? x.posicion + desplazamiento : x.posicion }))
  const nombre = (id: string) => usuarios.find(u => u.id === id)?.nombre ?? id
  for (const f of entran) {
    const c = f.caso!
    const registrado = enBase.get(c.contratos[0])
    if (!registrado || !esElegible(c.estado, c.actividadId) || registrado.analistaId === c.analistaId) continue
    if (!usuarios.some(u => u.id === registrado.analistaId)) continue
    f.avisos.push(`El contrato ya tiene analista en la plataforma: queda con ${nombre(registrado.analistaId)}.`)
    c.analistaId = registrado.analistaId
    c.historial[c.historial.length - 1].analistaId = registrado.analistaId
  }

  // Solo los gerentes comerciales que usa algún caso que entra
  const usados = new Set(casos.flatMap(c => c.comerciales))
  const comerciales = r.comercialesNuevos.filter(c => usados.has(c.id))

  const porEstado: Record<string, number> = {}
  for (const c of casos) porEstado[c.estado] = (porEstado[c.estado] ?? 0) + 1
  const conDudas = casos.filter(c => c.revisionFechas?.length)
  const personasSinPerfil = [...sinPerfil.values()].sort((a, b) => b.casos - a.casos)

  return {
    vista: {
      sha256: createHash('sha256').update(datos).digest('hex'),
      archivo,
      flujo,
      filas: r.filas.length,
      cargables: casos.length,
      bloqueado: personasSinPerfil.length > 0,
      personasSinPerfil,
      omitidos,
      errores: r.filas.filter(f => f.errores.length && !existentes.has(f.codigo)).map(f => ({ fila: f.fila, codigo: f.codigo, errores: f.errores })),
      avisos: entran.filter(f => f.avisos.length).map(f => ({ fila: f.fila, codigo: f.codigo, avisos: f.avisos })),
      comercialesNuevos: comerciales.map(c => ({ nombre: c.nombre, correo: c.correo })),
      dudasFechas: { casos: conDudas.length, fechas: conDudas.reduce((n, c) => n + c.revisionFechas!.length, 0) },
      porEstado
    },
    casos,
    tabla,
    comerciales
  }
}

// ── Vista previa (no escribe nada) ──

export const revisarCargue = async (ctx: Contexto, datos: Buffer, archivo: string, flujo: unknown): Promise<VistaPrevia> => {
  exigirCoordinacion(ctx)
  return (await preparar(ctx.lineaId, datos, archivo, flujo)).vista
}

// ── Cargar ──

// Inserta los casos nuevos por lotes (el guardado de las acciones va caso por caso; con miles de
// casos aquí se hace en pocas consultas)
const guardarNuevos = async (lineaId: number, cargueId: number, casos: Caso[], transaction: Transaction) => {
  const actividades = await actividadesDe(lineaId, transaction)
  for (let i = 0; i < casos.length; i += TAMANO_LOTE) {
    const lote = casos.slice(i, i + TAMANO_LOTE)
    const filas = await Promise.all(lote.map(async c => ({ ...await filaCaso(lineaId, c, actividades, transaction), cargueId, version: 1 })))
    const creados = await ActivosCasos.bulkCreate(filas, { transaction, returning: ['id', 'codigo'] })
    const idDe = new Map(creados.map(x => [x.codigo, x.id]))
    const id = (c: Caso) => idDe.get(c.codigo)!
    await ActivosGestiones.bulkCreate(lote.flatMap(c => c.gestiones.map(g => filaGestion(id(c), g, actividades))), { transaction })
    await ActivosInmContratos.bulkCreate(lote.flatMap(c => [...new Set(c.contratos.filter(Boolean))]
      .map(contrato => ({ casoId: id(c), contrato, contratoDigitos: soloDigitos(contrato) }))), { transaction })
    await ActivosInmPrg.bulkCreate(lote.flatMap(c => {
      const prgs = c.prgs.filter(p => p.prg)
      return prgs.map((p, j) => ({ casoId: id(c), prg: p.prg, fecha: p.fecha || null, actual: j === prgs.length - 1 }))
    }), { transaction })
  }
}

export const ejecutarCargue = async (ctx: Contexto, porId: number, datos: Buffer, archivo: string, flujo: unknown, shaRevisado: unknown) => {
  exigirCoordinacion(ctx)
  const comercialesCreados: { id: string, nombre: string, correo: string }[] = []
  const resultado = await db.transaction(async transaction => {
    // Mismo candado de las acciones de Inmuebles: nadie crea casos ni reparte mientras se carga
    await db.query('SELECT pg_advisory_xact_lock(:llave)', { replacements: { llave: LLAVE_CANDADO }, transaction })
    const p = await preparar(ctx.lineaId, datos, archivo, flujo, transaction)
    if (typeof shaRevisado !== 'string' || shaRevisado !== p.vista.sha256) {
      throw new ErrorGastos('El archivo no es el mismo que se revisó: revíselo de nuevo antes de cargar', 409)
    }
    if (p.vista.bloqueado) {
      throw new ErrorGastos(`Hay personas de la base sin perfil en la línea: ${p.vista.personasSinPerfil.map(x => x.nombre).join(', ')}. Créeles el perfil y vuelva a revisar el archivo`)
    }
    if (!p.casos.length) throw new ErrorGastos('No hay casos nuevos para cargar')

    // Gerentes comerciales nuevos: código del catálogo (com-N) y los casos apuntan a él
    if (p.comerciales.length) {
      const [{ n }] = await db.query<{ n: number }>(`SELECT COALESCE(MAX(NULLIF(regexp_replace(codigo, '\\D', '', 'g'), '')::int), 0) AS n FROM activos_comerciales`, { type: QueryTypes.SELECT, transaction })
      const linea = await db.model('ActivosLineas').findByPk(ctx.lineaId, { transaction }) as unknown as { clienteEmpresarialId: number | null }
      const nuevoCodigo = new Map<string, string>()
      for (const [i, c] of p.comerciales.entries()) {
        const codigo = `com-${Number(n) + i + 1}`
        nuevoCodigo.set(c.id, codigo)
        comercialesCreados.push({ id: codigo, nombre: c.nombre, correo: c.correo })
      }
      await ActivosComerciales.bulkCreate(comercialesCreados.map(c => ({ codigo: c.id, nombre: c.nombre, correo: c.correo || null, clienteEmpresarialId: linea?.clienteEmpresarialId ?? null })), { transaction })
      for (const caso of p.casos) caso.comerciales = caso.comerciales.map(id => nuevoCodigo.get(id) ?? id)
    }

    const { vista } = p
    const cargue = await ActivosCargues.create({
      lineaId: ctx.lineaId, archivo: archivo.slice(0, 255), sha256: vista.sha256, flujo: vista.flujo, filas: vista.filas,
      cargados: p.casos.length, omitidos: vista.omitidos.length, conError: vista.errores.length, porId,
      resumen: { omitidos: vista.omitidos, errores: vista.errores, avisos: vista.avisos, comercialesNuevos: comercialesCreados, dudasFechas: vista.dudasFechas, porEstado: vista.porEstado }
    }, { transaction })

    await guardarNuevos(ctx.lineaId, cargue.id, p.casos, transaction)
    if (p.tabla.length) {
      await ActivosInmAsignacionContrato.bulkCreate(p.tabla.map(r => ({
        contrato: r.contrato, analistaId: r.analistaId, origen: r.origen, regla: r.regla, posicion: r.posicion ?? null,
        fecha: r.fecha, usuarioId: r.usuarioId, motivo: r.motivo ?? null
      })), { transaction })
      await ActivosInmAsignacionHistorial.bulkCreate(p.tabla.map(r => ({
        contrato: r.contrato, analistaId: r.analistaId, origen: r.origen, regla: r.regla, posicion: r.posicion ?? null,
        fecha: r.fecha, usuarioId: r.usuarioId, motivo: r.motivo ?? null
      })), { transaction })
    }
    return { id: cargue.id, cargados: p.casos.length, omitidos: vista.omitidos.length, errores: vista.errores.length, dudasFechas: vista.dudasFechas }
  })
  // Las reglas leen el catálogo en memoria: solo después de confirmar la transacción
  comercialesCreados.forEach(registrarComercial)
  return resultado
}

// ── Cargues hechos y deshacer ──

export const listarCargues = async (ctx: Contexto) => {
  exigirCoordinacion(ctx)
  return ActivosCargues.findAll({
    where: { lineaId: ctx.lineaId },
    attributes: ['id', 'archivo', 'flujo', 'filas', 'cargados', 'omitidos', 'conError', 'estado', 'porId', 'deshechoPorId', 'deshechoEn', 'createdAt'],
    order: [['id', 'DESC']]
  })
}

export const resumenCargue = async (ctx: Contexto, id: number) => {
  exigirCoordinacion(ctx)
  const cargue = await ActivosCargues.findOne({ where: { id, lineaId: ctx.lineaId } })
  if (!cargue) throw new ErrorGastos('No existe el cargue', 404)
  return cargue
}

// Tablas que cuelgan del caso (se borran al deshacer, antes que el caso)
const TABLAS_DEL_CASO = ['activos_gestiones', 'activos_documentos', 'activos_contactos', 'activos_hitos', 'activos_tramos',
  'activos_notificaciones', 'activos_vinculos', 'activos_inm_contratos', 'activos_inm_prg']

export const deshacerCargue = async (ctx: Contexto, porId: number, id: number) => {
  exigirCoordinacion(ctx)
  return db.transaction(async transaction => {
    await db.query('SELECT pg_advisory_xact_lock(:llave)', { replacements: { llave: LLAVE_CANDADO }, transaction })
    const cargue = await ActivosCargues.findOne({ where: { id, lineaId: ctx.lineaId }, transaction, lock: transaction.LOCK.UPDATE })
    if (!cargue) throw new ErrorGastos('No existe el cargue', 404)
    if (cargue.estado !== 'CARGADO') throw new ErrorGastos('Este cargue ya se deshizo')
    const r = { id, lineaId: ctx.lineaId }
    const delCargue = 'SELECT id FROM activos_casos WHERE cargue_id = :id AND linea_id = :lineaId'

    // Trabajo hecho en la plataforma: gestiones de personas o del portal (las del cargue y las del
    // sistema, como la revisión de fechas, no cuentan), documentos, correos y trámites o gastos ligados
    const conTrabajo = await db.query<{ codigo: string }>(`
      SELECT c.codigo FROM activos_casos c WHERE c.cargue_id = :id AND c.linea_id = :lineaId AND (
        EXISTS (SELECT 1 FROM activos_gestiones g WHERE g.caso_id = c.id AND (g.usuario_id IS NOT NULL OR g.origen NOT IN ('MIGRACION', 'SISTEMA')))
        OR EXISTS (SELECT 1 FROM activos_documentos d WHERE d.caso_id = c.id)
        OR EXISTS (SELECT 1 FROM activos_notificaciones n WHERE n.caso_id = c.id)
        OR EXISTS (SELECT 1 FROM activos_vinculos v WHERE v.caso_id = c.id)
      ) ORDER BY c.id LIMIT 21`, { replacements: r, type: QueryTypes.SELECT, transaction })
    if (conTrabajo.length) {
      const lista = conTrabajo.slice(0, 20).map(x => x.codigo).join(', ')
      throw new ErrorGastos(`No se puede deshacer: hay casos con trabajo hecho en la plataforma (${lista}${conTrabajo.length > 20 ? '…' : ''})`, 409)
    }

    // Reparto: se quita lo que puso el cargue en los contratos que solo tienen casos de este cargue
    const contratos = (await db.query<{ contrato: string }>(`
      SELECT DISTINCT k.contrato FROM activos_inm_contratos k WHERE k.caso_id IN (${delCargue})
      AND NOT EXISTS (SELECT 1 FROM activos_inm_contratos o JOIN activos_casos oc ON oc.id = o.caso_id
        WHERE o.contrato = k.contrato AND (oc.cargue_id IS DISTINCT FROM :id))`, { replacements: r, type: QueryTypes.SELECT, transaction })).map(x => x.contrato)
    if (contratos.length) {
      for (const tabla of ['activos_inm_asignacion_contrato', 'activos_inm_asignacion_historial']) {
        await db.query(`DELETE FROM ${tabla} WHERE usuario_id = 'migracion' AND contrato IN (:contratos)`, { replacements: { contratos }, transaction })
      }
    }
    for (const tabla of TABLAS_DEL_CASO) {
      await db.query(`DELETE FROM ${tabla} WHERE caso_id IN (${delCargue})`, { replacements: r, transaction })
    }
    const [, borrados] = await db.query('DELETE FROM activos_casos WHERE cargue_id = :id AND linea_id = :lineaId', { replacements: r, transaction }) as [unknown, { rowCount?: number }]
    await cargue.update({ estado: 'DESHECHO', deshechoPorId: porId, deshechoEn: new Date() }, { transaction })
    return { id, casosBorrados: borrados?.rowCount ?? 0, contratosLiberados: contratos.length }
  })
}

// ── Revisión de fechas del cargue (coordinación) ──

const pendientesSql = `jsonb_path_exists(c.datos, '$.revisionFechas[*] ? (!exists(@.resolucion))')`

export const listarDudasFechas = async (ctx: Contexto, f: { pendientes?: string, pagina?: number, tamano?: number }) => {
  exigirCoordinacion(ctx)
  const tamano = Math.min(Math.max(Number(f.tamano) || 200, 1), 1000)
  const pagina = Math.max(Number(f.pagina) || 1, 1)
  const condicion = f.pendientes === 'no'
    ? `jsonb_array_length(COALESCE(c.datos->'revisionFechas', '[]'::jsonb)) > 0`
    : pendientesSql
  const donde = `FROM activos_casos c WHERE c.linea_id = :lineaId AND ${condicion}`
  const r = { lineaId: ctx.lineaId, tamano, desplazamiento: (pagina - 1) * tamano }
  const [{ total }] = await db.query<{ total: number }>(`SELECT count(*)::int AS total ${donde}`, { replacements: r, type: QueryTypes.SELECT })
  const casos = await db.query<Record<string, unknown>>(`
    SELECT c.codigo, c.locatario, c.estado, c.analista_id AS "analistaId", c.fecha_asignacion AS "fechaAsignacion",
      c.datos->>'actividadId' AS "actividadId", c.datos->'hitos' AS hitos, c.datos->'revisionFechas' AS dudas
    ${donde} ORDER BY c.id LIMIT :tamano OFFSET :desplazamiento`, { replacements: r, type: QueryTypes.SELECT })
  return {
    total,
    casos: casos.map(c => ({ ...c, actividad: ACT[String(c.actividadId)]?.nombre ?? c.actividadId }))
  }
}

const ACCIONES: DecisionFecha['accion'][] = ['PROPUESTA', 'ORIGINAL', 'MANUAL']
const esFecha = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))

// Lo que llega del navegador: solo códigos, ids de duda, acción y la fecha manual
const leerLotes = (v: unknown) => {
  if (!Array.isArray(v) || !v.length) throw new ErrorGastos('Envíe las decisiones')
  if (v.length > 500) throw new ErrorGastos('Máximo 500 casos por vez')
  const hoyIso = hoy()
  return v.map((l: unknown) => {
    const lote = (l && typeof l === 'object' ? l : {}) as { codigo?: unknown, decisiones?: unknown }
    if (typeof lote.codigo !== 'string' || !Array.isArray(lote.decisiones) || !lote.decisiones.length) throw new ErrorGastos('Decisión de fechas no válida')
    const decisiones = lote.decisiones.slice(0, 50).map((d: unknown): DecisionFecha => {
      const x = (d && typeof d === 'object' ? d : {}) as { id?: unknown, accion?: unknown, fecha?: unknown }
      if (typeof x.id !== 'string' || !ACCIONES.includes(x.accion as DecisionFecha['accion'])) throw new ErrorGastos('Decisión de fechas no válida')
      if (x.accion !== 'MANUAL') return { id: x.id.slice(0, 60), accion: x.accion as DecisionFecha['accion'] }
      if (!esFecha(x.fecha)) throw new ErrorGastos(`Fecha manual no válida en ${lote.codigo}`)
      if (x.fecha > hoyIso) throw new ErrorGastos(`La fecha manual de ${lote.codigo} no puede ser futura`)
      return { id: x.id.slice(0, 60), accion: 'MANUAL', fecha: x.fecha }
    })
    return { codigo: lote.codigo.toUpperCase().slice(0, 30), decisiones }
  })
}

export const decidirFechas = async (ctx: Contexto, usuarioId: string, cuerpo: Record<string, unknown>) => {
  exigirCoordinacion(ctx)
  const lotes = leerLotes(cuerpo.lotes)
  const { fechaHora } = sello(usuarioId)
  const r = await ejecutar({ t: 'revision-fechas', lotes, usuarioId, fechaHora })
  return { codigos: r.codigos }
}

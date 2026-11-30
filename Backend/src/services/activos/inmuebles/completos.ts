import { QueryTypes } from 'sequelize'
import { db } from '../../../config/db'
import ActivosAusencias from '../../../models/activos/ausencias'
import ActivosCambiosConfig from '../../../models/activos/cambiosConfig'
import ActivosInmAsignacionContrato from '../../../models/activos/inmAsignacionContrato'
import ActivosInmAsignacionHistorial from '../../../models/activos/inmAsignacionHistorial'
import { COMERCIALES, NOTARIAS } from './lib/datos/catalogos'
import { normasPorActividad } from './lib/dominio/prioridad'
import { normasPorEtapa } from './lib/dominio/plazos'
import { entrenarModelo } from './lib/dominio/prediccion'
import { hoy } from './lib/dominio/calendario'
import type { Caso } from './lib/dominio/tipos'
import { leerCasosPorId } from './persistencia'
import { indiceDe, type DerivadosCaso } from './indice'
import type { Diagnostico } from './lib/dominio/prioridad'
import { acceso, coordina, esBanco, paraQuienPide, type Contexto } from './acceso'
import { datosCoordinacion } from './coordinacion'

// =====================================
// DATOS PARA LAS PANTALLAS (etapa 2e, decisión del usuario: «store por API»)
// Las pantallas del prototipo trabajan con los casos en el navegador y calculan ahí cola, diagnóstico
// e indicadores con la misma copia de las reglas. Aquí se entregan:
//   · los casos que la persona puede ver, completos (o solo unos códigos y sus hermanos de contrato,
//     para refrescar después de cada acción);
//   · lo que las reglas del navegador necesitan para quedar iguales a las del servidor: catálogos,
//     cambios de configuración, tabla de reparto, ausencias, y las normas de duración y el modelo de
//     pronóstico, que salen de TODOS los casos (si una analista los calculara con los suyos, su cola
//     se ordenaría distinto a la de la coordinación).
// =====================================

// Condición SQL de los casos que la persona puede ver: la misma de la lista de casos
export const condicionVisibles = (ctx: Contexto): { sql: string, r: Record<string, unknown> } | null => {
  const r: Record<string, unknown> = { lineaId: ctx.lineaId, yo: ctx.usuario ? Number(ctx.usuario.id) : 0, yoTexto: ctx.usuario?.id ?? '' }
  const veTodo = coordina(ctx) || esBanco(ctx) || ctx.usuario?.rol === 'ABOGADO'
  if (veTodo) return { sql: 'c.linea_id = :lineaId', r }
  if (!ctx.usuario) return null
  r.cubiertos = ctx.cubiertos.length ? ctx.cubiertos.map(Number) : [0]
  r.companeras = ctx.usuarios.filter(u => u.grupo === 'CONTACTO').map(u => Number(u.id))
  return {
    sql: `c.linea_id = :lineaId AND (
      c.analista_id = :yo OR c.analista_id IN (:cubiertos)
      OR (${ctx.usuario.grupo === 'CONTACTO' && ctx.usuario.rol === 'ANALISTA' ? `a.etapa = 'CONTACTO CON EL LOCATARIO' AND c.analista_id IN (:companeras)` : 'FALSE'})
      OR EXISTS (SELECT 1 FROM activos_gestiones g WHERE g.caso_id = c.id AND g.usuario_id = :yo)
      OR c.datos->'historial' @> jsonb_build_array(jsonb_build_object('analistaId', CAST(:yoTexto AS text)))
      OR c.datos->'solicitudPortal'->>'tipo' = 'JURIDICA'
    )`,
    r
  }
}

const LOTE = 500

// Casos que la persona puede ver, con sus indicadores y diagnóstico ya calculados en el servidor.
// Sin `codigos`: todos los visibles, en versión ligera (sin la trazabilidad de la base salvo la última
// gestión), desde el índice en memoria. Con `codigos`: solo esos y los que comparten contrato, completos
// (para la ficha y para refrescar después de cada acción)
export const casosCompletos = async (ctx: Contexto, codigosPedidos?: string[]) => {
  const vis = condicionVisibles(ctx)
  type Fila = { caso: Caso, acceso: 'gestion' | 'consulta', completo: boolean, derivados?: DerivadosCaso, diag?: Diagnostico }
  if (!vis) return { hoy: hoy(), casos: [] as Fila[] }
  const ix = await indiceDe(ctx.lineaId)
  const casos: Fila[] = []
  if (!codigosPedidos) {
    for (const e of ix.entradas.values()) {
      const nivel = acceso(ctx, e.caso)
      if (nivel) casos.push({ caso: paraQuienPide(ctx, e.caso), acceso: nivel, completo: false, derivados: e.derivados, diag: e.diag })
    }
    casos.sort((a, b) => a.caso.codigo.localeCompare(b.caso.codigo, 'es', { numeric: true }))
    return { hoy: ix.hoy, casos }
  }
  const codigos = [...new Set(codigosPedidos.map(c => c.trim().toUpperCase()).filter(Boolean))].slice(0, 500)
  if (!codigos.length) return { hoy: hoy(), casos }
  const r = { ...vis.r, codigos }
  const ids = (await db.query<{ id: number }>(`
    SELECT c.id FROM activos_casos c LEFT JOIN activos_actividades a ON a.id = c.actividad_id
    WHERE ${vis.sql} AND c.id IN (
      SELECT k2.caso_id FROM activos_inm_contratos k2 WHERE k2.contrato_digitos IN (
        SELECT k.contrato_digitos FROM activos_inm_contratos k JOIN activos_casos x ON x.id = k.caso_id
        WHERE x.linea_id = :lineaId AND x.codigo IN (:codigos))
      UNION SELECT x.id FROM activos_casos x WHERE x.linea_id = :lineaId AND x.codigo IN (:codigos))
    ORDER BY c.id`, { replacements: r, type: QueryTypes.SELECT })).map(x => x.id)
  for (let i = 0; i < ids.length; i += LOTE) {
    for (const caso of await leerCasosPorId(ids.slice(i, i + LOTE))) {
      const nivel = acceso(ctx, caso)
      const e = ix.porCodigo.get(caso.codigo)
      if (nivel) casos.push({ caso: paraQuienPide(ctx, caso), acceso: nivel, completo: true, derivados: e?.derivados, diag: e?.diag })
    }
  }
  return { hoy: ix.hoy, casos }
}

// La lista completa ya convertida a texto. Coordinación y banco ven todos los casos con el mismo nivel,
// así que la respuesta es igual para todos ellos: se arma una vez por cambio del índice (con la base
// real, revisar el acceso de 2.660 casos y convertirlos a JSON eran ~0,7 s en cada entrada)
let listaArmada: { clave: string, json: string } | null = null
export const casosCompletosJson = async (ctx: Contexto): Promise<string> => {
  if (!coordina(ctx) && !esBanco(ctx)) return JSON.stringify(await casosCompletos(ctx))
  const ix = await indiceDe(ctx.lineaId)
  const clave = `${ctx.lineaId}|${ix.revision}|${ix.hoy}|${esBanco(ctx) ? 'banco' : 'coordinacion'}`
  if (listaArmada?.clave !== clave) listaArmada = { clave, json: JSON.stringify(await casosCompletos(ctx)) }
  return listaArmada.json
}

// Normas y modelo de todos los casos de la línea. Se recalculan si cambió el día o algún caso
// (la huella es el número de casos y su última modificación)
let cache: { clave: string, valor: unknown } | null = null
const aprendizaje = async (lineaId: number) => {
  const [h] = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM activos_casos WHERE linea_id = :lineaId`,
    { replacements: { lineaId }, type: QueryTypes.SELECT })
  // Normas de duración y modelo cambian poco en el día: se recalculan al cambiar el día o el número de
  // casos (antes también con cada gestión, y con la base real eran ~17 s cada vez)
  const clave = `${lineaId}|${hoy()}|${h?.n}`
  if (cache?.clave === clave) return cache.valor
  // Solo el caso (recorrido, hitos, estado): gestiones y documentos no entran en estos cálculos
  const filas = await db.query<{ codigo: string, datos: Caso }>(
    `SELECT codigo, datos FROM activos_casos WHERE linea_id = :lineaId`, { replacements: { lineaId }, type: QueryTypes.SELECT })
  const casos = filas.map(f => ({ ...f.datos, codigo: f.codigo, gestiones: [], documentos: [] }))
  const valor = { normas: normasPorActividad(casos), normasEtapa: normasPorEtapa(casos), modelo: entrenarModelo(casos) }
  cache = { clave, valor }
  return valor
}

// Duración típica de cada actividad (para el tiempo estimado del portal del locatario)
export const normasDeLinea = async (lineaId: number) => ((await aprendizaje(lineaId)) as { normas: ReturnType<typeof normasPorActividad> }).normas

// Todo lo que necesitan las reglas del navegador además de los casos
export const referencias = async (ctx: Contexto) => {
  const [cambios, actual, historial, ausencias, aprendido, coordinacion] = await Promise.all([
    ActivosCambiosConfig.findAll({ where: { lineaId: ctx.lineaId, tipo: ['config', 'actividad-config'] }, attributes: ['tipo', 'cambio', 'area', 'resumen', 'porId', 'createdAt'], order: [['id', 'ASC']] }),
    ActivosInmAsignacionContrato.findAll({ attributes: ['contrato', 'analistaId', 'origen', 'regla', 'posicion', 'fecha', 'usuarioId', 'motivo'] }),
    coordina(ctx) ? ActivosInmAsignacionHistorial.findAll({ attributes: ['contrato', 'analistaId', 'origen', 'regla', 'posicion', 'fecha', 'usuarioId', 'motivo'], order: [['id', 'ASC']] }) : [],
    ActivosAusencias.findAll({ where: { lineaId: ctx.lineaId }, order: [['desde', 'DESC']], limit: 500 }),
    // Del índice en memoria (calculado una vez al día con todos los casos)
    indiceDe(ctx.lineaId).then(ix => ({ normas: ix.normas, normasEtapa: ix.normasEtapa, modelo: ix.modelo })),
    datosCoordinacion(ctx.lineaId)
  ])
  return {
    hoy: hoy(),
    notarias: NOTARIAS,
    comerciales: COMERCIALES,
    cambiosConfig: cambios,
    asignaciones: { actual, historial },
    ausencias: ausencias.map(a => ({
      id: String(a.id), usuarioId: String(a.usuarioId), reemplazoId: String(a.reemplazoId), desde: a.desde, hasta: a.hasta,
      motivo: a.motivo, creadaPor: a.creadaPor ? String(a.creadaPor) : '', terminadaEl: a.terminadaEl ?? undefined
    })),
    ...(aprendido as object),
    // Metas por persona y movimientos de equipo son internos de GPA: el banco no los recibe
    ...(esBanco(ctx) ? { ...coordinacion, metas: [], movimientosEquipo: [] } : coordinacion)
  }
}

import { QueryTypes } from 'sequelize'
import { db } from '../../../config/db'
import { alertaActualizacion, alertaContacto, diasEstacionado, diasSinGestion, proximaGestion, resumenANS, tiemposActor } from './lib/dominio/indicadores'
import { diagnosticar, normasPorActividad, type Diagnostico, type NormaActividad } from './lib/dominio/prioridad'
import { normasPorEtapa, type NormaEtapa } from './lib/dominio/plazos'
import { entrenarModelo, pronosticar, type ModeloTiempos, type Pronostico } from './lib/dominio/prediccion'
import { hoy } from './lib/dominio/calendario'
import type { Caso, Documento, Etapa, Gestion } from './lib/dominio/tipos'

// =====================================
// ÍNDICE DE CASOS EN MEMORIA (el backend hace el trabajo pesado)
// Con la base real (2.660 casos, 104.142 gestiones, 101.441 de ellas la trazabilidad de la base) el
// navegador descargaba 37 MB y el servidor tardaba ~27 s en leerlos en cada entrada a Inmuebles.
// Aquí se leen una vez y se mantienen al día:
//   · cada caso en versión ligera: sin las gestiones de la base (origen MIGRACION) salvo la última,
//     que es la única que usan las reglas (fecha de la última gestión). Comprobado con la base real:
//     indicadores y diagnóstico idénticos en los 2.660 casos. La ficha pide el caso completo;
//   · sus indicadores (derivados), pronóstico y diagnóstico, con las mismas reglas del prototipo;
//   · normas y modelo de pronóstico de toda la línea, una vez al día.
// Cada consulta compara la versión de cada caso con la base (una consulta de ids) y relee solo los
// que cambiaron, aparecieron o se borraron. Así funciona con varios procesos (API, worker) y con
// cambios hechos por scripts, sin avisos entre ellos.
// =====================================

export interface DerivadosCaso {
  alerta: ReturnType<typeof alertaActualizacion>
  alertaContacto: string
  proxima: string | null
  diasSinGestion: number
  estacionado: number
  tiempos: ReturnType<typeof tiemposActor>
  ans: ReturnType<typeof resumenANS>
  pronostico: Pronostico | null
}

export interface EntradaIndice {
  id: number
  codigo: string
  version: number
  caso: Caso
  derivados: DerivadosCaso
  diag: Diagnostico
}

interface Indice {
  lineaId: number
  hoy: string
  entradas: Map<number, EntradaIndice>
  porCodigo: Map<string, EntradaIndice>
  normas: Record<string, NormaActividad>
  normasEtapa: Record<Etapa, NormaEtapa>
  modelo: ModeloTiempos
  // Sube con cualquier cambio (casos, día): sirve de llave para respuestas ya armadas
  revision: number
}

const indices = new Map<number, Indice>()
// Una sola sincronización a la vez por línea (las demás esperan la misma promesa)
const enCurso = new Map<number, Promise<Indice>>()

const TANDA = 500

// Casos ligeros por id, con consultas crudas (sin instanciar modelos: con 100 mil gestiones pesa)
const leerLigeros = async (ids: number[]): Promise<Map<number, { codigo: string, version: number, caso: Caso }>> => {
  const salida = new Map<number, { codigo: string, version: number, caso: Caso }>()
  for (let i = 0; i < ids.length; i += TANDA) {
    const tanda = ids.slice(i, i + TANDA)
    const r = { ids: tanda }
    const [filas, gestiones, documentos] = await Promise.all([
      db.query<{ id: number, codigo: string, version: number, datos: Caso }>(
        'SELECT id, codigo, version, datos FROM activos_casos WHERE id IN (:ids)', { replacements: r, type: QueryTypes.SELECT }),
      // Todas las que no son de la base y, de las de la base, solo la última de cada caso
      db.query<{ caso_id: number, datos: Gestion }>(`
        SELECT caso_id, datos FROM (
          SELECT g.id, g.caso_id, g.datos FROM activos_gestiones g WHERE g.caso_id IN (:ids) AND g.origen <> 'MIGRACION'
          UNION ALL
          SELECT * FROM (SELECT DISTINCT ON (g.caso_id) g.id, g.caso_id, g.datos FROM activos_gestiones g
            WHERE g.caso_id IN (:ids) AND g.origen = 'MIGRACION' ORDER BY g.caso_id, g.id DESC) m
        ) x ORDER BY id`, { replacements: r, type: QueryTypes.SELECT }),
      db.query<{ caso_id: number, datos: Documento }>(
        'SELECT caso_id, datos FROM activos_documentos WHERE caso_id IN (:ids) ORDER BY id', { replacements: r, type: QueryTypes.SELECT })
    ])
    const gPor = new Map<number, Gestion[]>()
    for (const g of gestiones) { const l = gPor.get(g.caso_id) ?? []; l.push(g.datos); gPor.set(g.caso_id, l) }
    const dPor = new Map<number, Documento[]>()
    for (const d of documentos) { const l = dPor.get(d.caso_id) ?? []; l.push(d.datos); dPor.set(d.caso_id, l) }
    for (const f of filas) {
      // Las de la base y las demás quedan en orden de fecha, como las guardan las reglas
      const gs = (gPor.get(f.id) ?? []).sort((a, b) => a.fecha.localeCompare(b.fecha))
      salida.set(f.id, { codigo: f.codigo, version: f.version, caso: { ...f.datos, codigo: f.codigo, gestiones: gs, documentos: dPor.get(f.id) ?? [] } })
    }
  }
  return salida
}

const calcularDerivadosCaso = (c: Caso, modelo: ModeloTiempos, hoyIso: string): DerivadosCaso => ({
  alerta: alertaActualizacion(c, hoyIso),
  alertaContacto: alertaContacto(c, hoyIso),
  proxima: proximaGestion(c),
  diasSinGestion: diasSinGestion(c, hoyIso),
  estacionado: diasEstacionado(c, hoyIso),
  tiempos: tiemposActor(c, hoyIso),
  ans: resumenANS(c, hoyIso),
  pronostico: pronosticar(c, modelo, hoyIso)
})

// Casos que comparten algún contrato (el diagnóstico mira a los hermanos)
const hermanosDe = (ix: Indice, c: Caso, porContrato: Map<string, EntradaIndice[]>) =>
  [...new Set(c.contratos.flatMap(k => porContrato.get(k) ?? []))].filter(e => e.codigo !== c.codigo)

const indicePorContrato = (ix: Indice) => {
  const m = new Map<string, EntradaIndice[]>()
  for (const e of ix.entradas.values()) for (const k of e.caso.contratos) { const l = m.get(k) ?? []; l.push(e); m.set(k, l) }
  return m
}

// Normas y modelo de toda la línea (del caso sin gestiones, como antes) y todo lo que depende del día
const recalcularTodo = (ix: Indice, hoyIso: string) => {
  const casos = [...ix.entradas.values()].map(e => ({ ...e.caso, gestiones: [], documentos: [] }))
  ix.normas = normasPorActividad(casos)
  ix.normasEtapa = normasPorEtapa(casos)
  ix.modelo = entrenarModelo(casos)
  ix.hoy = hoyIso
  for (const e of ix.entradas.values()) e.derivados = calcularDerivadosCaso(e.caso, ix.modelo, hoyIso)
  const pc = indicePorContrato(ix)
  for (const e of ix.entradas.values()) e.diag = diagnosticar(e.caso, e.derivados, ix.normas, hermanosDe(ix, e.caso, pc).map(x => x.caso), hoyIso, ix.normasEtapa)
}

const sincronizar = async (lineaId: number): Promise<Indice> => {
  const hoyIso = hoy()
  const versiones = await db.query<{ id: number, version: number }>(
    'SELECT id, version FROM activos_casos WHERE linea_id = :lineaId', { replacements: { lineaId }, type: QueryTypes.SELECT })
  let ix = indices.get(lineaId)
  const nuevo = !ix
  if (!ix) {
    ix = { lineaId, hoy: hoyIso, entradas: new Map(), porCodigo: new Map(), normas: {}, normasEtapa: {} as Indice['normasEtapa'], modelo: entrenarModelo([]), revision: 0 }
  }
  const vigentes = new Set(versiones.map(v => v.id))
  const borrados = [...ix.entradas.keys()].filter(id => !vigentes.has(id))
  const cambiados = versiones.filter(v => ix!.entradas.get(v.id)?.version !== v.version).map(v => v.id)

  const tocados = new Set<string>()
  for (const id of borrados) {
    const e = ix.entradas.get(id)!
    ix.entradas.delete(id); ix.porCodigo.delete(e.codigo)
    e.caso.contratos.forEach(k => tocados.add(k))
  }
  if (cambiados.length) {
    const leidos = await leerLigeros(cambiados)
    for (const [id, l] of leidos) {
      const antes = ix.entradas.get(id)
      antes?.caso.contratos.forEach(k => tocados.add(k))
      if (antes && antes.codigo !== l.codigo) ix.porCodigo.delete(antes.codigo)
      const e: EntradaIndice = { id, codigo: l.codigo, version: l.version, caso: l.caso, derivados: antes?.derivados as DerivadosCaso, diag: antes?.diag as Diagnostico }
      ix.entradas.set(id, e); ix.porCodigo.set(l.codigo, e)
      l.caso.contratos.forEach(k => tocados.add(k))
    }
  }

  if (nuevo || ix.hoy !== hoyIso) {
    // Primera vez o cambio de día: normas, modelo y todos los indicadores (dependen de la fecha)
    recalcularTodo(ix, hoyIso)
    ix.revision++
  } else if (cambiados.length || borrados.length) {
    // Solo los cambiados y los que comparten contrato con ellos (su diagnóstico mira a los hermanos)
    const pc = indicePorContrato(ix)
    const afectados = new Set<EntradaIndice>()
    for (const id of cambiados) { const e = ix.entradas.get(id); if (e) afectados.add(e) }
    for (const k of tocados) for (const e of pc.get(k) ?? []) afectados.add(e)
    for (const e of afectados) if (cambiados.includes(e.id)) e.derivados = calcularDerivadosCaso(e.caso, ix.modelo, hoyIso)
    for (const e of afectados) e.diag = diagnosticar(e.caso, e.derivados, ix.normas, hermanosDe(ix, e.caso, pc).map(x => x.caso), hoyIso, ix.normasEtapa)
    ix.revision++
  }
  indices.set(lineaId, ix)
  return ix
}

// El índice de la línea al día con la base
export const indiceDe = async (lineaId: number): Promise<Indice> => {
  const actual = enCurso.get(lineaId)
  if (actual) return actual
  const p = sincronizar(lineaId).finally(() => enCurso.delete(lineaId))
  enCurso.set(lineaId, p)
  return p
}

// Para que la primera persona del día no espere la construcción: se arma al arrancar el proceso
export const precalentarIndice = (lineaId: number) => {
  const t = Date.now()
  indiceDe(lineaId)
    .then(ix => console.log(`🏢 Índice de Inmuebles: ${ix.entradas.size} casos en ${Math.round((Date.now() - t) / 1000)} s`))
    .catch(e => console.error('❌ Índice de Inmuebles:', e instanceof Error ? e.message : e))
}

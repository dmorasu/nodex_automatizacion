"use client"
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import { normasPorEtapa as calcularNormasEtapa, type NormaEtapa } from "@/lib/inmuebles/dominio/plazos"
import { ACT } from "@/lib/inmuebles/dominio/actividades"
import { esElegible, type RegistroAsignacion, type TablaAsignaciones } from "@/lib/inmuebles/dominio/asignacion"
import { hoy as hoyFn } from "@/lib/inmuebles/dominio/calendario"
import {
  alertaActualizacion, alertaContacto, diasEstacionado, diasSinGestion, proximaGestion, resumenANS, tiemposActor,
  gestionesUnicas, type ResumenANS, type TiemposActor
} from "@/lib/inmuebles/dominio/indicadores"
import { diagnosticar, diagnosticoPara, enCola, normasPorActividad, ordenGestion, type Diagnostico, type NormaActividad } from "@/lib/inmuebles/dominio/prioridad"
import { entrenarModelo, pronosticar, type ModeloTiempos, type Pronostico } from "@/lib/inmuebles/dominio/prediccion"
import { esJuridico, type DatosNuevoCaso, type EntradaGestion } from "@/lib/inmuebles/dominio/motor"
import { armarCorreo, type IdPlantilla } from "@/lib/inmuebles/dominio/notificaciones"
import type { AlertaActualizacion, Ausencia, Caso, Comercial, Documento, Etapa, Grupo, Horario, MetaMensual, MovimientoEquipo, Usuario } from "@/lib/inmuebles/dominio/tipos"
import { COM, COMERCIALES, NOTARIAS, type Notaria } from "@/lib/inmuebles/datos/catalogos"
import { aplicarCambio, type AreaConfig, type CambioConfig } from "@/lib/inmuebles/datos/configuracion"
import type { DecisionFecha } from "@/lib/inmuebles/datos/coherencia-fechas"
import { avisar } from "./ui"

// =====================================
// DATOS DE FINALIZACIONES LEASING INMUEBLES EN EL NAVEGADOR (etapa 2e, «store por API»)
// Reemplaza lib/datos/store.tsx del prototipo con la misma forma de contexto (useDatos), para que las
// pantallas copiadas cambien lo mínimo. Diferencias:
//   · los casos vienen de la API (los que la persona puede ver) y cada acción va al servidor, que es
//     quien valida y guarda; luego se vuelven a pedir los casos tocados y sus hermanos de contrato;
//   · por eso las acciones son asíncronas (en el prototipo devolvían el resultado en el acto);
//   · catálogos, cambios de configuración, tabla de reparto, ausencias, normas y modelo de pronóstico
//     vienen del servidor (/referencias), para que la copia de las reglas diga lo mismo que la suya;
//   · el correo de una gestión no viaja armado: se manda { plantilla, anexos, observacion } y lo
//     arma el servidor.
// =====================================

const API = "/api/backend/activos/inmuebles"

export interface Derivados {
  alerta: AlertaActualizacion
  alertaContacto: string
  proxima: string | null
  diasSinGestion: number
  estacionado: number
  tiempos: TiemposActor
  ans: ResumenANS
  pronostico: Pronostico | null
}

type Nivel = "gestion" | "consulta"
// Lo que entrega el servidor por caso: el caso (ligero o completo) con sus indicadores y diagnóstico
// ya calculados con las mismas reglas (índice en memoria del backend)
type FilaServidor = { caso: Caso, completo?: boolean, derivados?: Derivados, diag?: Diagnostico }
type ResultadoGestion = { ok: string[], errores: { codigo: string, error: string }[] }

export interface Ctx {
  casos: Caso[]
  porCodigo: Map<string, Caso>
  derivados: Map<string, Derivados>
  modelo: ModeloTiempos
  usuarios: Usuario[]
  usuario: Usuario | null
  modo: "personal" | "supervision"
  setModo: (m: "personal" | "supervision") => void
  tieneCoordinacion: boolean
  hoy: string
  diag: Map<string, Diagnostico>
  normas: Record<string, NormaActividad>
  normasEtapa: Record<Etapa, NormaEtapa>
  cola: Caso[]
  gestionesHoy: number
  ausencias: Ausencia[]
  ausenciasVigentes: Ausencia[]
  cubiertosPor: (usuarioId?: string | null) => string[]
  puedeVer: (c: Caso) => boolean
  acceso: (c: Caso) => Nivel | null
  esContingencia: (c: Caso) => boolean
  asignaciones: TablaAsignaciones
  // ── Coordinación (parte 2). Las acciones muestran ellas mismas el error y devuelven si salió bien ──
  metas: MetaMensual[]
  fijarMeta: (usuarioId: string, mes: string, valor: number, sugerida: number) => Promise<boolean>
  movimientosEquipo: MovimientoEquipo[]
  // Solo personas que ya tienen perfil en la línea: las altas se hacen en Administración (decisión del usuario)
  agregarAEquipo: (grupo: Grupo, u: { id?: string }, motivo?: string) => Promise<boolean>
  retirarDeEquipo: (usuarioId: string, motivo?: string) => Promise<boolean>
  fijarHorario: (usuarioId: string, h: Horario | null) => Promise<boolean>
  registrarAusencia: (a: Omit<Ausencia, "id" | "creadaPor">) => Promise<boolean>
  terminarAusencia: (id: string) => Promise<boolean>
  cambiosConfig: { area: AreaConfig, resumen: string, porId: string, fecha: string }[]
  guardarConfig: (cambio: CambioConfig, area: AreaConfig, resumen: string) => Promise<boolean>
  metasFactura: Record<string, { meta?: number, facturado?: number }>
  cortesFactura: Record<string, string>
  fijarCorteFactura: (mes: string, fecha: string) => Promise<boolean>
  resolverFechas: (lotes: { codigo: string, decisiones: DecisionFecha[] }[]) => Promise<boolean>
  // Consultas del portal del locatario: llegan con el portal (etapa 5)
  consultas: { fecha: string, contrato: string, documento: string, estado: string, exito: boolean }[]
  listo: boolean
  error: string | null
  ocupado: boolean
  recargar: () => Promise<void>
  // Vuelve a pedir unos casos al servidor (después de crear trámites o gastos desde el caso)
  refrescar: (codigos: string[]) => Promise<void>
  // La carga inicial trae los casos sin la trazabilidad de la base (salvo la última): la ficha y la
  // revisión de fechas piden el caso completo con esto
  asegurarCompleto: (codigo: string) => Promise<void>
  esCompleto: (codigo: string) => boolean
  // Direcciones de Nodex Trámites y Nodex Gastos para abrir lo creado desde el caso
  apps: AppsNodex
  crearComercial: (nombre: string, correo: string) => Promise<string>
  crear: (d: DatosNuevoCaso, docs?: Omit<Documento, "id">[], notificar?: boolean) => Promise<string>
  crearVarios: (ds: DatosNuevoCaso[]) => Promise<{ creados: string[], errores: { fila: number, error: string }[] }>
  gestionar: (codigos: string[], e: EntradaGestion | ((caso: Caso) => EntradaGestion)) => Promise<ResultadoGestion>
  // Estas cuatro muestran ellas mismas el error del servidor y devuelven si salió bien (en el
  // prototipo varias pantallas las llaman sin esperar el resultado)
  actualizarDatos: (codigo: string, patch: Partial<Caso>, resumen: string) => Promise<boolean>
  reasignar: (codigo: string, nuevoId: string | null, motivo: string) => Promise<boolean>
  subirDocumento: (codigo: string, tipo: string, archivo: File) => Promise<boolean>
  revisarDocumento: (codigo: string, docId: string, estado: Documento["estado"], obs?: string, checklist?: Record<string, boolean>) => Promise<boolean>
}

const C = createContext<Ctx | null>(null)

// Quien entra (de la sesión de la app): sirve cuando solo tiene un perfil general, sin perfil en la línea
export type Yo = { id: string, nombre: string, correo: string }

type Sesion = { usuario: Usuario | null, general: boolean, coordina: boolean, cubiertos: string[], usuarios: Usuario[] }
type Referencias = {
  hoy: string
  notarias: Notaria[]
  comerciales: Comercial[]
  cambiosConfig: { tipo: string, cambio: unknown, area: string | null, resumen: string | null, porId: number | null, createdAt: string }[]
  asignaciones: { actual: RegistroAsignacion[], historial: RegistroAsignacion[] }
  ausencias: Ausencia[]
  normas: Record<string, NormaActividad>
  normasEtapa: Record<Etapa, NormaEtapa>
  modelo: ModeloTiempos
  metas: MetaMensual[]
  cortesFactura: Record<string, string>
  movimientosEquipo: MovimientoEquipo[]
}

// ── Llamadas a la API ──

export class ErrorApi extends Error {
  constructor(mensaje: string, public status: number) { super(mensaje) }
}

export const api = async <T = unknown>(ruta: string, opciones: RequestInit & { json?: unknown } = {}): Promise<T> => {
  const { json, ...resto } = opciones
  const respuesta = await fetch(`${API}${ruta}`, {
    ...resto,
    ...(json !== undefined && { body: JSON.stringify(json), headers: { "Content-Type": "application/json", ...resto.headers } }),
    cache: "no-store"
  })
  const cuerpo = await respuesta.json().catch(() => null)
  if (!respuesta.ok) {
    if (respuesta.status === 401) window.location.href = "/auth/login"
    throw new ErrorApi(cuerpo?.error ?? "Hubo un error, intenta de nuevo", respuesta.status)
  }
  return cuerpo as T
}

// ── Reglas en memoria iguales a las del servidor ──
// Las reglas leen objetos del módulo (catálogos, actividades, plantillas…). Se llenan una sola vez por
// carga de la página: los cambios de configuración no se pueden aplicar dos veces
let reglasListas = false
const prepararReglas = (r: Referencias) => {
  NOTARIAS.splice(0, NOTARIAS.length, ...r.notarias)
  COMERCIALES.splice(0, COMERCIALES.length, ...r.comerciales)
  for (const k of Object.keys(COM)) delete COM[k]
  for (const c of COMERCIALES) COM[c.id] = c
  if (reglasListas) return
  for (const c of r.cambiosConfig) {
    if (c.tipo === "config") aplicarCambio(c.cambio as CambioConfig)
    else if (c.tipo === "actividad-config") {
      const { id, patch } = c.cambio as { id: string, patch: Record<string, unknown> }
      if (ACT[id]) Object.assign(ACT[id], patch)
    }
  }
  reglasListas = true
}

const tablaDe = (a: Referencias["asignaciones"]): TablaAsignaciones => ({
  actual: new Map(a.actual.map(r => [r.contrato, { ...r, motivo: r.motivo ?? undefined, posicion: r.posicion ?? undefined }])),
  historial: a.historial,
  posiciones: new Map(a.actual.filter(r => r.posicion).map(r => [r.contrato, r.posicion!]))
})

// El navegador arma el correo para mostrarlo; al servidor solo va lo que eligió la persona
const pedidoCorreo = (e: EntradaGestion, caso: Caso) => {
  const n = e.notificacion
  if (!n) return undefined
  const plantilla = n.plantilla as IdPlantilla
  // Los anexos van al principio de los adjuntos: los que no trae la plantilla sola son los elegidos
  const solos = armarCorreo(plantilla, caso).adjuntos
  const anexos = n.adjuntos.filter(a => !solos.includes(a))
  const observacion = typeof n.valores?.OBSERVACION === "string" && n.valores.OBSERVACION ? n.valores.OBSERVACION : undefined
  return { plantilla, anexos: anexos.length ? anexos : undefined, observacion, escritura: e.datos }
}
const paraEnviar = (e: EntradaGestion, caso: Caso) => {
  const { notificacion: _n, ...resto } = e
  return { ...resto, correo: pedidoCorreo(e, caso) }
}

// ── Nombres (como el prototipo: módulo, para usarlos fuera de React) ──

let REGISTRO_USUARIOS: Usuario[] = []
export const nombreUsuario = (id?: string | null) => (id === "portal" ? "Locatario (portal)" : id === "sistema" ? "Sistema" : id === "pre-revision" ? "Pre-revisión automática" : id === "migracion" ? "Base Excel (migración)" : REGISTRO_USUARIOS.find(u => u.id === id)?.nombre ?? "—")
export const usuarioRegistrado = (id?: string | null) => REGISTRO_USUARIOS.find(u => u.id === id)
export const actividadNombre = (id?: string | null) => (id ? ACT[id]?.nombre ?? id : "—")
export const rolDe = (id?: string | null) => { const u = REGISTRO_USUARIOS.find(x => x.id === id); return !u ? "" : u.rol === "ABOGADO" || u.grupo === "JURIDICO" ? "Abogado" : u.rol === "COORDINADOR" ? "Coordinación" : "Analista" }
export const enGestionDe = (id?: string | null) => { const r = rolDe(id); return r ? `${nombreUsuario(id)} (${r})` : nombreUsuario(id) }

const CLAVE_MODO = "nodex-activos-inmuebles-modo"
const SIN_CONSULTAS: Ctx["consultas"] = []

export type AppsNodex = { tramites: string | null, gastos: string | null }
const SIN_APPS: AppsNodex = { tramites: null, gastos: null }

// Lo último cargado, en memoria de la pestaña: al volver a Inmuebles (desde Inicio o Administración)
// se muestra al instante y se actualiza por detrás. Se pierde al recargar la página
type Guardado = { yo: string, sesion: Sesion, refs: Referencias, casos: Caso[], calculos: Map<string, { derivados?: Derivados, diag?: Diagnostico }>, completos: Set<string> }
let GUARDADO: Guardado | null = null

export function ProveedorDatos({ yo, apps = SIN_APPS, children }: { yo: Yo, apps?: AppsNodex, children: React.ReactNode }) {
  const HOY = useMemo(() => hoyFn(), [])
  const previo = GUARDADO?.yo === yo.id ? GUARDADO : null
  const [sesion, setSesion] = useState<Sesion | null>(previo?.sesion ?? null)
  const [refs, setRefs] = useState<Referencias | null>(previo?.refs ?? null)
  const [casos, setCasos] = useState<Caso[]>(previo?.casos ?? [])
  const [calculos, setCalculos] = useState<Map<string, { derivados?: Derivados, diag?: Diagnostico }>>(previo?.calculos ?? new Map())
  const [completos, setCompletos] = useState<Set<string>>(previo?.completos ?? new Set())
  useEffect(() => {
    if (sesion && refs) GUARDADO = { yo: yo.id, sesion, refs, casos, calculos, completos }
  }, [yo.id, sesion, refs, casos, calculos, completos])
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const recargar = useCallback(async () => {
    try {
      setError(null)
      const [s, r, c] = await Promise.all([
        api<Sesion>("/sesion"),
        api<Referencias>("/referencias"),
        api<{ casos: FilaServidor[] }>("/casos/completos")
      ])
      prepararReglas(r)
      setSesion(s)
      setRefs(r)
      setCasos(c.casos.map(x => x.caso))
      setCalculos(new Map(c.casos.map(x => [x.caso.codigo, { derivados: x.derivados, diag: x.diag }])))
      setCompletos(new Set(c.casos.filter(x => x.completo).map(x => x.caso.codigo)))
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron cargar los casos")
    }
  }, [])
  useEffect(() => { void recargar() }, [recargar])

  // Después de una acción de coordinación: equipos, ausencias, metas… cambian sesión y referencias
  const recargarReferencias = useCallback(async () => {
    const [s, r] = await Promise.all([api<Sesion>("/sesion"), api<Referencias>("/referencias")])
    prepararReglas(r)
    setSesion(s)
    setRefs(r)
  }, [])

  // Después de una acción: los casos tocados y sus hermanos de contrato, como los ve ahora el servidor
  const refrescar = useCallback(async (codigos: string[]) => {
    if (!codigos.length) return
    const r = await api<{ casos: FilaServidor[] }>(`/casos/completos?codigos=${encodeURIComponent(codigos.join(","))}`)
    const nuevos = new Map(r.casos.map(x => [x.caso.codigo, x.caso]))
    setCalculos(prev => {
      const m = new Map(prev)
      for (const x of r.casos) m.set(x.caso.codigo, { derivados: x.derivados, diag: x.diag })
      return m
    })
    setCompletos(prev => new Set([...prev, ...r.casos.filter(x => x.completo).map(x => x.caso.codigo)]))
    setCasos(prev => {
      const pedidos = new Set(codigos)
      // Los pedidos que ya no vuelven dejaron de ser visibles (ej: reasignados a otra persona)
      const quedan = prev.filter(c => !nuevos.has(c.codigo) && !pedidos.has(c.codigo))
      return [...quedan, ...nuevos.values()].sort((a, b) => a.codigo.localeCompare(b.codigo, "es", { numeric: true }))
    })
  }, [])

  const esCompleto = useCallback((codigo: string) => completos.has(codigo), [completos])
  const asegurarCompleto = useCallback(async (codigo: string) => {
    if (!completos.has(codigo)) await refrescar([codigo])
  }, [completos, refrescar])

  const conEspera = useCallback(async <T,>(f: () => Promise<T>): Promise<T> => {
    setOcupado(true)
    try { return await f() } finally { setOcupado(false) }
  }, [])
  const avisando = useCallback(async (f: () => Promise<void>) => {
    try { await conEspera(f); return true } catch (e) { avisar(e instanceof Error ? e.message : "No se pudo guardar", "error"); return false }
  }, [conEspera])

  const usuarios = useMemo(() => sesion?.usuarios ?? [], [sesion])
  REGISTRO_USUARIOS = usuarios

  const tieneCoordinacion = !!sesion?.coordina
  const [modo, setModoS] = useState<"personal" | "supervision">(() => {
    try { return localStorage.getItem(CLAVE_MODO) === "supervision" ? "supervision" : "personal" } catch { return "personal" }
  })
  const setModo = useCallback((m: "personal" | "supervision") => {
    setModoS(m)
    try { localStorage.setItem(CLAVE_MODO, m) } catch { /* sin almacenamiento */ }
  }, [])

  // Con solo un perfil general (sin perfil en la línea) se trabaja como la coordinación
  const real = useMemo<Usuario | null>(() => {
    if (!sesion) return null
    if (sesion.usuario) return sesion.usuario
    return sesion.general ? { id: yo.id, nombre: yo.nombre, correo: yo.correo, rol: "COORDINADOR", cargo: "Coordinación", activo: true } : null
  }, [sesion, yo])
  // En su modo personal, quien coordina trabaja con el rol de su equipo (como en el prototipo)
  const usuario = useMemo(() => (real && real.rol === "COORDINADOR" && real.grupo && modo === "personal"
    ? { ...real, rol: real.grupo === "JURIDICO" ? "ABOGADO" as const : "ANALISTA" as const }
    : real), [real, modo])

  const porCodigo = useMemo(() => new Map(casos.map(c => [c.codigo, c])), [casos])
  // Normas y modelo de todos los casos de la línea (servidor); sin conexión aún, de los que hay
  const modelo = useMemo(() => refs?.modelo ?? entrenarModelo(casos), [refs, casos])
  const normas = useMemo(() => refs?.normas ?? normasPorActividad(casos), [refs, casos])
  const normasEtapa = useMemo(() => refs?.normasEtapa ?? calcularNormasEtapa(casos), [refs, casos])
  const derivados = useMemo(() => {
    const m = new Map<string, Derivados>()
    for (const c of casos) {
      const delServidor = calculos.get(c.codigo)?.derivados
      if (delServidor) { m.set(c.codigo, delServidor); continue }
      m.set(c.codigo, {
      alerta: alertaActualizacion(c, HOY), alertaContacto: alertaContacto(c, HOY), proxima: proximaGestion(c),
      diasSinGestion: diasSinGestion(c, HOY), estacionado: diasEstacionado(c, HOY), tiempos: tiemposActor(c, HOY), ans: resumenANS(c, HOY),
      pronostico: pronosticar(c, modelo, HOY)
      })
    }
    return m
  }, [casos, HOY, modelo, calculos])

  const ausencias = useMemo(() => refs?.ausencias ?? [], [refs])
  const ausenciasVigentes = useMemo(() => ausencias.filter(a => !a.terminadaEl && a.desde <= HOY && HOY <= a.hasta), [ausencias, HOY])
  const cubiertosPor = useCallback((id?: string | null) => ausenciasVigentes.filter(a => a.reemplazoId === id).map(a => a.usuarioId), [ausenciasVigentes])
  const esContingencia = useCallback((c: Caso) => !!usuario && usuario.grupo === "CONTACTO" && usuario.rol === "ANALISTA" && c.analistaId !== usuario.id && esElegible(c.estado, c.actividadId) && ACT[c.actividadId]?.etapa === "CONTACTO CON EL LOCATARIO" && usuarios.some(u => u.id === c.analistaId && u.grupo === "CONTACTO"), [usuario, usuarios])
  const acceso = useCallback((c: Caso): Nivel | null => {
    if (!usuario || usuario.rol === "COORDINADOR") return "gestion"
    if (usuario.rol === "BANCO") return "consulta"
    if (c.analistaId === usuario.id || cubiertosPor(usuario.id).includes(c.analistaId ?? "") || esContingencia(c)) return "gestion"
    if (c.solicitudPortal?.tipo === "JURIDICA" && esJuridico(usuario)) return "gestion"
    if (usuario.rol === "ABOGADO" || c.historial.some(t => t.analistaId === usuario.id) || c.gestiones.some(g => g.usuarioId === usuario.id)) return "consulta"
    return null
  }, [usuario, cubiertosPor, esContingencia])
  const puedeVer = useCallback((c: Caso) => acceso(c) !== null, [acceso])

  const diagBase = useMemo(() => {
    const porContrato = new Map<string, Caso[]>()
    for (const c of casos) for (const k of c.contratos) { const l = porContrato.get(k) ?? []; l.push(c); porContrato.set(k, l) }
    const m = new Map<string, Diagnostico>()
    for (const c of casos) {
      const delServidor = calculos.get(c.codigo)?.diag
      if (delServidor) { m.set(c.codigo, delServidor); continue }
      const rel = [...new Set(c.contratos.flatMap(k => porContrato.get(k) ?? []))].filter(r => r.codigo !== c.codigo)
      m.set(c.codigo, diagnosticar(c, derivados.get(c.codigo)!, normas, rel, HOY, normasEtapa))
    }
    return m
  }, [casos, derivados, normas, HOY, normasEtapa, calculos])
  const diag = useMemo(() => {
    if (!usuario || usuario.rol === "COORDINADOR" || usuario.rol === "BANCO") return diagBase
    const m = new Map<string, Diagnostico>()
    for (const [k, v] of diagBase) m.set(k, diagnosticoPara(v, usuario))
    return m
  }, [diagBase, usuario])
  const cola = useMemo(() => {
    if (!usuario || usuario.rol === "BANCO") return []
    const mios = new Set([usuario.id, ...ausenciasVigentes.filter(a => a.reemplazoId === usuario.id).map(a => a.usuarioId)])
    const jur = esJuridico(usuario)
    return ordenGestion(casos.filter(c => (mios.has(c.analistaId ?? "") && enCola(diag.get(c.codigo)!)) || (jur && c.solicitudPortal?.tipo === "JURIDICA")), diag).flatMap(g => g.casos)
  }, [casos, diag, usuario, ausenciasVigentes])
  const gestionesHoy = useMemo(() => (usuario ? gestionesUnicas(casos).filter(g => g.usuarioId === usuario.id && g.fecha.slice(0, 10) === HOY).length : 0), [casos, usuario, HOY])
  const asignaciones = useMemo(() => (refs ? tablaDe(refs.asignaciones) : { actual: new Map(), historial: [], posiciones: new Map() }), [refs])

  // ── Acciones: el servidor valida y guarda; luego se refresca lo tocado ──

  const gestionar = useCallback((codigos: string[], e: EntradaGestion | ((caso: Caso) => EntradaGestion)) => conEspera(async () => {
    const r: ResultadoGestion = { ok: [], errores: [] }
    // Las gestiones iguales van juntas (gestión masiva: un solo lote); las distintas, una por una
    const grupos = new Map<string, { cuerpo: object, codigos: string[] }>()
    for (const codigo of codigos) {
      const caso = porCodigo.get(codigo)
      if (!caso) { r.errores.push({ codigo, error: "No se encontró el caso." }); continue }
      const cuerpo = paraEnviar(typeof e === "function" ? e(caso) : e, caso)
      const clave = JSON.stringify(cuerpo)
      const g = grupos.get(clave) ?? { cuerpo, codigos: [] }
      g.codigos.push(codigo)
      grupos.set(clave, g)
    }
    for (const { cuerpo, codigos: lista } of grupos.values()) {
      try {
        if (lista.length === 1) {
          await api(`/casos/${encodeURIComponent(lista[0])}/gestiones`, { method: "POST", json: cuerpo })
          r.ok.push(lista[0])
        } else {
          const x = await api<ResultadoGestion>("/gestiones", { method: "POST", json: { codigos: lista, gestion: cuerpo } })
          r.ok.push(...x.ok)
          r.errores.push(...x.errores)
        }
      } catch (err) {
        r.errores.push(...lista.map(codigo => ({ codigo, error: (err as Error).message })))
      }
    }
    await refrescar(r.ok)
    return r
  }), [conEspera, porCodigo, refrescar])

  const actualizarDatos = useCallback((codigo: string, patch: Partial<Caso>, resumen: string) => avisando(async () => {
    const ruta = `/casos/${encodeURIComponent(codigo)}`
    // La revisión de Mercurio y el cambio de PRG tienen su propia ruta (el servidor arma el resumen)
    if (resumen.startsWith("Revisión de Mercurio")) {
      await api(`${ruta}/mercurio`, { method: "POST", json: { mercurio: patch.mercurio, mercurioNoAportado: patch.mercurioNoAportado, mercurioRevisionCompleta: patch.mercurioRevisionCompleta, cesionAplica: patch.cesionAplica } })
    } else if (patch.prgs && Object.keys(patch).length === 1) {
      await api(`${ruta}/prg`, { method: "POST", json: { prg: patch.prgs.at(-1)?.prg } })
    } else {
      await api(ruta, { method: "PATCH", json: patch })
    }
    await refrescar([codigo])
  }), [avisando, refrescar])

  const reasignar = useCallback((codigo: string, nuevoId: string | null, motivo: string) => avisando(async () => {
    await api(`/casos/${encodeURIComponent(codigo)}/reasignacion`, { method: "POST", json: { nuevoId, motivo } })
    await refrescar([codigo])
  }), [avisando, refrescar])

  // El archivo llega en la etapa 3: por ahora se registra el documento (tipo, nombre y tamaño)
  // El archivo sube al servidor (Azure, carpeta del contrato); el servidor pone versión, fecha y estado
  const subirDocumento = useCallback((codigo: string, tipo: string, archivo: File) => avisando(async () => {
    const datos = new FormData()
    datos.append("tipo", tipo)
    datos.append("archivo", archivo)
    await api(`/casos/${encodeURIComponent(codigo)}/documentos`, { method: "POST", body: datos })
    await refrescar([codigo])
  }), [avisando, refrescar])

  const revisarDocumento = useCallback((codigo: string, docId: string, estado: Documento["estado"], observacion?: string, checklist?: Record<string, boolean>) => avisando(async () => {
    await api(`/casos/${encodeURIComponent(codigo)}/documentos/${encodeURIComponent(docId)}/revision`, { method: "POST", json: { estado, observacion, checklist } })
    await refrescar([codigo])
  }), [avisando, refrescar])

  const crearComercial = useCallback(async (nombre: string, correo: string) => {
    const c = await api<Comercial>("/comerciales", { method: "POST", json: { nombre, correo } })
    if (!COM[c.id]) { COMERCIALES.push(c); COM[c.id] = c }
    return c.id
  }, [])

  const crear = useCallback((d: DatosNuevoCaso, docs: Omit<Documento, "id">[] = [], notificar = false) => conEspera(async () => {
    const caso = await api<Caso>("/casos", { method: "POST", json: { datos: d, notificar } })
    for (const doc of docs) {
      await api(`/casos/${encodeURIComponent(caso.codigo)}/documentos`, { method: "POST", json: { tipo: doc.tipo, nombreArchivo: doc.nombreArchivo, tamanoKb: doc.tamanoKb } })
    }
    await refrescar([caso.codigo])
    return caso.codigo
  }), [conEspera, refrescar])

  const crearVarios = useCallback((ds: DatosNuevoCaso[]) => conEspera(async () => {
    const r = await api<{ creados: string[], errores: { fila: number, error: string }[] }>("/casos/lote", { method: "POST", json: { casos: ds } })
    await refrescar(r.creados)
    return r
  }), [conEspera, refrescar])

  // ── Coordinación ──
  const conReferencias = useCallback((f: () => Promise<unknown>) => avisando(async () => { await f(); await recargarReferencias() }), [avisando, recargarReferencias])
  const fijarMeta = useCallback((usuarioId: string, mes: string, valor: number, sugerida: number) =>
    conReferencias(() => api("/metas", { method: "POST", json: { usuarioId, mes, valor, sugerida } })), [conReferencias])
  const agregarAEquipo = useCallback((grupo: Grupo, u: { id?: string }, motivo?: string) => {
    if (!u.id) { avisar("Las personas nuevas se agregan en Administración", "error"); return Promise.resolve(false) }
    return conReferencias(() => api("/equipos", { method: "POST", json: { usuarioId: u.id, grupo, accion: "AGREGAR", motivo } }))
  }, [conReferencias])
  const retirarDeEquipo = useCallback((usuarioId: string, motivo?: string) =>
    conReferencias(() => api("/equipos", { method: "POST", json: { usuarioId, accion: "RETIRAR", motivo } })), [conReferencias])
  const fijarHorario = useCallback((usuarioId: string, h: Horario | null) =>
    conReferencias(() => api(`/usuarios/${encodeURIComponent(usuarioId)}/horario`, { method: "PUT", json: h ?? {} })), [conReferencias])
  const registrarAusencia = useCallback((a: Omit<Ausencia, "id" | "creadaPor">) =>
    conReferencias(() => api("/ausencias", { method: "POST", json: a })), [conReferencias])
  const terminarAusencia = useCallback((id: string) =>
    conReferencias(() => api(`/ausencias/${encodeURIComponent(id)}/terminar`, { method: "POST" })), [conReferencias])
  // El servidor aplica el cambio en sus reglas y lo guarda; aquí se aplica igual en la copia del navegador
  const guardarConfig = useCallback((cambio: CambioConfig, area: AreaConfig, resumen: string) => avisando(async () => {
    await api("/configuracion", { method: "POST", json: { cambio, area, resumen } })
    aplicarCambio(cambio)
    await recargarReferencias()
    // Plazos, ANS o tarifa pueden haber cambiado: se recalculan los indicadores
    setCasos(prev => [...prev])
  }), [avisando, recargarReferencias])
  const fijarCorteFactura = useCallback((mes: string, fecha: string) =>
    conReferencias(() => api("/cortes-factura", { method: "POST", json: { mes, fecha } })), [conReferencias])
  const resolverFechas = useCallback((lotes: { codigo: string, decisiones: DecisionFecha[] }[]) => avisando(async () => {
    // El servidor acepta hasta 500 casos por llamada
    for (let i = 0; i < lotes.length; i += 500) await api("/fechas", { method: "POST", json: { lotes: lotes.slice(i, i + 500) } })
    await refrescar(lotes.map(l => l.codigo))
  }), [avisando, refrescar])

  const cambiosConfig = useMemo(() => (refs?.cambiosConfig ?? []).filter(c => c.resumen).map(c => ({
    area: (c.area ?? "asignaciones") as AreaConfig, resumen: c.resumen ?? "", porId: c.porId ? String(c.porId) : "", fecha: c.createdAt
  })), [refs])
  // Meta del mes y facturado real (cambios 'factura-mes'), como el prototipo
  const metasFactura = useMemo(() => (refs?.cambiosConfig ?? []).reduce<Ctx["metasFactura"]>((r, o) => {
    const c = o.cambio as { c?: string, mes?: string, meta?: number | null, facturado?: number | null }
    if (o.tipo !== "config" || c.c !== "factura-mes" || !c.mes) return r
    const a = { ...r[c.mes] }
    if (c.meta !== undefined) { if (c.meta === null) delete a.meta; else a.meta = c.meta }
    if (c.facturado !== undefined) { if (c.facturado === null) delete a.facturado; else a.facturado = c.facturado }
    return { ...r, [c.mes]: a }
  }, {}), [refs])

  const ctx: Ctx = {
    casos, porCodigo, derivados, modelo, usuarios, usuario, modo, setModo, tieneCoordinacion, hoy: HOY,
    diag, normas, normasEtapa, cola, gestionesHoy, ausencias, ausenciasVigentes, cubiertosPor, puedeVer, acceso, esContingencia,
    asignaciones, listo: !!sesion && !!refs,
    metas: refs?.metas ?? [], fijarMeta, movimientosEquipo: refs?.movimientosEquipo ?? [], agregarAEquipo, retirarDeEquipo, fijarHorario,
    registrarAusencia, terminarAusencia, cambiosConfig, guardarConfig, metasFactura, cortesFactura: refs?.cortesFactura ?? {}, fijarCorteFactura,
    resolverFechas, consultas: SIN_CONSULTAS, error, ocupado, recargar, refrescar, asegurarCompleto, esCompleto, apps,
    crearComercial, crear, crearVarios, gestionar, actualizarDatos, reasignar, subirDocumento, revisarDocumento
  }
  return <C.Provider value={ctx}>{children}</C.Provider>
}

export const useDatos = () => {
  const c = useContext(C)
  if (!c) throw new Error("useDatos fuera de ProveedorDatos")
  return c
}

"use client"
import React from "react"
import Link from "next/link"
import { ACT } from "@/lib/inmuebles/dominio/actividades"
import { aDia, deDia, fmt } from "@/lib/inmuebles/dominio/calendario"
import { TIPO_DOC } from "@/lib/inmuebles/dominio/documentos"
import { PLANTILLAS, type IdPlantilla } from "@/lib/inmuebles/dominio/notificaciones"
import { requiereSeguimiento } from "@/lib/inmuebles/dominio/indicadores"
import type { Caso } from "@/lib/inmuebles/dominio/tipos"
import { api, useDatos } from "./store"
import { avisar, cx, Icon, PanelLateral } from "./ui"

// =====================================
// Campana de notificaciones (decisión del usuario, 2026-11-17). Ya no repite la cola de Mi día: muestra
// «Para hoy» (vencidos, llamadas agendadas, documentos por revisar) y «Novedades» (correos que rebotaron o
// no salieron, documentos que subió el locatario, casos que le llegaron a la persona). Lo visto se guarda
// en el servidor (activos_notificaciones_vistas) para que la siga en cualquier equipo.
// =====================================

// Una novedad vieja ya no es novedad (el servidor usa el mismo plazo para los correos)
const DIAS = 30

type Correo = { id: number, casoCodigo: string, plantilla: string | null, estado: string, error: string | null, fecha: string }
type Respuesta = { vistoHasta: string | null, correos: Correo[] }
type Novedad = { id: string, fecha: string, icono: string, tono: string, titulo: string, sub: string, href: string }
type ParaHoy = { id: string, icono: string, tono: string, titulo: string, sub?: string, href: string }

const TONO: Record<string, string> = {
  rojo: "bg-red-50 text-red-600",
  ambar: "bg-amber-50 text-amber-700",
  cyan: "bg-cyan-50 text-cyan-700",
  violeta: "bg-violet-50 text-violet-700",
  azul: "bg-sky-50 text-sky-700"
}

const contratoDe = (c?: Caso) => (c ? `Contrato ${c.contratos[0] ?? c.codigo}` : "Caso")
const hace = (iso: string, hoy: string) => {
  const d = aDia(hoy) - aDia(iso.slice(0, 10))
  return d <= 0 ? "hoy" : d === 1 ? "ayer" : `hace ${d} días`
}

export function Campana() {
  const { casos, cola, diag, usuario, hoy, porCodigo, tieneCoordinacion } = useDatos()
  const [abierto, setAbierto] = React.useState(false)
  const [soloNuevas, setSoloNuevas] = React.useState(false)
  const [srv, setSrv] = React.useState<Respuesta>({ vistoHasta: null, correos: [] })

  const cargar = React.useCallback(() => {
    void api<Respuesta>("/novedades").then(setSrv).catch(() => undefined)
  }, [])
  // Al entrar y cada 2 minutos (los rebotes llegan por el webhook de SendGrid en cualquier momento)
  React.useEffect(() => {
    cargar()
    const t = setInterval(cargar, 120000)
    return () => clearInterval(t)
  }, [cargar])

  const yo = usuario?.id ?? ""
  const desde = deDia(aDia(hoy) - DIAS)
  const mios = React.useMemo(() => casos.filter(c => c.analistaId === yo), [casos, yo])

  const paraHoy = React.useMemo(() => {
    const out: ParaHoy[] = []
    const vencidos = cola.filter(c => diag.get(c.codigo)?.nivel === "vencido")
    const contratos = new Set(vencidos.map(c => c.contratos[0] ?? c.codigo)).size
    if (contratos) out.push({ id: "vencidos", icono: "alert", tono: "rojo", titulo: `${contratos} ${contratos === 1 ? "contrato vencido" : "contratos vencidos"}`, sub: [...new Set(vencidos.map(c => c.contratos[0] ?? c.codigo))].slice(0, 3).join(", ") + (contratos > 3 ? "…" : ""), href: "/inmuebles" })
    for (const c of mios) {
      const ll = c.llamadaAgendada
      if (!ll || ll.fecha > hoy || !requiereSeguimiento(c)) continue
      out.push({ id: `ll-${c.codigo}`, icono: "phone", tono: ll.fecha < hoy ? "ambar" : "cyan", titulo: ll.fecha < hoy ? `Llamada pendiente del ${fmt(ll.fecha)}` : `Llamada agendada · ${ll.franja.toLowerCase()}`, sub: `${contratoDe(c)} · ${c.locatario}`, href: `/inmuebles/caso?id=${c.codigo}` })
    }
    // Documentos por revisar: la abogada y el equipo jurídico
    if (usuario?.rol === "ABOGADO" || usuario?.grupo === "JURIDICO") {
      const n = casos.reduce((s, c) => s + c.documentos.filter(d => d.estado === "POR REVISAR").length, 0)
      if (n) out.push({ id: "docs", icono: "file", tono: "violeta", titulo: `${n} ${n === 1 ? "documento por revisar" : "documentos por revisar"}`, href: "/inmuebles/documentos" })
    }
    return out
  }, [cola, diag, mios, casos, hoy, usuario])

  const novedades = React.useMemo(() => {
    const out: Novedad[] = []
    for (const e of srv.correos) {
      const c = porCodigo.get(e.casoCodigo)
      const plantilla = e.plantilla ? PLANTILLAS[e.plantilla as IdPlantilla]?.nombre ?? `Plantilla ${e.plantilla}` : "Correo"
      out.push({ id: `correo-${e.id}`, fecha: e.fecha, icono: "mail", tono: "rojo", titulo: e.estado === "REBOTADO" ? `Rebotó: ${plantilla}` : `No salió: ${plantilla}`, sub: `${contratoDe(c)}${e.error ? ` · ${e.error}` : ""}`, href: `/inmuebles/caso?id=${e.casoCodigo}&tab=historial` })
    }
    // Documentos del portal (la coordinación los ve todos; cada persona, los de sus casos)
    for (const c of tieneCoordinacion ? casos : mios) {
      for (const d of c.documentos) {
        if (d.origen !== "PORTAL" || d.fechaCarga.slice(0, 10) < desde) continue
        out.push({ id: `doc-${c.codigo}-${d.id}`, fecha: d.fechaCarga, icono: "upload", tono: "violeta", titulo: `El locatario subió ${TIPO_DOC[d.tipo]?.nombre.split(" (")[0].toLowerCase() ?? "un documento"}`, sub: `${contratoDe(c)} · ${d.estado === "POR REVISAR" ? "por revisar" : d.estado.toLowerCase()}`, href: `/inmuebles/caso?id=${c.codigo}&tab=docs` })
      }
    }
    // Casos que le llegaron: un tramo suyo que empieza en el periodo y venía de otra persona (o es nuevo)
    for (const c of mios) {
      c.historial.forEach((t, i) => {
        if (t.analistaId !== yo || t.entrada < desde || t.salida) return
        const antes = c.historial[i - 1]
        if (antes && antes.analistaId === yo) return
        out.push({ id: `llego-${c.codigo}-${i}`, fecha: t.entrada, icono: "users", tono: "azul", titulo: antes ? `Te llegó el ${contratoDe(c).toLowerCase()}` : `Caso nuevo: ${contratoDe(c).toLowerCase()}`, sub: `${ACT[t.actividadId]?.nombre ?? ""}${antes?.analistaId ? " · venía de otra persona" : ""}`, href: `/inmuebles/caso?id=${c.codigo}` })
      })
    }
    return out.sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 40)
  }, [srv.correos, porCodigo, casos, mios, desde, tieneCoordinacion, yo])

  const nueva = (n: Novedad) => !srv.vistoHasta || n.fecha > srv.vistoHasta
  const sinVer = novedades.filter(nueva).length
  const lista = soloNuevas ? novedades.filter(nueva) : novedades

  const marcarVistas = async () => {
    try {
      const r = await api<{ vistoHasta: string }>("/novedades/vistas", { method: "POST" })
      setSrv(s => ({ ...s, vistoHasta: r.vistoHasta }))
    } catch (e) { avisar((e as Error).message, "error") }
  }

  const fila = (x: { id: string, icono: string, tono: string, titulo: string, sub?: string, href: string }, extra?: React.ReactNode, punto?: boolean) => (
    <li key={x.id}>
      <Link href={x.href} onClick={() => setAbierto(false)} className="grid grid-cols-[34px_minmax(0,1fr)_auto] items-start gap-3 rounded-lg px-2 py-2.5 hover:bg-slate-50">
        <span className={cx("grid h-[34px] w-[34px] place-items-center rounded-lg", TONO[x.tono])}><Icon n={x.icono} className="h-4 w-4" /></span>
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">{x.titulo}{punto && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-500" aria-label="No vista" />}</span>
          {x.sub && <span className="mt-0.5 block truncate text-[11px] text-slate-500">{x.sub}</span>}
        </span>
        {extra && <span className="whitespace-nowrap pt-0.5 text-[11px] text-slate-400">{extra}</span>}
      </Link>
    </li>
  )

  return (
    <>
      <button type="button" onClick={() => { setAbierto(true); cargar() }} className="relative grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100" aria-label={sinVer ? `${sinVer} notificaciones sin ver` : "Notificaciones"}>
        <Icon n="bell" className="h-5 w-5" />
        {sinVer > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">{sinVer > 99 ? "99+" : sinVer}</span>}
      </button>
      <PanelLateral abierto={abierto} onCerrar={() => setAbierto(false)} titulo="Notificaciones" ancho="sm:max-w-[420px]"
        pie={<div className="flex w-full items-center justify-between gap-2"><button type="button" disabled={!sinVer} onClick={marcarVistas} className="text-xs font-semibold text-cyan-700 hover:underline disabled:text-slate-300 disabled:no-underline">Marcar todo como visto</button><Link href="/inmuebles" onClick={() => setAbierto(false)} className="text-xs font-semibold text-cyan-700 hover:underline">Ir a Mi día →</Link></div>}>
        <div className="mb-3 inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold">
          {([[false, "Todas"], [true, `Sin ver${sinVer ? ` (${sinVer})` : ""}`]] as const).map(([v, t]) => (
            <button key={t} type="button" onClick={() => setSoloNuevas(v)} className={cx("rounded-md px-3 py-1", soloNuevas === v ? "bg-white text-slate-800 shadow-sm" : "text-slate-500")}>{t}</button>
          ))}
        </div>
        {paraHoy.length > 0 && !soloNuevas && (
          <section className="mb-3">
            <h4 className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">Para hoy</h4>
            <ul>{paraHoy.map(x => fila(x, "hoy"))}</ul>
          </section>
        )}
        <section>
          <h4 className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">Novedades</h4>
          {lista.length ? <ul>{lista.map(x => fila(x, hace(x.fecha, hoy), nueva(x)))}</ul>
            : <p className="px-2 py-6 text-center text-xs text-slate-400">{soloNuevas ? "No hay novedades sin ver" : `Sin novedades en los últimos ${DIAS} días`}</p>}
        </section>
      </PanelLateral>
    </>
  )
}

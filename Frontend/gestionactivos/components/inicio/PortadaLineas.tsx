"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import clsx from "clsx"
import { ArrowUpRight, Building2, Car, Search, Sparkles, X } from "lucide-react"
import { NOMBRES_FLUJO_LINEA, NOMBRES_PERFIL_LINEA } from "@/src/auth/permisos"
import { ASPECTO_FLUJO } from "@/components/ui/iconosLinea"
import IconoLinea from "@/components/ui/IconoLinea"
import type { FlujoLinea, PerfilLinea, Sesion } from "@/src/schemas"

// Portada de líneas (decisión del usuario, 2026-11-23): las 21 líneas separadas en Inmuebles y Vehículos.
// Las activas van grandes arriba de cada grupo; las que vienen, en fichas compactas para que no tapen
// lo que sí se trabaja. «Inmuebles y vehículos» (AMBOS) cuenta en los dos filtros

type Linea = Sesion["lineas"][number]
type Filtro = "TODAS" | "INMUEBLES" | "VEHICULOS"

const ICONO_FLUJO: Record<FlujoLinea, typeof Building2> = { INMUEBLES: Building2, VEHICULOS: Car, AMBOS: Sparkles }

// Sin tildes ni mayúsculas, para que «vehiculos» encuentre «Vehículos»
const normal = (texto: string) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()

export default function PortadaLineas({ lineas }: { lineas: Linea[] }) {
  const [filtro, setFiltro] = useState<Filtro>("TODAS")
  const [busqueda, setBusqueda] = useState("")

  const cuenta = (f: Filtro) => lineas.filter(l => f === "TODAS" || l.flujo === f || l.flujo === "AMBOS").length
  const opciones: { id: Filtro, nombre: string, icono?: typeof Building2 }[] = [
    { id: "TODAS", nombre: "Todas" },
    { id: "INMUEBLES", nombre: "Inmuebles", icono: Building2 },
    { id: "VEHICULOS", nombre: "Vehículos", icono: Car }
  ]

  const grupos = useMemo(() => {
    const texto = normal(busqueda.trim())
    const visibles = lineas.filter(l => !texto || normal(l.nombre).includes(texto))
    const flujos: FlujoLinea[] = filtro === "TODAS" ? ["INMUEBLES", "VEHICULOS", "AMBOS"] : [filtro, "AMBOS"]
    return flujos
      .map(flujo => {
        const delFlujo = visibles.filter(l => l.flujo === flujo)
        return { flujo, activas: delFlujo.filter(l => l.estado === "ACTIVA"), proximas: delFlujo.filter(l => l.estado !== "ACTIVA") }
      })
      .filter(g => g.activas.length + g.proximas.length > 0)
  }, [lineas, filtro, busqueda])

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-sm font-semibold text-slate-700">Líneas de negocio</h2>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div role="tablist" aria-label="Flujo" className="inline-flex rounded-xl bg-slate-100 p-1">
            {opciones.map(o => {
              const Icono = o.icono
              const activa = filtro === o.id
              return (
                <button
                  key={o.id}
                  type="button"
                  role="tab"
                  aria-selected={activa}
                  onClick={() => setFiltro(o.id)}
                  className={clsx(
                    "flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:flex-none",
                    activa ? "bg-white text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-700"
                  )}
                >
                  {Icono && <Icono size={14} className={activa ? (o.id === "VEHICULOS" ? "text-indigo-500" : "text-cyan-600") : ""} />}
                  {o.nombre}
                  <span className={clsx("rounded-full px-1.5 text-[10px] tabular-nums", activa ? "bg-slate-100 text-slate-600" : "text-slate-400")}>{cuenta(o.id)}</span>
                </button>
              )
            })}
          </div>

          <div className="relative">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={busqueda}
              onChange={e => setBusqueda(e.target.value)}
              placeholder="Buscar línea"
              aria-label="Buscar línea"
              className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-8 text-xs text-slate-700 outline-none transition focus:border-cyan-300 focus:ring-2 focus:ring-cyan-100 sm:w-52 [&::-webkit-search-cancel-button]:hidden"
            />
            {busqueda && (
              <button type="button" onClick={() => setBusqueda("")} aria-label="Borrar búsqueda" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600">
                <X size={13} />
              </button>
            )}
          </div>
        </div>
      </div>

      {grupos.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-12 text-center text-xs text-slate-400">Sin líneas que coincidan</div>
      )}

      {grupos.map(({ flujo, activas, proximas }) => {
        const aspecto = ASPECTO_FLUJO[flujo]
        const IconoGrupo = ICONO_FLUJO[flujo]
        return (
          <div key={flujo} className="aparecer space-y-3">
            <div className="flex items-center gap-2.5">
              <span className={clsx("flex h-7 w-7 items-center justify-center rounded-lg", aspecto.suave)}>
                <IconoGrupo size={15} />
              </span>
              <h3 className="text-sm font-semibold text-slate-700">{NOMBRES_FLUJO_LINEA[flujo]}</h3>
              <span className="text-xs text-slate-400 tabular-nums">
                {activas.length + proximas.length}{activas.length > 0 && ` · ${activas.length} ${activas.length === 1 ? "activa" : "activas"}`}
              </span>
              <span className="ml-2 h-px flex-1 bg-gradient-to-r from-slate-200 to-transparent" aria-hidden="true" />
            </div>

            {activas.length > 0 && (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {activas.map((linea, i) => <TarjetaActiva key={linea.id} linea={linea} flujo={flujo} retraso={80 + i * 60} />)}
              </div>
            )}

            {proximas.length > 0 && (
              <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                {proximas.map((linea, i) => (
                  <div
                    key={linea.id}
                    aria-disabled="true"
                    style={{ animationDelay: `${120 + i * 30}ms` }}
                    className="aparecer flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white/70 px-3 py-2.5 sm:gap-3 sm:px-3.5 sm:py-3"
                  >
                    <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400 min-[400px]:flex">
                      <IconoLinea icono={linea.icono} size={17} />
                    </span>
                    <div className="min-w-0">
                      <p className="line-clamp-2 text-[11px] font-semibold leading-snug text-slate-600 sm:text-xs" title={linea.nombre}>{linea.nombre}</p>
                      <p className="mt-0.5 flex items-center gap-1 text-[10px] font-medium text-slate-400">
                        <span className={clsx("h-1.5 w-1.5 rounded-full opacity-60", aspecto.punto)} />
                        Próximamente
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </section>
  )
}

function TarjetaActiva({ linea, flujo, retraso }: { linea: Linea, flujo: FlujoLinea, retraso: number }) {
  const { fondo, sombra, borde, halo } = ASPECTO_FLUJO[flujo]
  return (
    <Link
      href={`/lineas/${linea.codigo.toLowerCase()}`}
      style={{ animationDelay: `${retraso}ms` }}
      className={clsx("aparecer group relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300", borde)}
    >
      <span className={clsx("pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full opacity-0 blur-2xl transition duration-500 group-hover:opacity-30", halo)} aria-hidden="true" />

      <div className="relative flex items-start justify-between">
        <span className={clsx("flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-lg transition duration-300 group-hover:-rotate-6 group-hover:scale-110", fondo, sombra)}>
          <IconoLinea icono={linea.icono} size={22} />
        </span>
        <span className="flex items-center gap-1.5">
          <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
            <span className="latido h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Activa
          </span>
          <ArrowUpRight size={18} className="text-slate-300 transition duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-slate-600" />
        </span>
      </div>

      <h4 className="relative mt-4 text-base font-semibold text-slate-800">{linea.nombre}</h4>

      {linea.perfiles.length > 0 && (
        <div className="relative mt-3 flex flex-wrap gap-1.5">
          {linea.perfiles.map(perfil => (
            <span key={perfil} className="rounded-full border border-cyan-100 bg-cyan-50 px-2 py-0.5 text-[10px] font-semibold text-cyan-700">
              {NOMBRES_PERFIL_LINEA[perfil as PerfilLinea] ?? perfil}
            </span>
          ))}
        </div>
      )}
    </Link>
  )
}

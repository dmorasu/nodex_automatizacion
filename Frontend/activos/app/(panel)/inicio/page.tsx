import Link from "next/link"
import { ArrowUpRight, Clock3 } from "lucide-react"
import { requiereAcceso } from "@/src/auth/dal"
import { NOMBRES_PERFIL_GENERAL, NOMBRES_PERFIL_LINEA } from "@/src/auth/permisos"
import { aspectoDeLinea } from "@/components/ui/iconosLinea"
import IconoLinea from "@/components/ui/IconoLinea"
import type { PerfilLinea } from "@/src/schemas"

// Componente de servidor: aquí sí se puede usar toLocale (no hay hidratación)
const saludo = () => {
  const hora = Number(new Date().toLocaleString("en-US", { timeZone: "America/Bogota", hour: "numeric", hour12: false }))
  return hora < 12 ? "Buenos días" : hora < 19 ? "Buenas tardes" : "Buenas noches"
}

export default async function InicioPage() {
  const sesion = await requiereAcceso()
  const hoy = new Date().toLocaleDateString("es-CO", { timeZone: "America/Bogota", weekday: "long", day: "numeric", month: "long" })
  const primerNombre = sesion.nombreUsuario.split(" ")[0]

  return (
    <div className="space-y-8">

      {/* SALUDO */}
      <section className="aparecer relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#fb923c] via-[#f43f5e] to-[#be123c] px-6 py-7 text-white shadow-lg">
        <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-orange-200/20 blur-3xl" aria-hidden="true" />

        <div className="relative">
          <p className="text-xs font-medium capitalize text-rose-50/80">{hoy}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{saludo()}, {primerNombre}</h1>

          {sesion.roles.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {sesion.roles.map(rol => (
                <span key={rol} className="rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium backdrop-blur">
                  {NOMBRES_PERFIL_GENERAL[rol] ?? rol}
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* LÍNEAS DE NEGOCIO */}
      <section>
        <h2 className="mb-4 text-sm font-semibold text-slate-700">Líneas de negocio</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sesion.lineas.map((linea, i) => {
            const { fondo, sombra, borde, halo } = aspectoDeLinea(linea.orden)
            const activa = linea.estado === "ACTIVA"
            const retraso = { animationDelay: `${80 + i * 60}ms` }

            const contenido = (
              <>
                {activa && <span className={`pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full opacity-0 blur-2xl transition duration-500 group-hover:opacity-30 ${halo}`} aria-hidden="true" />}

                <div className="relative flex items-start justify-between">
                  <span className={`flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-lg transition duration-300 ${activa ? `group-hover:-rotate-6 group-hover:scale-110 ${fondo} ${sombra}` : "from-slate-300 to-slate-400 shadow-slate-300/30"}`}>
                    <IconoLinea icono={linea.icono} size={22} />
                  </span>
                  {activa
                    ? <ArrowUpRight size={18} className="text-slate-300 transition duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-slate-600" />
                    : <span className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500"><Clock3 size={11} />Próximamente</span>}
                </div>

                <h3 className={`relative mt-4 text-base font-semibold ${activa ? "text-slate-800" : "text-slate-400"}`}>{linea.nombre}</h3>

                {linea.perfiles.length > 0 && (
                  <div className="relative mt-3 flex flex-wrap gap-1.5">
                    {linea.perfiles.map(perfil => (
                      <span key={perfil} className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${activa ? "border-rose-100 bg-rose-50 text-rose-700" : "border-slate-200 bg-slate-50 text-slate-400"}`}>
                        {NOMBRES_PERFIL_LINEA[perfil as PerfilLinea] ?? perfil}
                      </span>
                    ))}
                  </div>
                )}
              </>
            )

            return activa ? (
              <Link
                key={linea.id}
                href={`/lineas/${linea.codigo.toLowerCase()}`}
                style={retraso}
                className={`aparecer group relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300 ${borde}`}
              >
                {contenido}
              </Link>
            ) : (
              <div key={linea.id} style={retraso} aria-disabled="true" className="aparecer relative overflow-hidden rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-5">
                {contenido}
              </div>
            )
          })}
        </div>
      </section>

    </div>
  )
}

import { requiereAcceso } from "@/src/auth/dal"
import { NOMBRES_PERFIL_GENERAL } from "@/src/auth/permisos"
import PortadaLineas from "@/components/inicio/PortadaLineas"

// Componente de servidor: aquí sí se puede usar toLocale (no hay hidratación)
const saludo = () => {
  const hora = Number(new Date().toLocaleString("en-US", { timeZone: "America/Bogota", hour: "numeric", hour12: false }))
  return hora < 12 ? "Buenos días" : hora < 19 ? "Buenas tardes" : "Buenas noches"
}

export default async function InicioPage() {
  const sesion = await requiereAcceso()
  const hoy = new Date().toLocaleDateString("es-CO", { timeZone: "America/Bogota", weekday: "long", day: "numeric", month: "long" })
  const primerNombre = sesion.nombreUsuario.split(" ")[0]
  const { lineas } = sesion
  const cifras = [
    { nombre: "Activas", valor: lineas.filter(l => l.estado === "ACTIVA").length },
    { nombre: "Inmuebles", valor: lineas.filter(l => l.flujo !== "VEHICULOS").length },
    { nombre: "Vehículos", valor: lineas.filter(l => l.flujo !== "INMUEBLES").length }
  ]

  return (
    <div className="space-y-8">

      {/* SALUDO */}
      <section className="aparecer relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#5eead4] via-[#06b6d4] to-[#0e7490] px-6 py-7 text-white shadow-lg">
        <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-teal-200/20 blur-3xl" aria-hidden="true" />

        <div className="relative flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium capitalize text-cyan-50/80">{hoy}</p>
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

        {/* Cifras de las líneas que ve la persona */}
        <dl className="grid grid-cols-3 gap-2 sm:gap-3">
          {cifras.map(c => (
            <div key={c.nombre} className="rounded-xl border border-white/20 bg-white/10 px-3 py-2.5 backdrop-blur sm:min-w-[104px] sm:px-4">
              <dt className="text-[10px] font-medium uppercase tracking-wide text-cyan-50/80">{c.nombre}</dt>
              <dd className="mt-0.5 text-2xl font-semibold tabular-nums">{c.valor}</dd>
            </div>
          ))}
        </dl>
        </div>
      </section>

      {/* LÍNEAS DE NEGOCIO: separadas en Inmuebles y Vehículos (componente de cliente por el filtro) */}
      <PortadaLineas lineas={sesion.lineas} />

    </div>
  )
}

import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { ArrowLeft, Construction } from "lucide-react"
import { requiereAcceso } from "@/src/auth/dal"
import { aspectoDeLinea } from "@/components/ui/iconosLinea"
import IconoLinea from "@/components/ui/IconoLinea"

// Entrada de cada línea. Su proceso (casos, colas, tableros) llega en las siguientes etapas;
// por ahora solo se abren las líneas activas que el usuario tiene
export default async function LineaPage({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params
  const sesion = await requiereAcceso()
  const linea = sesion.lineas.find(l => l.codigo.toLowerCase() === codigo.toLowerCase() && l.estado === "ACTIVA")
  if (!linea) notFound()
  // Las líneas con su proceso ya construido tienen sus propias pantallas
  if (linea.codigo === "FINALIZACIONES_LEASING_INMUEBLES") redirect("/inmuebles")

  const { fondo, sombra } = aspectoDeLinea(linea.orden)

  return (
    <div className="space-y-6">
      <Link href="/inicio" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-cyan-600">
        <ArrowLeft size={14} />
        Líneas de negocio
      </Link>

      <div className="flex items-center gap-4">
        <span className={`flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-lg ${fondo} ${sombra}`}>
          <IconoLinea icono={linea.icono} size={22} />
        </span>
        <h1 className="text-xl font-semibold text-slate-800">{linea.nombre}</h1>
      </div>

      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white py-16">
        <Construction size={32} className="text-slate-300" />
        <p className="text-sm text-slate-500">En construcción</p>
      </div>
    </div>
  )
}

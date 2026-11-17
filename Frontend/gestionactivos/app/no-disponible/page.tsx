import Link from "next/link"
import { CloudOff, RotateCw } from "lucide-react"

// El backend respondió que Gestión de Activos no está listo (arrancando, apagado o con falla)
export default function NoDisponiblePage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
      <CloudOff size={40} className="text-cyan-400" />
      <h1 className="text-lg font-semibold text-slate-700">Nodex Gestión de Activos no está disponible en este momento</h1>
      <Link
        href="/inicio"
        className="mt-2 inline-flex items-center gap-2 px-4 py-2 rounded-md bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-700"
      >
        <RotateCw size={14} />
        Reintentar
      </Link>
    </div>
  )
}

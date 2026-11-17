import { ShieldX } from "lucide-react"
import { cerrarSesion } from "@/actions/cerrarSesion"

export default function SinAccesoPage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
      <ShieldX size={40} className="text-cyan-400" />
      <h1 className="text-lg font-semibold text-slate-700">No tienes perfiles en Gestión de Activos</h1>
      <form action={cerrarSesion}>
        <button
          type="submit"
          className="mt-2 px-4 py-2 rounded-md bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-700"
        >
          Cerrar sesión
        </button>
      </form>
    </div>
  )
}

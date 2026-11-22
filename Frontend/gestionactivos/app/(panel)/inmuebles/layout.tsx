import { notFound } from "next/navigation"
import { requiereAcceso } from "@/src/auth/dal"
import { administraModulo } from "@/src/auth/permisos"
import { ProveedorDatos } from "@/components/inmuebles/store"
import { ShellInmuebles } from "@/components/inmuebles/shell"

const CODIGO_INMUEBLES = "FINALIZACIONES_LEASING_INMUEBLES"

// Finalizaciones Leasing Inmuebles: con perfil en la línea (activa) o con un perfil general. El
// servidor vuelve a revisar el permiso en cada llamada
export default async function InmueblesLayout({ children }: { children: React.ReactNode }) {
  const sesion = await requiereAcceso()
  const linea = sesion.lineas.find(l => l.codigo === CODIGO_INMUEBLES && l.estado === "ACTIVA")
  if (!linea && !administraModulo(sesion)) notFound()

  const yo = { id: String(sesion.id), nombre: sesion.nombreUsuario, correo: sesion.correoUsuario }
  // Para abrir en su app lo creado desde el caso (trámites en Trámites; gastos y anticipos en Gastos)
  const apps = { tramites: process.env.URL_NODEX_TRAMITES ?? null, gastos: process.env.URL_NODEX_GASTOS ?? null }
  return (
    <ProveedorDatos yo={yo} apps={apps}>
      <ShellInmuebles>{children}</ShellInmuebles>
    </ProveedorDatos>
  )
}

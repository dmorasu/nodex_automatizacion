import Link from "next/link"
import LogoActivos from "@/components/ui/LogoActivos"
import Navegacion, { type Enlace } from "@/components/layout/Navegacion"
import MenuUsuario from "@/components/layout/MenuUsuario"
import MenuMovil from "@/components/layout/MenuMovil"
import AccesosApps, { type AccesoApp } from "@/components/layout/AccesosApps"
import { requiereAcceso } from "@/src/auth/dal"
import { administraModulo } from "@/src/auth/permisos"

export default async function PanelLayout({
  children
}: Readonly<{
  children: React.ReactNode
}>) {
  const sesion = await requiereAcceso()

  const enlaces: Enlace[] = [
    { href: "/inicio", nombre: "Inicio" },
    ...(administraModulo(sesion) ? [{ href: "/administracion", nombre: "Administración" }] : [])
  ]

  // Solo las apps en las que el usuario tiene perfil (lo dice el backend en /activos/me)
  const accesos: AccesoApp[] = [
    ...(sesion.accesos.tramites && process.env.URL_NODEX_TRAMITES ? [{ nombre: "Nodex Trámites", url: process.env.URL_NODEX_TRAMITES, app: "tramites" as const }] : []),
    ...(sesion.accesos.gastos && process.env.URL_NODEX_GASTOS ? [{ nombre: "Nodex Gastos", url: process.env.URL_NODEX_GASTOS, app: "gastos" as const }] : [])
  ]

  return (
    <div className="min-h-screen flex flex-col">

      <header className="bg-white border-b border-slate-200 shadow-sm">
        <div className="max-w-7xl mx-auto h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6">

          <Link href="/inicio" className="flex items-center shrink-0 hover:opacity-80 transition-opacity">
            <LogoActivos />
          </Link>

          <div className="flex items-center gap-2">
            <div className="hidden md:block">
              <AccesosApps accesos={accesos} />
            </div>
            <MenuUsuario sesion={sesion} />
            <MenuMovil enlaces={enlaces} accesos={accesos} />
          </div>
        </div>

        {/* En el celular el menú va en el botón ☰ (MenuMovil) */}
        <div className="hidden md:block max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-2">
          <Navegacion enlaces={enlaces} />
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-10">
        {children}
      </main>

      <footer className="border-t border-slate-200 bg-white py-5">
        <p className="text-center text-xs text-slate-400">
          Nodex Gestión de Activos · {new Date().getFullYear()}
        </p>
      </footer>

    </div>
  )
}

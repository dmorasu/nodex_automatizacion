"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import clsx from "clsx"
import { Home, Settings2, type LucideIcon } from "lucide-react"

export type Enlace = { href: string, nombre: string }

// Los íconos van aquí porque un componente no se puede pasar del servidor al cliente como prop
export const ICONOS: Record<string, LucideIcon> = {
  "/inicio": Home,
  "/administracion": Settings2
}

export const estaEn = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`)

export default function Navegacion({ enlaces }: { enlaces: Enlace[] }) {
  const pathname = usePathname()

  return (
    <nav className="flex flex-wrap gap-1">
      {enlaces.map(({ href, nombre }) => {
        const Icono = ICONOS[href] ?? Home
        const activo = estaEn(pathname, href) || (href === "/inicio" && pathname.startsWith("/lineas/"))
        return (
          <Link
            key={href}
            href={href}
            aria-current={activo ? "page" : undefined}
            className={clsx(
              "flex items-center gap-1.5 px-2.5 py-2 rounded-md text-xs font-medium whitespace-nowrap transition",
              activo ? "bg-cyan-50 text-cyan-700" : "text-slate-500 hover:bg-slate-50 hover:text-slate-700"
            )}
          >
            <Icono size={15} />
            {nombre}
          </Link>
        )
      })}
    </nav>
  )
}

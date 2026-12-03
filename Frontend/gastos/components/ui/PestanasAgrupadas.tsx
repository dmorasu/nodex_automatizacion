"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import clsx from "clsx"
import Pestanas, { pestanaActiva } from "./Pestanas"

type Pestana = { href: string, nombre: string }

// Pestañas en dos niveles para las secciones con muchas (Tesorería): arriba los grupos y abajo las
// pestañas del grupo de la página abierta. Cada grupo lleva a su primera pestaña. Los grupos vacíos
// (por los roles) no se muestran y, si queda uno solo, se ven las pestañas de siempre
export default function PestanasAgrupadas({ grupos }: { grupos: { nombre: string, pestanas: Pestana[] }[] }) {
  const pathname = usePathname()
  const visibles = grupos.filter(g => g.pestanas.length > 0)
  // La raíz de toda la sección (la primera pestaña) solo se marca en su ruta exacta
  const raiz = visibles[0]?.pestanas[0]?.href

  if (visibles.length <= 1) return <Pestanas pestanas={visibles[0]?.pestanas ?? []} raiz={raiz} />

  const activo = visibles.find(g => g.pestanas.some(p => pestanaActiva(pathname, p.href, raiz))) ?? visibles[0]

  return (
    <div>
      <nav className="flex gap-1 rounded-lg bg-slate-100 p-1">
        {visibles.map(grupo => {
          const esActivo = grupo === activo
          return (
            <Link
              key={grupo.nombre}
              href={grupo.pestanas[0].href}
              aria-current={esActivo ? "true" : undefined}
              className={clsx(
                "flex-1 rounded-md px-3 py-2 text-center text-xs font-semibold transition",
                esActivo ? "bg-white text-emerald-700 shadow-sm" : "text-slate-500 hover:bg-white/60 hover:text-slate-700"
              )}
            >
              {grupo.nombre}
            </Link>
          )
        })}
      </nav>
      <Pestanas pestanas={activo.pestanas} raiz={raiz} />
    </div>
  )
}

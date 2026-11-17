"use client"
import React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import type { Grupo, Rol } from "@/lib/inmuebles/dominio/tipos"
import { prgActual } from "@/lib/inmuebles/dominio/motor"
import { useDatos } from "./store"
import { Avisos, Boton, cx, Icon } from "./ui"

// =====================================
// MARCO DE LAS PANTALLAS DE INMUEBLES
// Reemplaza el ShellOperacion del prototipo: el encabezado y el menú general son los de Nodex
// (app/(panel)/layout.tsx); aquí va la subnavegación de la línea con íconos, los pendientes y los
// estados de carga y error.
// =====================================

type Item = { href: string, t: string, icono: string, roles: Rol[], grupos?: Grupo[] }
const NAV: Item[] = [
  { href: "/inmuebles", t: "Mi día", icono: "home", roles: ["COORDINADOR", "ANALISTA", "ABOGADO"] },
  // El banco entra a su tablero de la operación (misma ruta que «Mi día», otra pantalla)
  { href: "/inmuebles", t: "Tablero", icono: "chart", roles: ["BANCO"] },
  { href: "/inmuebles/casos", t: "Casos", icono: "search", roles: ["COORDINADOR", "ANALISTA", "ABOGADO", "BANCO"] },
  // La bandeja general de documentos solo la usa quien revisa (jurídico); los demás los cargan en cada caso
  { href: "/inmuebles/documentos", t: "Documentos por revisar", icono: "file", roles: ["COORDINADOR", "ANALISTA", "ABOGADO"], grupos: ["JURIDICO"] },
  { href: "/inmuebles/masiva", t: "Gestión masiva", icono: "users", roles: ["COORDINADOR", "ANALISTA", "ABOGADO"] },
  { href: "/inmuebles/nuevo", t: "Nuevo caso", icono: "plus", roles: ["COORDINADOR", "ANALISTA"], grupos: ["CONTACTO"] },
  { href: "/inmuebles/indicadores", t: "Mis indicadores", icono: "chart", roles: ["COORDINADOR", "ANALISTA", "ABOGADO"] }
]
// Quien coordina tiene dos modos que no se mezclan (como el prototipo): su trabajo y la supervisión
const NAV_SUPERVISION = [
  { href: "/inmuebles/control", t: "Control general", icono: "shield" },
  { href: "/inmuebles/casos", t: "Casos del equipo", icono: "layers" },
  { href: "/inmuebles/nuevo", t: "Nuevo caso", icono: "plus" },
  { href: "/inmuebles/configuracion", t: "Configuración", icono: "settings" }
]
// En supervisión no hay «Mi día», gestión masiva, revisión de documentos ni indicadores personales:
// el inicio es el Control general
const SOLO_PERSONAL = ["/inmuebles", "/inmuebles/masiva", "/inmuebles/documentos", "/inmuebles/indicadores"]

export const Cargando = () => (
  <div className="grid min-h-[40vh] place-items-center text-xs text-slate-400">
    <div className="flex items-center gap-2"><span className="h-4 w-4 animate-spin rounded-full border-2 border-cyan-600 border-t-transparent" />Cargando…</div>
  </div>
)

export const Encabezado = ({ titulo, sub, acciones, migas }: { titulo: React.ReactNode, sub?: React.ReactNode, acciones?: React.ReactNode, migas?: { t: string, href?: string }[] }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
    <div>
      {migas && (
        <div className="mb-1 flex items-center gap-1 text-xs text-slate-400">
          {migas.map((m, i) => (
            <React.Fragment key={i}>{i > 0 && <Icon n="right" className="h-3 w-3" />}{m.href ? <Link href={m.href} className="hover:text-cyan-700">{m.t}</Link> : <span>{m.t}</span>}</React.Fragment>
          ))}
        </div>
      )}
      {titulo && <h1 className="text-xl font-semibold text-slate-800">{titulo}</h1>}
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
    </div>
    {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
  </div>
)

const Pendientes = () => {
  const { cola, diag } = useDatos()
  const [abierto, setAbierto] = React.useState(false)
  return (
    <div className="relative">
      <button onClick={() => setAbierto(a => !a)} className="relative grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100" aria-label={cola.length ? `${cola.length} pendientes` : "Pendientes"}>
        <Icon n="bell" className="h-5 w-5" />
        {cola.length > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">{cola.length > 99 ? "99+" : cola.length}</span>}
      </button>
      {abierto && (
        <div className="absolute right-0 z-40 mt-1 w-[340px] max-w-[90vw] rounded-xl border border-slate-200 bg-white shadow-lg" onMouseLeave={() => setAbierto(false)}>
          <div className="border-b border-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-700">Pendientes{cola.length > 0 && <span className="font-normal text-slate-400"> · {cola.length}</span>}</div>
          <ul className="max-h-[360px] overflow-auto">
            {cola.slice(0, 8).map(c => {
              const dg = diag.get(c.codigo)!
              return (
                <li key={c.codigo}><Link href={`/inmuebles/caso?id=${c.codigo}&cola=1`} onClick={() => setAbierto(false)} className="block px-4 py-2 hover:bg-slate-50">
                  <div className="flex items-center gap-2 text-xs"><b className="text-cyan-700">Contrato {c.contratos[0] ?? c.codigo}</b><span className="text-[10.5px] text-slate-400">{prgActual(c)}</span><span className={cx("text-xs font-medium", dg.nivel === "vencido" ? "text-red-600" : dg.nivel === "hoy" ? "text-amber-700" : "text-slate-500")}>{dg.titular}</span></div>
                  <div className="truncate text-xs text-slate-400">{c.locatario}</div>
                </Link></li>
              )
            })}
            {cola.length === 0 && <li className="px-4 py-6 text-center text-xs text-slate-500">Sin pendientes</li>}
          </ul>
        </div>
      )}
    </div>
  )
}

export function ShellInmuebles({ children }: { children: React.ReactNode }) {
  const { usuario, listo, error, recargar, ocupado, tieneCoordinacion, modo, setModo } = useDatos()
  const ruta = usePathname()
  const router = useRouter()
  // Sin equipo propio (ej: solo perfil general) no hay trabajo personal: siempre supervisión
  const supervision = tieneCoordinacion && (modo === "supervision" || !usuario?.grupo)
  React.useEffect(() => {
    if (listo && supervision && SOLO_PERSONAL.includes(ruta ?? "")) router.replace("/inmuebles/control")
  }, [listo, supervision, ruta, router])

  if (error) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-white py-12">
        <Icon n="alert" className="h-7 w-7 text-red-500" />
        <p className="text-xs text-slate-600">{error}</p>
        <Boton v="secundario" icono="refresh" onClick={() => void recargar()}>Reintentar</Boton>
      </div>
    )
  }
  if (!listo) return <Cargando />
  if (!usuario) {
    return <div className="rounded-xl border border-slate-200 bg-white py-12 text-center text-xs text-slate-500">No tiene perfil en Finalizaciones Leasing Inmuebles</div>
  }

  // Como en las reglas de documentos (grupoDe): la abogada es del equipo jurídico aunque no tenga equipo asignado
  const grupo = usuario.rol === "ABOGADO" ? "JURIDICO" : usuario.grupo
  const items = supervision ? NAV_SUPERVISION : NAV.filter(n => n.roles.includes(usuario.rol) && (!n.grupos || usuario.rol === "COORDINADOR" || (!!grupo && n.grupos.includes(grupo))))
  const activo = (h: string) => (h === "/inmuebles" ? ruta === h : ruta?.startsWith(h) || (h === "/inmuebles/casos" && ruta?.startsWith("/inmuebles/caso")))
  const cambiarModo = (m: "personal" | "supervision") => { setModo(m); router.push(m === "supervision" ? "/inmuebles/control" : "/inmuebles") }

  return (
    <div className="inmuebles">
      <div className="mb-5 flex items-center gap-2 border-b border-slate-200 pb-2">
        <nav className="flex flex-1 gap-1 overflow-x-auto">
          {items.map(n => (
            <Link key={n.href} href={n.href} aria-current={activo(n.href) ? "page" : undefined}
              className={cx("flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-2 text-xs font-medium transition", activo(n.href) ? "bg-cyan-50 text-cyan-700" : "text-slate-500 hover:bg-slate-50 hover:text-slate-700")}>
              <Icon n={n.icono} className="h-[15px] w-[15px]" />{n.t}
            </Link>
          ))}
        </nav>
        {tieneCoordinacion && !!usuario.grupo && (
          <div className="flex shrink-0 rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-medium">
            {([["personal", "Mi trabajo"], ["supervision", "Supervisión"]] as const).map(([m, t]) => (
              <button key={m} type="button" onClick={() => cambiarModo(m)} className={cx("rounded-md px-2.5 py-1", (m === "supervision") === supervision ? "bg-cyan-600 text-white" : "text-slate-500 hover:text-slate-700")}>{t}</button>
            ))}
          </div>
        )}
        {ocupado && <span className="h-4 w-4 animate-spin rounded-full border-2 border-cyan-600 border-t-transparent" aria-label="Guardando" />}
        {usuario.rol !== "BANCO" && !supervision && <Pendientes />}
      </div>
      {children}
      <Avisos />
    </div>
  )
}

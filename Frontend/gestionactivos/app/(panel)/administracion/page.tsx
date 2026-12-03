import Link from "next/link"
import { z } from "zod"
import clsx from "clsx"
import { requiereAdministracion } from "@/src/auth/dal"
import { esAdministrador } from "@/src/auth/permisos"
import { fetchApi } from "@/src/lib/api"
import { CatalogosSchema, LineaSchema, PerfilesLineaSchema, UsuarioSchema, UsuariosModuloSchema } from "@/src/schemas"
import TablaLineas from "@/components/administracion/TablaLineas"
import EditorPerfilesLinea from "@/components/administracion/EditorPerfilesLinea"
import PerfilesGenerales from "@/components/administracion/PerfilesGenerales"
import UsuariosModulo from "@/components/administracion/UsuariosModulo"

const leer = async <T,>(ruta: string, esquema: z.ZodType<T>) => {
  const req = await fetchApi(ruta)
  if (!req.ok) throw new Error(`No se pudo leer ${ruta}`)
  return esquema.parse(await req.json())
}

type Pestana = "lineas" | "usuarios" | "perfiles" | "generales"

export default async function AdministracionPage({ searchParams }: { searchParams: Promise<{ pestana?: string, linea?: string }> }) {
  const sesion = await requiereAdministracion()
  const admin = esAdministrador(sesion)
  const filtros = await searchParams

  const pestanas: { id: Pestana, nombre: string }[] = [
    { id: "lineas", nombre: "Líneas de negocio" },
    { id: "usuarios", nombre: "Usuarios" },
    { id: "perfiles", nombre: "Perfiles por línea" },
    // Los perfiles generales solo los da el Administrador
    ...(admin ? [{ id: "generales" as const, nombre: "Perfiles generales" }] : [])
  ]
  const pestana: Pestana = pestanas.some(p => p.id === filtros.pestana) ? filtros.pestana as Pestana : "lineas"

  const [lineas, catalogos, usuarios] = await Promise.all([
    leer("/activos/lineas", z.array(LineaSchema)),
    leer("/activos/catalogos", CatalogosSchema),
    pestana === "lineas" || pestana === "usuarios" ? Promise.resolve([]) : leer("/activos/usuarios", z.array(UsuarioSchema))
  ])

  // Perfiles por línea: la elegida o la primera activa
  const lineaElegida = lineas.find(l => String(l.id) === filtros.linea) ?? lineas.find(l => l.estado === "ACTIVA") ?? lineas[0]
  const delModulo = pestana === "usuarios" ? await leer("/activos/usuarios-modulo", UsuariosModuloSchema) : null
  const perfiles = pestana === "perfiles" && lineaElegida
    ? await leer(`/activos/lineas/${lineaElegida.id}/perfiles`, PerfilesLineaSchema)
    : null

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-slate-800">Administración</h1>

      <nav className="flex flex-wrap border-b border-slate-200">
        {pestanas.map(p => (
          <Link
            key={p.id}
            href={`/administracion?pestana=${p.id}`}
            aria-current={p.id === pestana ? "page" : undefined}
            className={clsx(
              "-mb-px border-b-2 px-4 py-2.5 text-xs font-semibold transition",
              p.id === pestana ? "border-cyan-500 text-cyan-700" : "border-transparent text-slate-500 hover:text-slate-700"
            )}
          >
            {p.nombre}
          </Link>
        ))}
      </nav>

      {pestana === "lineas" && <TablaLineas lineas={lineas} catalogos={catalogos} esAdministrador={admin} />}

      {pestana === "usuarios" && delModulo && (
        <UsuariosModulo usuarios={delModulo.usuarios} lineas={lineas} equiposPorLinea={delModulo.equiposPorLinea} esAdministrador={admin} />
      )}

      {pestana === "perfiles" && perfiles && (
        <EditorPerfilesLinea
          // Al cambiar de línea el editor arranca de nuevo con los perfiles guardados
          key={perfiles.linea.id}
          lineas={lineas}
          datos={perfiles}
          usuarios={usuarios}
        />
      )}

      {pestana === "generales" && <PerfilesGenerales usuarios={usuarios} usuarioActualId={sesion.id} />}
    </div>
  )
}

import { cookies } from "next/headers"
import { NOMBRE_COOKIE } from "@/src/auth/dal"

// Proxy hacia el backend para las pantallas de las líneas, que llaman desde el navegador (el token
// vive en una cookie httpOnly que el navegador no puede leer). Igual que el de Nodex Trámites, pero
// solo deja pasar las rutas de Gestión de Activos.
//   /api/backend/activos/inmuebles/casos/completos  →  {API_URL}/activos/inmuebles/casos/completos

const ENCABEZADOS_RESPUESTA = ["content-type", "content-disposition", "content-length"]

async function reenviar(req: Request, props: { params: Promise<{ ruta: string[] }> }) {
  const { ruta } = await props.params
  if (ruta[0] !== "activos") return Response.json({ error: "Ruta no permitida" }, { status: 404 })

  const { search } = new URL(req.url)
  const destino = `${process.env.API_URL}/${ruta.map(encodeURIComponent).join("/")}${search}`

  const token = (await cookies()).get(NOMBRE_COOKIE)?.value
  const encabezados: Record<string, string> = {}
  if (token) encabezados.Authorization = `Bearer ${token}`

  // Se conserva el Content-Type original (en archivos lleva el "boundary" del multipart)
  const tipo = req.headers.get("content-type")
  if (tipo) encabezados["Content-Type"] = tipo

  const conCuerpo = !["GET", "HEAD"].includes(req.method)

  const respuesta = await fetch(destino, {
    method: req.method,
    headers: encabezados,
    body: conCuerpo ? await req.arrayBuffer() : undefined,
    cache: "no-store"
  })

  const encabezadosRespuesta = new Headers()
  for (const nombre of ENCABEZADOS_RESPUESTA) {
    const valor = respuesta.headers.get(nombre)
    if (valor) encabezadosRespuesta.set(nombre, valor)
  }

  return new Response(respuesta.body, { status: respuesta.status, headers: encabezadosRespuesta })
}

export { reenviar as GET, reenviar as POST, reenviar as PUT, reenviar as PATCH, reenviar as DELETE }

import { fetchApi } from "@/src/lib/api"

// Abre un archivo que subió un tramitador desde su app (solo Legalización).
// El backend exige el token, que vive en una cookie httpOnly, por eso pasa por aquí.
export async function GET(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const respuesta = await fetchApi(`/gastos/soportes-tramitador/archivos/${Number(params.id)}/ver`)

  if (!respuesta.ok) {
    return new Response("No se pudo abrir el archivo", { status: respuesta.status })
  }

  return new Response(respuesta.body, {
    headers: {
      "Content-Type": respuesta.headers.get("Content-Type") ?? "application/octet-stream",
      // ?descargar=1 lo baja como archivo (botón Descargar del visor)
      "Content-Disposition": new URL(req.url).searchParams.get("descargar") === "1"
        ? (respuesta.headers.get("Content-Disposition") ?? "inline").replace(/^inline/, "attachment")
        : respuesta.headers.get("Content-Disposition") ?? "inline"
    }
  })
}

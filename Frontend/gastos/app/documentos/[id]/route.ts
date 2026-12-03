import { fetchApi } from "@/src/lib/api"

// Abre un documento de gasto en el navegador. El backend exige el token,
// que vive en una cookie httpOnly, por eso el archivo pasa por aquí.
// ?descargar=1 lo baja como archivo (botón Descargar del visor)
export async function GET(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const respuesta = await fetchApi(`/gastos/documentos/${Number(params.id)}/ver`)

  if (!respuesta.ok) {
    return new Response("No se pudo abrir el documento", { status: respuesta.status })
  }

  const disposicion = respuesta.headers.get("Content-Disposition") ?? "inline"
  const descargar = new URL(req.url).searchParams.get("descargar") === "1"

  return new Response(respuesta.body, {
    headers: {
      "Content-Type": respuesta.headers.get("Content-Type") ?? "application/octet-stream",
      "Content-Disposition": descargar ? disposicion.replace(/^inline/, "attachment") : disposicion
    }
  })
}

import { revalidatePath } from "next/cache"
import { NextResponse } from "next/server"
import { llamarApi, ErrorPortal } from "@/src/lib/api"

// Los documentos suben por aquí y no por una server action (esas limitan el cuerpo a 1 MB): se reenvía
// el formulario tal cual a la API del portal con la sesión de la cookie. El límite real lo pone Nginx
// (client_max_body_size) y la API (10 MB por archivo)
export async function POST(request: Request) {
  try {
    const formulario = await request.formData()
    const datos = await llamarApi<{ recibidos: string[] }>("/documentos", { cuerpo: formulario })
    revalidatePath("/")
    return NextResponse.json(datos)
  } catch (error) {
    const status = error instanceof ErrorPortal ? error.status : 500
    return NextResponse.json({ error: error instanceof Error ? error.message : "Hubo un error, intenta de nuevo" }, { status })
  }
}

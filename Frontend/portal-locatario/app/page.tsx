import { Ingreso, PieLegal } from "@/components/Ingreso"
import { Portal } from "@/components/Portal"
import { ErrorPortal, llamarApi, tokenSesion } from "@/src/lib/api"
import type { Vista } from "@/src/lib/tipos"

// Siempre con los datos de este momento (nunca de caché): cada locatario ve solo su contrato
export const dynamic = "force-dynamic"

export default async function Inicio() {
  let vista: Vista | null = null
  let aviso: string | null = null
  if (await tokenSesion()) {
    try {
      vista = await llamarApi<Vista>("/vista")
    } catch (error) {
      // Sesión vencida: vuelve al ingreso (la cookie la borra la siguiente acción o «Salir»)
      aviso = error instanceof ErrorPortal && error.status !== 401 ? error.message : null
    }
  }
  if (vista) return <Portal vista={vista} />
  return (
    <div className="min-h-screen">
      <Ingreso aviso={aviso} />
      <PieLegal />
    </div>
  )
}

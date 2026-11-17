import "server-only"
import { cache } from "react"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { SesionSchema } from "../schemas"
import { administraModulo, tieneAcceso } from "./permisos"

export const NOMBRE_COOKIE = "TOKEN"

// Usuario en sesión con sus perfiles y líneas. `cache` evita repetir la consulta cuando el layout
// y la página la piden en la misma petición
export const obtenerSesion = cache(async () => {
  const token = (await cookies()).get(NOMBRE_COOKIE)?.value
  if (!token) redirect("/auth/login")

  const req = await fetch(`${process.env.API_URL}/activos/me`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store"
  })

  if (req.status === 401) redirect("/auth/login")
  // 503: el módulo está apagado o falló al arrancar; 404: el backend no tiene el módulo montado
  if (!req.ok) throw new Error("Nodex Gestión de Activos no está disponible en este momento")

  const resultado = SesionSchema.safeParse(await req.json())
  if (!resultado.success) redirect("/auth/login")

  return resultado.data
})

// Para el layout del panel: sin perfiles en ninguna línea ni perfil general no entra
export const requiereAcceso = async () => {
  const sesion = await obtenerSesion()
  if (!tieneAcceso(sesion)) redirect("/sin-acceso")
  return sesion
}

export const requiereAdministracion = async () => {
  const sesion = await requiereAcceso()
  if (!administraModulo(sesion)) redirect("/inicio")
  return sesion
}

import "server-only"
import { cookies, headers } from "next/headers"

// =====================================
// LLAMADAS A LA API DEL PORTAL (solo en el servidor de esta app)
// El navegador nunca habla con el Backend: la sesión del locatario va en una cookie httpOnly y aquí se
// pasa como Authorization; la IP del navegador va en X-IP-Cliente (la usa el límite de intentos).
// =====================================

export const COOKIE_SESION = "PORTAL_SESION"
export const DURACION_SESION = 2 * 60 * 60

export class ErrorPortal extends Error {
  constructor(mensaje: string, public status: number) { super(mensaje) }
}

// Detrás de Nginx: X-Real-IP; si no, el primero de X-Forwarded-For
export const ipCliente = async () => {
  const h = await headers()
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? ""
}

export const tokenSesion = async () => (await cookies()).get(COOKIE_SESION)?.value

export const llamarApi = async <T,>(ruta: string, opciones: { metodo?: string, json?: unknown, cuerpo?: BodyInit, token?: string | null } = {}): Promise<T> => {
  const token = opciones.token === undefined ? await tokenSesion() : opciones.token
  const respuesta = await fetch(`${process.env.PORTAL_API_URL}${ruta}`, {
    method: opciones.metodo ?? (opciones.json !== undefined || opciones.cuerpo ? "POST" : "GET"),
    headers: {
      "X-IP-Cliente": await ipCliente(),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opciones.json !== undefined ? { "Content-Type": "application/json" } : {})
    },
    body: opciones.json !== undefined ? JSON.stringify(opciones.json) : opciones.cuerpo,
    cache: "no-store"
  }).catch(() => null)
  if (!respuesta) throw new ErrorPortal("El portal no está disponible en este momento. Intenta de nuevo en unos minutos.", 503)
  const datos = await respuesta.json().catch(() => null)
  if (!respuesta.ok) throw new ErrorPortal(datos?.error ?? "Hubo un error, intenta de nuevo", respuesta.status)
  return datos as T
}

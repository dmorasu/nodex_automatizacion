"use server"
import { cookies, headers } from "next/headers"
import { revalidatePath } from "next/cache"
import { COOKIE_SESION, DURACION_SESION, ErrorPortal, llamarApi } from "@/src/lib/api"
import type { Resultado } from "@/src/lib/tipos"

// Acciones del locatario: cada una va a la API del portal con la sesión de la cookie y vuelve a pintar
// la página con la vista nueva. La sesión vencida devuelve al ingreso
const conSesion = async (accion: () => Promise<unknown>): Promise<Resultado> => {
  try {
    await accion()
    revalidatePath("/")
    return { ok: true }
  } catch (error) {
    if (error instanceof ErrorPortal && error.status === 401) (await cookies()).delete(COOKIE_SESION)
    return { ok: false, error: error instanceof Error ? error.message : "Hubo un error, intenta de nuevo" }
  }
}

// Detrás de Nginx con https: la cookie solo viaja cifrada
const esSeguro = async () => (await headers()).get("x-forwarded-proto") === "https"

export async function consultar(contrato: string, documento: string): Promise<Resultado> {
  try {
    const { token } = await llamarApi<{ token: string }>("/consulta", { json: { contrato, documento }, token: null })
    const tienda = await cookies()
    tienda.set(COOKIE_SESION, token, { httpOnly: true, sameSite: "lax", secure: await esSeguro(), path: "/", maxAge: DURACION_SESION })
    revalidatePath("/")
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Hubo un error, intenta de nuevo" }
  }
}

export async function salir() {
  (await cookies()).delete(COOKIE_SESION)
  revalidatePath("/")
}

export async function pedirLlamada(datos: { telefono: string, dia: string, franja: string, motivo: string }) {
  return conSesion(() => llamarApi("/llamada", { json: datos }))
}

export async function guardarCitaFirma(fecha: string) {
  return conSesion(() => llamarApi("/cita-firma", { json: { fecha } }))
}

export async function guardarAvisos(correo: string, autorizo: boolean) {
  return conSesion(() => llamarApi("/avisos", { json: { correo, autorizo } }))
}

export async function indicarTercero(tercero: boolean) {
  return conSesion(() => llamarApi("/tercero", { json: { tercero } }))
}

export async function preguntarNodi(pregunta: string): Promise<{ respuesta: string | null, relacionadas: string[] }> {
  try {
    return await llamarApi("/nodi", { json: { pregunta } })
  } catch {
    return { respuesta: null, relacionadas: [] }
  }
}

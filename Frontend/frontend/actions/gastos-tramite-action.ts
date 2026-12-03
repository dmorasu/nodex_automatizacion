"use server"

import { cookies } from "next/headers"
import { revalidatePath } from "next/cache"
import type { ProgramacionPago } from "@/components/gastos/avisoProgramacion"

// Acciones para crear gastos desde un trámite. Usan la API de Nodex Gastos
// (mismo backend) con el token de la sesión: el gasto queda en Nodex Gastos
// para que Tesorería lo pague, sin cambiar de plataforma.

type Resultado<T = undefined> =
  | { ok: true, datos: T }
  | { ok: false, errores: string[] }

export type TerceroGasto = {
  id: number
  tipoIdentificacion: string
  identificacion: string
  nombre: string
  banco: string | null
  tipoCuenta: string | null
  numeroCuenta: string | null
}

export type DatosGastoTramite = {
  solicitudTramiteId: number
  operacionId: number
  bolsaId: number
  tipoGastoId: number
  formaPagoId: number
  conceptoPago: string
  valorSolicitado: number
  // Solo inmuebles (null en los demás tipos)
  valorLiquidacion: number | null
  baseRetencion: number | null
  porcentajeRetencion: number | null
  placa: string
  transito: string
  matriculaInmobiliaria: string
  reembolsable: boolean
  observacion: string
  beneficiarioId: number | null
  beneficiario: {
    tipoIdentificacion: string
    identificacion: string
    nombre: string
    banco: string
    tipoCuenta: string
    numeroCuenta: string
  } | null
}

const llamarApi = async (ruta: string, opciones: RequestInit = {}) =>
  fetch(`${process.env.API_URL}${ruta}`, {
    ...opciones,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${(await cookies()).get("TOKEN")?.value}`
    },
    cache: "no-store"
  })

// { error } (reglas de negocio) o { errors: [{ msg }] } (validaciones)
const leerErrores = async (respuesta: Response) => {
  const json = await respuesta.json().catch(() => null)
  if (json?.error) return [json.error as string]
  if (Array.isArray(json?.errors)) return json.errors.map((e: { msg: string }) => e.msg) as string[]
  return ["No se pudo completar la operación"]
}

// programacion: cuándo lo programa Tesorería para pago (para el aviso; null en caja menor)
export async function crearGastoDesdeTramite(datos: DatosGastoTramite): Promise<Resultado<{ id: number, codigo: string, programacion: ProgramacionPago | null }>> {
  const req = await llamarApi("/gastos/solicitudes", { method: "POST", body: JSON.stringify(datos) })

  if (!req.ok) return { ok: false, errores: await leerErrores(req) }

  revalidatePath(`/center/solicitudTramites/${datos.solicitudTramiteId}`)
  return { ok: true, datos: await req.json() }
}

export async function buscarTercerosGasto(busqueda: string): Promise<TerceroGasto[]> {
  if (busqueda.trim().length < 3) return []

  const req = await llamarApi(`/gastos/terceros?busqueda=${encodeURIComponent(busqueda.trim())}`)
  return req.ok ? req.json() : []
}

// Reintegro de un gasto pagado cuyo trámite no se hizo (pedido del usuario, 2026-12-02): queda
// pendiente en Nodex Gastos y le llega un correo a Legalización
export async function solicitarReintegroGasto(datos: { tramiteId: number, gastoId: number, valor: number, motivo: string }): Promise<Resultado<{ codigo: string }>> {
  const req = await llamarApi(`/gastos/tramites/${datos.tramiteId}/gastos/${datos.gastoId}/reintegro`, {
    method: "POST",
    body: JSON.stringify({ valor: datos.valor, motivo: datos.motivo })
  })

  if (!req.ok) return { ok: false, errores: await leerErrores(req) }

  revalidatePath(`/center/solicitudTramites/${datos.tramiteId}`)
  const json = await req.json()
  return { ok: true, datos: { codigo: json.codigo } }
}

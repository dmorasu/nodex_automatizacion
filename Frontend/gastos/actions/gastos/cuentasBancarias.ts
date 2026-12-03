"use server"

import { revalidatePath } from "next/cache"
import { fetchApi, leerErrores } from "@/src/lib/api"

type Resultado = { ok: true } | { ok: false, errores: string[] }

export type DatosCuentaBancaria = {
  bancoId: number
  numero: string
  tipoCuenta: string
  nombre: string | null
  activo?: boolean
  bolsaIds: number[]
}

const refrescar = () => {
  revalidatePath("/tesoreria/cuentas-bancarias", "layout")
  revalidatePath("/contabilidad/cuentas-bancarias", "layout")
}

// Crea (sin id) o actualiza (con id) una cuenta bancaria con sus bolsas
export async function guardarCuentaBancaria(datos: Partial<DatosCuentaBancaria>, id?: number): Promise<Resultado> {
  const req = await fetchApi(id ? `/gastos/cuentas-bancarias/${id}` : "/gastos/cuentas-bancarias", {
    method: id ? "PUT" : "POST",
    body: JSON.stringify(datos)
  })
  if (!req.ok) return { ok: false, errores: await leerErrores(req) }
  refrescar()
  return { ok: true }
}

// Saldo que Tesorería ve hoy en el banco
export async function registrarSaldoBanco(cuentaId: number, saldo: number, observacion: string | null): Promise<Resultado> {
  const req = await fetchApi(`/gastos/cuentas-bancarias/${cuentaId}/saldos`, {
    method: "POST",
    body: JSON.stringify({ saldo, observacion })
  })
  if (!req.ok) return { ok: false, errores: await leerErrores(req) }
  refrescar()
  return { ok: true }
}

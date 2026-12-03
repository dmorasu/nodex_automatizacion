import "server-only"
import { z } from "zod"
import { notFound } from "next/navigation"
import { fetchApi } from "./api"
import { CuentaBancariaSchema, HistorialCuentaBancariaSchema } from "../schemas/gastos"

export const obtenerCuentasBancarias = async () =>
  z.array(CuentaBancariaSchema).parse(await (await fetchApi("/gastos/cuentas-bancarias")).json())

export const obtenerHistorialCuentaBancaria = async (id: number, desde?: string, hasta?: string) => {
  const consulta = new URLSearchParams(Object.entries({ desde, hasta }).filter(([, v]) => v) as [string, string][])
  const req = await fetchApi(`/gastos/cuentas-bancarias/${id}/saldos?${consulta}`)
  if (req.status === 404) notFound()
  return HistorialCuentaBancariaSchema.parse(await req.json())
}

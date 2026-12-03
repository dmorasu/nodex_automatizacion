import Link from "next/link"
import { ArrowLeft, X } from "lucide-react"
import { obtenerHistorialCuentaBancaria } from "@/src/lib/datosCuentasBancarias"
import { claseBotonSecundario, claseInput } from "../ui/estilos"
import HistorialSaldos from "./HistorialSaldos"

// Historial de saldos de una cuenta bancaria (Tesorería y Contabilidad), con filtro de fechas
export default async function PaginaHistorial({ id, rutaBase, desde, hasta }: { id: number, rutaBase: string, desde?: string, hasta?: string }) {
  const { cuenta, registros } = await obtenerHistorialCuentaBancaria(id, desde, hasta)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href={rutaBase} className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700">
            <ArrowLeft size={14} /> Volver a cuentas bancarias
          </Link>
          <h2 className="mt-1 text-sm font-semibold text-slate-800">{cuenta.banco} · {cuenta.numero}{cuenta.nombre && ` · ${cuenta.nombre}`}</h2>
        </div>
        <form className="flex flex-wrap items-end gap-2">
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-slate-500">Desde</span>
            <input type="date" name="desde" defaultValue={desde} className={`${claseInput} h-9`} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-slate-500">Hasta</span>
            <input type="date" name="hasta" defaultValue={hasta} className={`${claseInput} h-9`} />
          </label>
          <button type="submit" className={`${claseBotonSecundario} h-9`}>Filtrar</button>
          {(desde || hasta) && (
            <Link href={`${rutaBase}/${id}`} className="inline-flex h-9 items-center gap-1 px-2 text-xs text-slate-500 hover:text-slate-700"><X size={14} /> Limpiar</Link>
          )}
        </form>
      </div>
      <HistorialSaldos registros={registros} />
    </div>
  )
}

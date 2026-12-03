import Link from "next/link"
import { fetchApi } from "@/src/lib/api"
import { formatoMoneda } from "@/src/lib/formato"
import { EstadoBolsasSchema } from "@/src/schemas/gastos"
import TablaEstadoBolsas from "./TablaEstadoBolsas"
import { claseBotonSecundario, claseInput } from "../ui/estilos"

export type FiltrosEstadoBolsas = {
  desde?: string
  hasta?: string
}

// Estado de las bolsas (pedido del usuario, 2026-12-02). Se usa igual en Tesorería, Legalización y
// Contabilidad; `ruta` es la dirección de la pestaña y `rutaPagadoTramitador` la de Pagado por
// tramitador del mismo módulo (adonde lleva el detalle)
export default async function PaginaEstadoBolsas({ ruta, rutaPagadoTramitador, filtros }: {
  ruta: string
  rutaPagadoTramitador: string
  filtros: FiltrosEstadoBolsas
}) {
  const consulta = new URLSearchParams(
    Object.entries(filtros).filter(([clave, v]) => ["desde", "hasta"].includes(clave) && typeof v === "string" && v) as [string, string][]
  )
  const respuesta = await fetchApi(`/gastos/estado-bolsas?${consulta}`)
  const { totales, bolsas } = EstadoBolsasSchema.parse(await respuesta.json())

  return (
    <div className="space-y-4">

      {/* FILTROS */}
      <form className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="block mb-1 text-[11px] font-medium text-slate-500">Pagados desde</span>
          <input type="date" name="desde" defaultValue={filtros.desde} className={claseInput} />
        </label>
        <label className="block">
          <span className="block mb-1 text-[11px] font-medium text-slate-500">Hasta</span>
          <input type="date" name="hasta" defaultValue={filtros.hasta} className={claseInput} />
        </label>
        <button type="submit" className={claseBotonSecundario}>Filtrar</button>
        {consulta.toString() !== "" && <Link href={ruta} className="pb-2 text-xs text-slate-500 hover:underline">Limpiar</Link>}
      </form>

      {/* TOTALES */}
      <p className="text-xs text-slate-500">
        disponible <b className="text-slate-800">{formatoMoneda(totales.disponible)}</b> · <b className="text-slate-700">{totales.gastos}</b> gasto(s) pagado(s) por{" "}
        <b className="text-slate-700">{formatoMoneda(totales.pagado)}</b> · legalizado <b className="text-slate-700">{formatoMoneda(totales.legalizado)}</b> ·{" "}
        por legalizar con factura <b className="text-slate-700">{formatoMoneda(totales.porLegalizarConFactura)}</b> · sin factura{" "}
        <b className="text-slate-700">{formatoMoneda(totales.porLegalizarSinFactura)}</b> · reintegros pendientes <b className="text-slate-700">{formatoMoneda(totales.reintegrosPendientes)}</b>
      </p>

      <TablaEstadoBolsas bolsas={bolsas} rutaPagadoTramitador={rutaPagadoTramitador} desde={filtros.desde} hasta={filtros.hasta} />
    </div>
  )
}

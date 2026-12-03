"use client"

import { Fragment, useState } from "react"
import Link from "next/link"
import { ChevronRight } from "lucide-react"
import { formatoMoneda } from "@/src/lib/formato"
import type { EstadoBolsa } from "@/src/schemas/gastos"

const VALOR = "px-3 py-3 text-right"
const VALOR_CENTRO = "px-3 py-2 text-right"

// Mismo valor que entiende el backend de Pagado por tramitador para los gastos sin centro de costos
const SIN_CENTRO_COSTOS = "sin-centro"

// Una fila por bolsa con su disponible y en qué va lo pagado; al abrirla, lo mismo por centro de
// costos. "Ver por tramitador" lleva a Pagado por tramitador con esa bolsa (y centro) y las fechas
export default function TablaEstadoBolsas({ bolsas, rutaPagadoTramitador, desde, hasta }: {
  bolsas: EstadoBolsa[]
  rutaPagadoTramitador: string
  desde?: string
  hasta?: string
}) {
  const [abierta, setAbierta] = useState<number | null>(null)

  if (bolsas.length === 0) {
    return <p className="rounded-md border border-slate-200 bg-white py-10 text-center text-xs text-slate-400">No hay bolsas.</p>
  }

  const enlace = (bolsaId: number, centroCostos?: string | null) => {
    const consulta = new URLSearchParams({ bolsaId: String(bolsaId) })
    if (centroCostos !== undefined) consulta.set("centroCostos", centroCostos ?? SIN_CENTRO_COSTOS)
    if (desde) consulta.set("desde", desde)
    if (hasta) consulta.set("hasta", hasta)
    return `${rutaPagadoTramitador}?${consulta}`
  }

  return (
    <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
      <table className="w-full text-left text-xs tabular-nums">
        <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-3 font-semibold">Bolsa / centro de costos</th>
            <th className="px-3 py-3 font-semibold text-center">Gastos</th>
            <th className={`${VALOR} font-semibold`}>Disponible</th>
            <th className={`${VALOR} font-semibold`}>Pagado</th>
            <th className={`${VALOR} font-semibold`}>Legalizado</th>
            <th className={`${VALOR} font-semibold`}>Por legalizar con factura</th>
            <th className={`${VALOR} font-semibold`}>Por legalizar sin factura</th>
            <th className={`${VALOR} font-semibold`}>Reintegros pendientes</th>
            <th className="px-3 py-3" />
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {bolsas.map(b => {
            const expandida = abierta === b.id
            return (
              <Fragment key={b.id}>
                <tr
                  onClick={() => b.centros.length > 0 && setAbierta(expandida ? null : b.id)}
                  className={b.centros.length > 0 ? `cursor-pointer ${expandida ? "bg-slate-50" : "hover:bg-slate-50"}` : ""}
                >
                  <td className="px-3 py-3">
                    <span className="flex items-center gap-1.5 font-medium text-slate-700">
                      <ChevronRight
                        size={14}
                        className={`shrink-0 transition-transform ${b.centros.length > 0 ? "text-slate-400" : "text-transparent"} ${expandida ? "rotate-90" : ""}`}
                        aria-hidden="true"
                      />
                      {b.nombre}
                    </span>
                    <p className="ml-5 text-[11px] text-slate-400">
                      {[
                        b.tipo === "CAJA_MENOR" ? "Caja menor" : b.sinSaldo ? "No reembolsable" : null,
                        b.lineaNegocio,
                        b.activo ? null : "Inactiva"
                      ].filter(Boolean).join(" · ")}
                    </p>
                  </td>
                  <td className="px-3 py-3 text-center text-slate-600">{b.gastos}</td>
                  <td className={`${VALOR} font-semibold text-slate-800`}>{b.disponible === null ? "—" : formatoMoneda(b.disponible)}</td>
                  <td className={`${VALOR} text-slate-700`}>{formatoMoneda(b.pagado)}</td>
                  <td className={`${VALOR} text-slate-600`}>{formatoMoneda(b.legalizado)}</td>
                  <td className={`${VALOR} text-slate-600`}>{formatoMoneda(b.porLegalizarConFactura)}</td>
                  <td className={`${VALOR} text-slate-600`}>{formatoMoneda(b.porLegalizarSinFactura)}</td>
                  <td className={`${VALOR} text-slate-600`}>{formatoMoneda(b.reintegrosPendientes)}</td>
                  <td className="px-3 py-3 text-right">
                    {b.gastos > 0 && (
                      <Link href={enlace(b.id)} onClick={e => e.stopPropagation()} className="whitespace-nowrap text-emerald-700 hover:underline">
                        Ver por tramitador
                      </Link>
                    )}
                  </td>
                </tr>

                {expandida && b.centros.map(c => (
                  <tr key={c.nombre} className="bg-slate-50/60">
                    <td className="py-2 pl-10 pr-3 text-slate-600">{c.centroCostos ?? <span className="italic text-slate-400">{c.nombre}</span>}</td>
                    <td className="px-3 py-2 text-center text-slate-500">{c.gastos}</td>
                    <td className={VALOR_CENTRO} />
                    <td className={`${VALOR_CENTRO} text-slate-600`}>{formatoMoneda(c.pagado)}</td>
                    <td className={`${VALOR_CENTRO} text-slate-500`}>{formatoMoneda(c.legalizado)}</td>
                    <td className={`${VALOR_CENTRO} text-slate-500`}>{formatoMoneda(c.porLegalizarConFactura)}</td>
                    <td className={`${VALOR_CENTRO} text-slate-500`}>{formatoMoneda(c.porLegalizarSinFactura)}</td>
                    <td className={`${VALOR_CENTRO} text-slate-500`}>{formatoMoneda(c.reintegrosPendientes)}</td>
                    <td className="px-3 py-2 text-right">
                      <Link href={enlace(b.id, c.centroCostos)} className="whitespace-nowrap text-emerald-700 hover:underline">
                        Ver por tramitador
                      </Link>
                    </td>
                  </tr>
                ))}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

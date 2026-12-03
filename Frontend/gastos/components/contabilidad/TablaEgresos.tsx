"use client"

import { Fragment, useState, useTransition } from "react"
import Link from "next/link"
import { toast } from "react-toastify"
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react"
import { ChevronDown, ChevronRight, Loader2, Undo2 } from "lucide-react"
import { egresoNoAplica } from "@/actions/gastos/contabilidad"
import { formatoFecha, formatoFechaHoraColombia, formatoMoneda } from "@/src/lib/formato"
import type { LoteListado } from "@/src/schemas/gastos"
import { claseBotonPrimario, claseBotonSecundario, claseLabel, claseTextarea } from "../ui/estilos"
import BotonEgreso from "./BotonEgreso"

// Pagos (lotes) de Contabilidad → Egresos. Cada lote se despliega con sus gastos, el beneficiario,
// su cuenta y lo pagado, para compararlo con el archivo del banco sin abrir lote por lote
// `modo` "pendiente": casillas para marcar varios pagos viejos como "No aplica" (2026-12-02);
// "no-aplica": el motivo y el botón para devolverlos a lo pendiente
export default function TablaEgresos({ registros, vacio, modo }: { registros: LoteListado[], vacio: string, modo: "pendiente" | "registrado" | "no-aplica" }) {
  const [abiertos, setAbiertos] = useState<number[]>([])
  const [seleccion, setSeleccion] = useState<number[]>([])
  const [marcando, setMarcando] = useState(false)
  const [motivo, setMotivo] = useState("")
  const [guardando, startGuardar] = useTransition()
  const todos = registros.length > 0 && abiertos.length === registros.length
  const alternar = (id: number) => setAbiertos(actual => actual.includes(id) ? actual.filter(x => x !== id) : [...actual, id])
  const seleccionable = modo === "pendiente"
  const visibles = seleccion.filter(id => registros.some(l => l.id === id))
  const todasMarcadas = registros.length > 0 && visibles.length === registros.length
  const marcar = (id: number) => setSeleccion(actual => actual.includes(id) ? actual.filter(x => x !== id) : [...actual, id])

  const ejecutar = (ids: number[], quitar: boolean) => startGuardar(async () => {
    const resultado = await egresoNoAplica(ids, quitar ? null : motivo.trim(), quitar)
    if (!resultado.ok) return resultado.errores.forEach(e => toast.error(e))
    toast.success(quitar ? "El pago volvió a Sin número de egreso" : `${ids.length} pago(s) marcados como No aplica`)
    setSeleccion([])
    setMarcando(false)
    setMotivo("")
  })

  return (
    <div className="space-y-2">
      {seleccionable && registros.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-sm">
          <p className="text-xs text-slate-600">{visibles.length ? <><b>{visibles.length}</b> pago(s) seleccionado(s)</> : "Seleccione los pagos que nunca tendrán número de egreso"}</p>
          <button type="button" onClick={() => setMarcando(true)} disabled={!visibles.length} className={`${claseBotonSecundario} h-8 text-[11px]`}>
            Marcar como No aplica
          </button>
        </div>
      )}
      {registros.length > 0 && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setAbiertos(todos ? [] : registros.map(l => l.id))}
            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
          >
            {todos ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            {todos ? "Ocultar los gastos" : "Ver los gastos de todos"}
          </button>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              {seleccionable && (
                <th className="w-10 px-4 py-3">
                  <input type="checkbox" checked={todasMarcadas} onChange={() => setSeleccion(todasMarcadas ? [] : registros.map(l => l.id))} className="h-4 w-4 accent-emerald-600" aria-label="Seleccionar todos" />
                </th>
              )}
              <th className="px-4 py-3 font-semibold">Pago</th>
              <th className="px-4 py-3 font-semibold">Fecha de pago</th>
              <th className="px-4 py-3 font-semibold">Bolsa</th>
              <th className="px-4 py-3 font-semibold text-center">Gastos</th>
              <th className="px-4 py-3 font-semibold">Pagado por</th>
              <th className="px-4 py-3 font-semibold text-right">Total</th>
              <th className="px-4 py-3 font-semibold">Egreso</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {registros.map(lote => {
              const abierto = abiertos.includes(lote.id)
              return (
                <Fragment key={lote.id}>
                  <tr className={abierto || visibles.includes(lote.id) ? "bg-slate-50" : "hover:bg-slate-50"}>
                    {seleccionable && (
                      <td className="px-4 py-3">
                        <input type="checkbox" checked={visibles.includes(lote.id)} onChange={() => marcar(lote.id)} className="h-4 w-4 accent-emerald-600" aria-label={`Seleccionar lote #${lote.id}`} />
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <Link href={`/contabilidad/egresos/${lote.id}`} className="font-semibold text-emerald-700 hover:underline">Lote #{lote.id}</Link>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{formatoFecha(lote.fechaPago)}</td>
                    <td className="px-4 py-3 text-slate-600">{lote.bolsa.nombre}</td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => alternar(lote.id)}
                        aria-expanded={abierto}
                        className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                      >
                        {abierto ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        {lote.cantidadGastos}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{lote.creador?.nombreUsuario}</td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-800 whitespace-nowrap">{formatoMoneda(lote.total)}</td>
                    <td className="px-4 py-3 font-medium text-slate-700">
                      {modo === "no-aplica"
                        ? <>No aplica<p className="max-w-xs text-[11px] font-normal text-slate-500">{lote.egresoNoAplicaMotivo} · {formatoFechaHoraColombia(lote.egresoNoAplicaEn ?? null)}</p></>
                        : lote.numeroEgreso ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {modo === "no-aplica" && (
                        <button type="button" onClick={() => ejecutar([lote.id], true)} disabled={guardando} className="mr-2 inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-700" title="Volver a Sin número de egreso">
                          <Undo2 size={14} /> Devolver
                        </button>
                      )}
                      <BotonEgreso loteId={lote.id} total={lote.total} cantidadGastos={lote.cantidadGastos} numeroActual={lote.numeroEgreso} />
                    </td>
                  </tr>

                  {abierto && (
                    <tr className="bg-slate-50">
                      <td colSpan={seleccionable ? 9 : 8} className="px-4 pb-4 pt-0">
                        <table className="w-full rounded-md border border-slate-200 bg-white text-left text-xs">
                          <thead className="text-[10px] uppercase tracking-wide text-slate-400">
                            <tr>
                              <th className="px-3 py-2 font-semibold">Gasto</th>
                              <th className="px-3 py-2 font-semibold">Beneficiario</th>
                              <th className="px-3 py-2 font-semibold">Identificación</th>
                              <th className="px-3 py-2 font-semibold">Banco y cuenta</th>
                              <th className="px-3 py-2 font-semibold text-right">Valor pagado</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {lote.gastos.map(g => (
                              <tr key={g.id}>
                                <td className="px-3 py-2">
                                  <Link href={`/solicitudes/${g.id}`} className="font-semibold text-emerald-700 hover:underline">{g.codigo}</Link>
                                  {g.conceptoPago && <p className="max-w-xs truncate text-[11px] text-slate-400">{g.conceptoPago}</p>}
                                </td>
                                <td className="px-3 py-2 text-slate-700">{g.beneficiario?.nombre ?? "—"}</td>
                                <td className="px-3 py-2 text-slate-600">{g.beneficiario?.identificacion ?? "—"}</td>
                                <td className="px-3 py-2 text-slate-600">
                                  {[g.beneficiario?.banco, g.beneficiario?.tipoCuenta, g.beneficiario?.numeroCuenta].filter(Boolean).join(" · ") || "—"}
                                </td>
                                <td className="px-3 py-2 text-right font-semibold text-slate-800 whitespace-nowrap">{formatoMoneda(g.valorRealmentePagado)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>

        {registros.length === 0 && <p className="py-14 text-center text-sm text-slate-400">{vacio}</p>}
      </div>

      <Dialog open={marcando} onClose={() => !guardando && setMarcando(false)} className="relative z-50">
        <div className="fixed inset-0 bg-slate-900/30" aria-hidden="true" />
        <div className="fixed inset-0 flex items-center justify-center p-4">
          <DialogPanel className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <DialogTitle className="text-sm font-semibold text-slate-800">Marcar {visibles.length} pago(s) como No aplica</DialogTitle>
            <label className="mt-4 block">
              <span className={claseLabel}>Motivo <span className="text-red-400">*</span></span>
              <textarea value={motivo} onChange={e => setMotivo(e.target.value)} rows={3} maxLength={500} className={claseTextarea} autoFocus />
            </label>
            <div className="mt-5 flex justify-end gap-3">
              <button type="button" onClick={() => setMarcando(false)} disabled={guardando} className={claseBotonSecundario}>Cancelar</button>
              <button type="button" onClick={() => motivo.trim() ? ejecutar(visibles, false) : toast.error("Escriba el motivo")} disabled={guardando} className={claseBotonPrimario}>
                {guardando && <Loader2 size={15} className="animate-spin" />}
                Marcar
              </button>
            </div>
          </DialogPanel>
        </div>
      </Dialog>
    </div>
  )
}

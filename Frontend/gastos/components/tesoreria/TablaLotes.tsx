"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "react-toastify"
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react"
import { CheckCircle2, Loader2 } from "lucide-react"
import { aprobarLotes } from "@/actions/gastos/direccion"
import { formatoFecha, formatoMoneda } from "@/src/lib/formato"
import { ESTADOS_LOTE, type LoteListado } from "@/src/schemas/gastos"
import EstadoGasto from "../gastos/EstadoGasto"
import { claseBotonPrimario, claseBotonSecundario } from "../ui/estilos"
import ModalConfirmarLotes from "./ModalConfirmarLotes"

// Cuántos códigos de gasto se muestran por lote antes de resumir con "+N"
const GASTOS_VISIBLES = 3

// Tabla de lotes de pago. Con `confirmables` (Tesorería → Programados) los lotes aprobados por
// Dirección se pueden marcar y confirmar juntos con el mismo soporte del banco. Con `aprobables`
// (Dirección → Por aprobar) los lotes se marcan y se aprueban completos sin entrar a cada uno.
export default function TablaLotes({
  registros,
  estado,
  rutaDetalle,
  vacio,
  confirmables = false,
  aprobables = false
}: {
  registros: LoteListado[]
  estado: string
  rutaDetalle: string
  vacio: string
  confirmables?: boolean
  aprobables?: boolean
}) {
  const router = useRouter()
  const [seleccion, setSeleccion] = useState<number[]>([])
  const [confirmando, setConfirmando] = useState(false)
  const [aprobando, setAprobando] = useState(false)
  const [guardando, startGuardar] = useTransition()

  const variosEstados = estado.includes(",")
  // Los que se pueden marcar: aprobados (Tesorería confirma) o por aprobar (Dirección aprueba)
  const aprobados = confirmables ? registros.filter(l => l.estado === "APROBADO") : aprobables ? registros.filter(l => l.estado === "PROGRAMADO") : []
  const marcables = confirmables || aprobables
  const seleccionados = aprobados.filter(l => seleccion.includes(l.id))
  const todos = aprobados.length > 0 && seleccionados.length === aprobados.length
  const alternar = (id: number) => setSeleccion(actual => actual.includes(id) ? actual.filter(x => x !== id) : [...actual, id])

  const aprobar = () => startGuardar(async () => {
    const { aprobados: hechos, errores } = await aprobarLotes(seleccionados.map(l => l.id))
    if (hechos.length) toast.success(`${hechos.length} lote(s) aprobado(s)`)
    errores.forEach(e => toast.error(e, { autoClose: false }))
    setAprobando(false)
    setSeleccion([])
    router.refresh()
  })

  return (
    <div className="space-y-3">
      {confirmables && aprobados.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5">
          <p className="text-xs text-emerald-800">
            {seleccionados.length
              ? `${seleccionados.length} lote(s) seleccionado(s) · ${formatoMoneda(seleccionados.reduce((t, l) => t + Number(l.total), 0))}`
              : `${aprobados.length} lote(s) aprobado(s) por Dirección: márquelos para adjuntar el soporte del banco y confirmar el pago.`}
          </p>
          <button type="button" onClick={() => setConfirmando(true)} disabled={!seleccionados.length} className={claseBotonPrimario}>
            <CheckCircle2 size={15} />
            Confirmar pago
          </button>
        </div>
      )}

      {aprobables && aprobados.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5">
          <p className="text-xs text-emerald-800">
            {seleccionados.length
              ? `${seleccionados.length} lote(s) seleccionado(s) · ${formatoMoneda(seleccionados.reduce((t, l) => t + Number(l.total), 0))}`
              : "Seleccione los lotes que va a aprobar"}
          </p>
          <button type="button" onClick={() => setAprobando(true)} disabled={!seleccionados.length} className={claseBotonPrimario}>
            <CheckCircle2 size={15} />
            Aprobar seleccionados
          </button>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              {marcables && (
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={todos}
                    disabled={!aprobados.length}
                    onChange={() => setSeleccion(todos ? [] : aprobados.map(l => l.id))}
                    className="h-4 w-4 accent-emerald-600"
                    aria-label="Seleccionar todos"
                  />
                </th>
              )}
              <th className="px-4 py-3 font-semibold">Lote</th>
              {variosEstados && <th className="px-4 py-3 font-semibold">Estado</th>}
              <th className="px-4 py-3 font-semibold">Gastos</th>
              <th className="px-4 py-3 font-semibold">{estado === "PAGADO" ? "Fecha de pago" : "Fecha"}</th>
              <th className="px-4 py-3 font-semibold">Bolsa</th>
              <th className="px-4 py-3 font-semibold">Programado por</th>
              <th className="px-4 py-3 font-semibold text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {registros.map(lote => {
              const aprobado = aprobados.some(l => l.id === lote.id)
              return (
                <tr key={lote.id} className={`align-top ${seleccion.includes(lote.id) ? "bg-emerald-50/40" : "hover:bg-slate-50"}`}>
                  {marcables && (
                    <td className="px-4 py-3">
                      {aprobado && (
                        <input
                          type="checkbox"
                          checked={seleccion.includes(lote.id)}
                          onChange={() => alternar(lote.id)}
                          className="h-4 w-4 accent-emerald-600"
                          aria-label={`Seleccionar lote #${lote.id}`}
                        />
                      )}
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <Link href={`${rutaDetalle}/${lote.id}`} className="font-semibold text-emerald-700 hover:underline">#{lote.id}</Link>
                  </td>
                  {variosEstados && (
                    <td className="px-4 py-3"><EstadoGasto codigo={lote.estado} nombre={ESTADOS_LOTE[lote.estado] ?? lote.estado} /></td>
                  )}
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-x-2 gap-y-1">
                      {lote.gastos.slice(0, GASTOS_VISIBLES).map(gasto => (
                        <Link key={gasto.id} href={`/solicitudes/${gasto.id}`} className="text-emerald-700 hover:underline whitespace-nowrap">
                          {gasto.codigo}
                        </Link>
                      ))}
                      {lote.gastos.length > GASTOS_VISIBLES && (
                        <Link href={`${rutaDetalle}/${lote.id}`} className="text-slate-400 hover:text-slate-600 whitespace-nowrap">
                          +{lote.gastos.length - GASTOS_VISIBLES} más
                        </Link>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{formatoFecha(lote.fechaPago)}</td>
                  <td className="px-4 py-3 text-slate-600">{lote.bolsa.nombre}</td>
                  <td className="px-4 py-3 text-slate-600">{lote.creador?.nombreUsuario}</td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-800 whitespace-nowrap">{formatoMoneda(lote.total)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>

        {registros.length === 0 && <p className="py-14 text-center text-sm text-slate-400">{vacio}</p>}
      </div>

      <Dialog open={aprobando} onClose={() => !guardando && setAprobando(false)} className="relative z-50">
        <div className="fixed inset-0 bg-slate-900/30" aria-hidden="true" />
        <div className="fixed inset-0 flex items-center justify-center p-4">
          <DialogPanel className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <DialogTitle className="text-sm font-semibold text-slate-800">Aprobar {seleccionados.length} lote(s)</DialogTitle>
            <p className="mt-1 text-xs text-slate-500">
              Se aprueban todos sus gastos por {formatoMoneda(seleccionados.reduce((t, l) => t + Number(l.total), 0))}.
            </p>
            <ul className="mt-3 max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200 text-xs">
              {seleccionados.map(l => (
                <li key={l.id} className="flex justify-between gap-3 px-3 py-2">
                  <span className="font-semibold text-slate-700">#{l.id} <span className="font-normal text-slate-400">· {l.cantidadGastos} gasto(s) · {l.bolsa.nombre}</span></span>
                  <span className="text-slate-700">{formatoMoneda(l.total)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-5 flex justify-end gap-3">
              <button type="button" onClick={() => setAprobando(false)} disabled={guardando} className={claseBotonSecundario}>Cancelar</button>
              <button type="button" onClick={aprobar} disabled={guardando} className={claseBotonPrimario}>
                {guardando ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                Aprobar
              </button>
            </div>
          </DialogPanel>
        </div>
      </Dialog>

      {confirmando && (
        <ModalConfirmarLotes
          lotes={seleccionados}
          onCerrar={() => setConfirmando(false)}
          onConfirmados={() => { setSeleccion([]); router.refresh() }}
        />
      )}
    </div>
  )
}

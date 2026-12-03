"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "react-toastify"
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react"
import { Loader2, Undo2 } from "lucide-react"
import { solicitarReintegroGasto } from "@/actions/gastos-tramite-action"
import { formatoMoneda } from "@/src/ultis"

const claseInput = `
  w-full h-10 px-3 rounded-md border border-slate-200 bg-white
  text-xs text-slate-700 placeholder:text-slate-300 outline-none transition
  focus:border-sky-400 focus:ring-2 focus:ring-sky-100
`
const claseLabel = "block mb-1.5 text-xs font-medium text-slate-600"

// Reintegro de un gasto pagado cuyo trámite no se hizo (pedido del usuario, 2026-12-02): el valor
// propone lo que falta por reintegrar (lo pagado menos los reintegros que ya tiene) y el motivo es
// obligatorio. Queda pendiente en Nodex Gastos y le llega un correo a Legalización
export default function SolicitarReintegro({ tramiteId, gastoId, codigo, maximo }: {
  tramiteId: number
  gastoId: number
  codigo: string
  maximo: number
}) {
  const router = useRouter()
  const [abierto, setAbierto] = useState(false)
  const [valor, setValor] = useState(String(maximo))
  const [motivo, setMotivo] = useState("")
  const [guardando, startGuardar] = useTransition()

  const cerrar = () => {
    if (guardando) return
    setAbierto(false)
    setValor(String(maximo))
    setMotivo("")
  }

  const guardar = () => {
    const centavos = Math.round(Number(valor || 0) * 100)
    if (!(centavos > 0)) return toast.error("El valor del reintegro debe ser mayor a cero")
    if (centavos > Math.round(maximo * 100)) return toast.error(`El reintegro no puede superar ${formatoMoneda(maximo)}`)
    if (!motivo.trim()) return toast.error("Escriba el motivo del reintegro")

    startGuardar(async () => {
      const resultado = await solicitarReintegroGasto({ tramiteId, gastoId, valor: centavos / 100, motivo: motivo.trim() })
      if (!resultado.ok) return resultado.errores.forEach(e => toast.error(e))
      toast.success(`Reintegro de ${codigo} solicitado: Legalización recibe el aviso`)
      setAbierto(false)
      setMotivo("")
      router.refresh()
    })
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="inline-flex items-center gap-1 font-medium text-amber-700 hover:underline"
      >
        <Undo2 size={12} />
        Solicitar reintegro
      </button>

      <Dialog open={abierto} onClose={cerrar} className="relative z-50">
        <div className="fixed inset-0 bg-slate-900/30" aria-hidden="true" />
        <div className="fixed inset-0 flex items-center justify-center p-4">
          <DialogPanel className="w-full max-w-md rounded-xl bg-white shadow-xl">
            <div className="px-6 py-4 border-b border-slate-100">
              <DialogTitle className="text-sm font-semibold text-slate-800">Solicitar reintegro · {codigo}</DialogTitle>
            </div>

            <div className="space-y-4 px-6 py-5">
              <label className="block">
                <span className={claseLabel}>Valor <span className="text-red-400">*</span></span>
                <input type="number" min={0} step="0.01" value={valor} onChange={e => setValor(e.target.value)} className={claseInput} />
              </label>
              <label className="block">
                <span className={claseLabel}>Motivo <span className="text-red-400">*</span></span>
                <textarea
                  value={motivo}
                  onChange={e => setMotivo(e.target.value)}
                  maxLength={500}
                  rows={3}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white text-xs text-slate-700 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
                />
              </label>
            </div>

            <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-100">
              <button type="button" onClick={cerrar} disabled={guardando} className="h-10 px-4 rounded-md border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50">
                Cancelar
              </button>
              <button type="button" onClick={guardar} disabled={guardando} className="inline-flex items-center gap-2 h-10 px-4 rounded-md bg-sky-500 text-white text-xs font-semibold hover:bg-sky-600 disabled:opacity-50">
                {guardando && <Loader2 size={15} className="animate-spin" />}
                Solicitar reintegro
              </button>
            </div>
          </DialogPanel>
        </div>
      </Dialog>
    </>
  )
}

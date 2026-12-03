"use client"

import { useState, useTransition } from "react"
import { toast } from "react-toastify"
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react"
import { Loader2 } from "lucide-react"
import { registrarSaldoBanco } from "@/actions/gastos/cuentasBancarias"
import { formatoMoneda } from "@/src/lib/formato"
import type { CuentaBancaria } from "@/src/schemas/gastos"
import { claseBotonPrimario, claseBotonSecundario, claseInput, claseLabel, claseTextarea } from "../ui/estilos"
import ComparacionSaldos from "./ComparacionSaldos"

// Saldo que Tesorería ve en el banco: se compara al instante con lo que suman hoy las bolsas
export default function ModalRegistrarSaldo({ cuenta, onCerrar }: { cuenta: CuentaBancaria, onCerrar: () => void }) {
  const [valor, setValor] = useState("")
  const [observacion, setObservacion] = useState("")
  const [guardando, startGuardar] = useTransition()

  const numero = Number(valor)
  const valido = valor.trim() !== "" && Number.isFinite(numero)

  const guardar = () => {
    if (!valido) return toast.error("Escriba el saldo del banco")
    startGuardar(async () => {
      const resultado = await registrarSaldoBanco(cuenta.id, numero, observacion.trim() || null)
      if (!resultado.ok) return resultado.errores.forEach(error => toast.error(error))
      toast.success(`Saldo de ${cuenta.banco} ${cuenta.numero} registrado`)
      onCerrar()
    })
  }

  return (
    <Dialog open onClose={() => !guardando && onCerrar()} className="relative z-50">
      <div className="fixed inset-0 bg-slate-900/30" aria-hidden="true" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <DialogPanel className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
          <DialogTitle className="text-sm font-semibold text-slate-800">
            Registrar saldo · {cuenta.banco} {cuenta.numero}
          </DialogTitle>
          <p className="mt-1 text-xs text-slate-400">
            Las bolsas de esta cuenta suman hoy {formatoMoneda(cuenta.saldoBolsas)}.
          </p>

          <div className="mt-4 space-y-4">
            <label className="block">
              <span className={claseLabel}>Saldo en el banco <span className="text-red-400">*</span></span>
              <input type="number" step="0.01" value={valor} onChange={e => setValor(e.target.value)} className={claseInput} autoFocus />
            </label>
            <label className="block">
              <span className={claseLabel}>Observación</span>
              <textarea value={observacion} onChange={e => setObservacion(e.target.value)} rows={2} maxLength={1000} className={claseTextarea} />
            </label>
            {valido && <ComparacionSaldos saldoBanco={numero} saldoBolsas={Number(cuenta.saldoBolsas)} />}
          </div>

          <div className="mt-5 flex justify-end gap-3">
            <button type="button" onClick={onCerrar} disabled={guardando} className={claseBotonSecundario}>Cancelar</button>
            <button type="button" onClick={guardar} disabled={guardando || !valido} className={claseBotonPrimario}>
              {guardando && <Loader2 size={15} className="animate-spin" />}
              Registrar saldo
            </button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  )
}

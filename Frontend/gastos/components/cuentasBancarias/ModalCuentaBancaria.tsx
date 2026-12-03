"use client"

import { useState, useTransition } from "react"
import { toast } from "react-toastify"
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react"
import { Loader2, Search } from "lucide-react"
import { guardarCuentaBancaria } from "@/actions/gastos/cuentasBancarias"
import { formatoMoneda } from "@/src/lib/formato"
import { TIPOS_CUENTA_BANCARIA, type Bolsa, type CuentaBancaria } from "@/src/schemas/gastos"
import SelectBuscable from "../ui/SelectBuscable"
import { claseBotonPrimario, claseBotonSecundario, claseInput, claseLabel } from "../ui/estilos"

// Crear o editar una cuenta bancaria y elegir sus bolsas. Una bolsa está en una sola cuenta: si se
// marca una que está en otra, pasa a esta (se indica a cuál pertenece hoy)
export default function ModalCuentaBancaria({ cuenta, bolsas, bancos, cuentas, onCerrar }: {
  cuenta: CuentaBancaria | null
  bolsas: Bolsa[]
  bancos: { id: number, nombre: string }[]
  cuentas: CuentaBancaria[]
  onCerrar: () => void
}) {
  const [datos, setDatos] = useState({
    // Las cuentas creadas antes del catálogo sin banco igual: se busca por el nombre escrito
    bancoId: String(cuenta?.bancoId ?? bancos.find(b => b.nombre.toLowerCase() === cuenta?.banco.trim().toLowerCase())?.id ?? ""),
    numero: cuenta?.numero ?? "",
    tipoCuenta: cuenta?.tipoCuenta ?? "AHORROS",
    nombre: cuenta?.nombre ?? ""
  })
  const [elegidas, setElegidas] = useState<Set<number>>(() => new Set(cuenta?.bolsas.map(b => b.id) ?? []))
  const [filtro, setFiltro] = useState("")
  const [guardando, startGuardar] = useTransition()

  // De qué otra cuenta es cada bolsa hoy
  // Un banco desactivado en el catálogo sigue apareciendo en la cuenta que ya lo tiene
  const opcionesBanco = cuenta?.bancoId && !bancos.some(b => b.id === cuenta.bancoId)
    ? [...bancos, { id: cuenta.bancoId, nombre: cuenta.banco }]
    : bancos
  const cuentaDe = new Map(cuentas.filter(c => c.id !== cuenta?.id).flatMap(c => c.bolsas.map(b => [b.id, `${c.banco} ${c.numero}`] as const)))
  const visibles = bolsas.filter(b => b.nombre.toLowerCase().includes(filtro.trim().toLowerCase()))
  const suma = bolsas.filter(b => elegidas.has(b.id)).reduce((total, b) => total + Number(b.saldoActual), 0)

  const alternar = (id: number) => setElegidas(actual => {
    const nueva = new Set(actual)
    if (nueva.has(id)) nueva.delete(id)
    else nueva.add(id)
    return nueva
  })

  const guardar = () => {
    if (!datos.bancoId) return toast.error("Elija el banco")
    if (!datos.numero.trim()) return toast.error("Escriba el número de la cuenta")
    startGuardar(async () => {
      const resultado = await guardarCuentaBancaria({
        bancoId: Number(datos.bancoId),
        numero: datos.numero.trim(),
        tipoCuenta: datos.tipoCuenta,
        nombre: datos.nombre.trim() || null,
        bolsaIds: [...elegidas]
      }, cuenta?.id)
      if (!resultado.ok) return resultado.errores.forEach(error => toast.error(error))
      toast.success(cuenta ? "Cuenta bancaria actualizada" : "Cuenta bancaria creada")
      onCerrar()
    })
  }

  return (
    <Dialog open onClose={() => !guardando && onCerrar()} className="relative z-50">
      <div className="fixed inset-0 bg-slate-900/30" aria-hidden="true" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <DialogPanel className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-xl bg-white shadow-xl">
          <DialogTitle className="border-b border-slate-100 px-6 py-4 text-sm font-semibold text-slate-800">
            {cuenta ? `Editar ${cuenta.banco} ${cuenta.numero}` : "Nueva cuenta bancaria"}
          </DialogTitle>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className={claseLabel}>Banco <span className="text-red-400">*</span></span>
                <SelectBuscable value={datos.bancoId} onChange={e => setDatos(d => ({ ...d, bancoId: e.target.value }))} className={claseInput}>
                  <option value="">Elija el banco</option>
                  {opcionesBanco.map(b => <option key={b.id} value={b.id}>{b.nombre}</option>)}
                </SelectBuscable>
              </label>
              <label className="block">
                <span className={claseLabel}>Número de cuenta <span className="text-red-400">*</span></span>
                <input value={datos.numero} onChange={e => setDatos(d => ({ ...d, numero: e.target.value }))} maxLength={50} className={claseInput} />
              </label>
              <label className="block">
                <span className={claseLabel}>Tipo <span className="text-red-400">*</span></span>
                <select value={datos.tipoCuenta} onChange={e => setDatos(d => ({ ...d, tipoCuenta: e.target.value }))} className={claseInput}>
                  {TIPOS_CUENTA_BANCARIA.map(t => <option key={t.codigo} value={t.codigo}>{t.nombre}</option>)}
                </select>
              </label>
              <label className="block">
                <span className={claseLabel}>Nombre</span>
                <input value={datos.nombre} onChange={e => setDatos(d => ({ ...d, nombre: e.target.value }))} maxLength={150} placeholder="Ej: Recaudo" className={claseInput} />
              </label>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-slate-600">Bolsas ({elegidas.size}) · suman {formatoMoneda(suma)}</span>
                <div className="relative w-44">
                  <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-300" />
                  <input value={filtro} onChange={e => setFiltro(e.target.value)} placeholder="Buscar bolsa" className={`${claseInput} h-8 pl-7`} aria-label="Buscar bolsa" />
                </div>
              </div>
              <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200">
                {visibles.map(b => (
                  <li key={b.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-xs hover:bg-slate-50">
                      <input type="checkbox" checked={elegidas.has(b.id)} onChange={() => alternar(b.id)} className="h-4 w-4 accent-emerald-600" />
                      <span className="min-w-0 flex-1">
                        <span className={b.activo ? "font-medium text-slate-700" : "text-slate-400"}>{b.nombre}</span>
                        {cuentaDe.has(b.id) && <span className="ml-2 text-[11px] text-amber-700">hoy en {cuentaDe.get(b.id)}</span>}
                      </span>
                      <span className="text-slate-500">{formatoMoneda(b.saldoActual)}</span>
                    </label>
                  </li>
                ))}
                {visibles.length === 0 && <li className="py-6 text-center text-xs text-slate-400">No hay bolsas con ese nombre.</li>}
              </ul>
            </div>
          </div>

          <div className="flex justify-end gap-3 border-t border-slate-100 px-6 py-4">
            <button type="button" onClick={onCerrar} disabled={guardando} className={claseBotonSecundario}>Cancelar</button>
            <button type="button" onClick={guardar} disabled={guardando} className={claseBotonPrimario}>
              {guardando && <Loader2 size={15} className="animate-spin" />}
              Guardar
            </button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  )
}

"use client"

import { useState, useTransition } from "react"
import { toast } from "react-toastify"
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react"
import { FileCheck2, Loader2, Paperclip, Plus, X } from "lucide-react"
import clsx from "clsx"
import { legalizarGastoCaja } from "@/actions/gastos/cajaMenor"
import { formatoMoneda } from "@/src/lib/formato"
import type { GastoListado } from "@/src/schemas/gastos"
import { claseBotonPrimario, claseBotonSecundario, claseInput, claseLabel } from "../ui/estilos"
import SelectBuscable from "@/components/ui/SelectBuscable"

function Campo({ etiqueta, obligatorio = true, className, children }: { etiqueta: string, obligatorio?: boolean, className?: string, children: React.ReactNode }) {
  return (
    <label className={`block ${className ?? ""}`}>
      <span className={claseLabel}>{etiqueta} {obligatorio && <span className="text-red-400">*</span>}</span>
      {children}
    </label>
  )
}

const centavos = (valor: string | number | null) => Math.round(Number(valor || 0) * 100)

// Hasta 4 facturas por gasto, como en Legalización (pedido del usuario, 2026-12-02)
const MAXIMO_FACTURAS = 4

type Factura = { numeroFactura: string, fechaFactura: string, beneficiario: string, tipoIdentificacion: string, identificacion: string, valor: string }

// Tesorería legaliza un gasto pagado por caja: la factura que trajo quien recibió el efectivo,
// con su soporte. Si el gasto ya tiene soporte (cargue masivo o factura del gasto) no hay que volver
// a subirlo. Queda pendiente por reembolso.
export default function ModalLegalizarCaja({ gasto, onCerrar, onLegalizado }: {
  gasto: GastoListado
  onCerrar: () => void
  onLegalizado: () => void
}) {
  const entregado = Number(gasto.valorRealmentePagado ?? 0)
  const [datos, setDatos] = useState({
    placa: gasto.placa ?? "",
    matriculaInmobiliaria: gasto.matriculaInmobiliaria ?? "",
    quienLegaliza: "",
    observacion: ""
  })
  const [facturas, setFacturas] = useState<Factura[]>([{
    numeroFactura: "",
    fechaFactura: "",
    beneficiario: gasto.beneficiario.nombre,
    tipoIdentificacion: "NIT",
    identificacion: gasto.beneficiario.identificacion,
    valor: String(Number(gasto.valorRealmentePagado ?? gasto.valorSolicitadoPago))
  }])
  const [archivos, setArchivos] = useState<File[]>([])
  const [guardando, startGuardar] = useTransition()

  const cambiar = (campo: keyof typeof datos, valor: string) => setDatos(d => ({ ...d, [campo]: valor }))
  const cambiarFactura = (indice: number, campo: keyof Factura, valor: string) =>
    setFacturas(actuales => actuales.map((f, i) => (i === indice ? { ...f, [campo]: valor } : f)))

  // La nueva arranca con lo que falta para completar lo entregado y el beneficiario de la anterior
  const agregarFactura = () =>
    setFacturas(actuales => {
      const faltaC = centavos(entregado) - actuales.reduce((suma, f) => suma + centavos(f.valor), 0)
      const anterior = actuales[actuales.length - 1]
      return [...actuales, {
        numeroFactura: "",
        fechaFactura: anterior.fechaFactura,
        beneficiario: anterior.beneficiario,
        tipoIdentificacion: anterior.tipoIdentificacion,
        identificacion: anterior.identificacion,
        valor: faltaC > 0 ? String(faltaC / 100) : ""
      }]
    })

  const totalC = facturas.reduce((suma, f) => suma + centavos(f.valor), 0)
  const diferencia = (totalC - centavos(entregado)) / 100
  const yaTiene = gasto.soportesCaja ?? 0

  const legalizar = () => {
    const varias = facturas.length > 1
    const faltantes = [
      facturas.some(f => !f.numeroFactura.trim()) && (varias ? "el número de cada factura" : "el número de factura"),
      facturas.some(f => !f.fechaFactura) && (varias ? "la fecha de cada factura" : "la fecha de la factura"),
      facturas.some(f => !f.beneficiario.trim()) && "el beneficiario",
      facturas.some(f => !f.identificacion.trim()) && "la identificación",
      facturas.some(f => !(centavos(f.valor) > 0)) && (varias ? "el valor de cada factura" : "el valor del soporte"),
      !datos.quienLegaliza.trim() && "quién legaliza",
      archivos.length === 0 && yaTiene === 0 && "el soporte"
    ].filter(Boolean)
    if (faltantes.length) return toast.error(`Falta ${faltantes.join(", ")}`)
    const numeros = facturas.map(f => f.numeroFactura.trim().toUpperCase())
    if (new Set(numeros).size !== numeros.length) return toast.error("Hay un número de factura repetido")

    const formData = new FormData()
    formData.append("datos", JSON.stringify({
      facturas: facturas.map(f => ({ ...f, valor: centavos(f.valor) / 100 })),
      placa: datos.placa.trim() || null,
      matriculaInmobiliaria: datos.matriculaInmobiliaria.trim() || null,
      quienLegaliza: datos.quienLegaliza,
      observacion: datos.observacion.trim() || null
    }))
    archivos.forEach(a => formData.append("archivos", a))

    startGuardar(async () => {
      const resultado = await legalizarGastoCaja(gasto.id, formData)
      if (!resultado.ok) return resultado.errores.forEach(e => toast.error(e))
      toast.success(`${gasto.codigo} legalizado: queda pendiente por reembolso`)
      onLegalizado()
      onCerrar()
    })
  }

  return (
    <Dialog open onClose={() => !guardando && onCerrar()} className="relative z-50">
      <div className="fixed inset-0 bg-slate-900/30" aria-hidden="true" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <DialogPanel className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-xl bg-white shadow-xl">
          <div className="border-b border-slate-100 p-6 pb-4">
            <DialogTitle className="text-sm font-semibold text-slate-800">Legalizar {gasto.codigo}</DialogTitle>
            <p className="mt-1 text-xs text-slate-500">{gasto.conceptoPago} · entregado {formatoMoneda(entregado)}</p>
          </div>

          <div className="flex-1 overflow-y-auto p-6">
            <div className="space-y-3">
              {facturas.map((f, i) => (
                <div key={i} className={clsx("grid gap-4 sm:grid-cols-2 lg:grid-cols-3", facturas.length > 1 && "rounded-md border border-slate-200 p-3")}>
                  <Campo etiqueta={facturas.length > 1 ? `Factura ${i + 1}: número` : "Número de factura"}>
                    <input value={f.numeroFactura} onChange={e => cambiarFactura(i, "numeroFactura", e.target.value)} maxLength={50} className={claseInput} />
                  </Campo>
                  <Campo etiqueta="Fecha de factura">
                    <input type="date" value={f.fechaFactura} onChange={e => cambiarFactura(i, "fechaFactura", e.target.value)} className={claseInput} />
                  </Campo>
                  <Campo etiqueta={facturas.length > 1 ? "Valor" : "Valor del soporte"}>
                    <input type="number" min={0} step="0.01" value={f.valor} onChange={e => cambiarFactura(i, "valor", e.target.value)} className={claseInput} />
                  </Campo>
                  <Campo etiqueta="Beneficiario" className="sm:col-span-2 lg:col-span-1">
                    <input value={f.beneficiario} onChange={e => cambiarFactura(i, "beneficiario", e.target.value)} maxLength={200} className={claseInput} />
                  </Campo>
                  <Campo etiqueta="Tipo de documento">
                    <SelectBuscable value={f.tipoIdentificacion} onChange={e => cambiarFactura(i, "tipoIdentificacion", e.target.value)} className={claseInput}>
                      <option value="CC">CC</option>
                      <option value="NIT">NIT</option>
                    </SelectBuscable>
                  </Campo>
                  <div className="flex items-end gap-2">
                    <Campo etiqueta="Identificación" className="flex-1">
                      <input value={f.identificacion} onChange={e => cambiarFactura(i, "identificacion", e.target.value)} maxLength={30} className={claseInput} />
                    </Campo>
                    {facturas.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setFacturas(actuales => actuales.filter((_, k) => k !== i))}
                        className="inline-flex h-10 items-center gap-1 px-2 text-xs text-slate-400 hover:text-red-600"
                      >
                        <X size={14} />
                        Quitar
                      </button>
                    )}
                  </div>
                </div>
              ))}

              <div className="flex flex-wrap items-center justify-between gap-3">
                {facturas.length < MAXIMO_FACTURAS ? (
                  <button type="button" onClick={agregarFactura} className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline">
                    <Plus size={14} />
                    Agregar otra factura
                  </button>
                ) : <span />}
                <p className="text-xs text-slate-500">
                  {facturas.length > 1 && <>Total de las {facturas.length} facturas: <b className="text-slate-800">{formatoMoneda(totalC / 100)}</b></>}
                  {diferencia !== 0 && (
                    <span className={`ml-2 font-medium ${diferencia < 0 ? "text-emerald-700" : "text-amber-700"}`}>
                      {diferencia < 0 ? `Devuelve ${formatoMoneda(-diferencia)} a la caja` : `La caja paga ${formatoMoneda(diferencia)} más`}
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Campo etiqueta="Placa" obligatorio={false}>
                <input value={datos.placa} onChange={e => cambiar("placa", e.target.value.toUpperCase())} maxLength={100} className={claseInput} />
              </Campo>
              <Campo etiqueta="Matrícula inmobiliaria" obligatorio={false}>
                <input value={datos.matriculaInmobiliaria} onChange={e => cambiar("matriculaInmobiliaria", e.target.value)} maxLength={50} className={claseInput} />
              </Campo>
              <Campo etiqueta="Quién legaliza">
                <input value={datos.quienLegaliza} onChange={e => cambiar("quienLegaliza", e.target.value)} maxLength={150} placeholder="Nombre de quien trae la factura" className={claseInput} />
              </Campo>
              <Campo etiqueta="Observación" obligatorio={false} className="sm:col-span-2 lg:col-span-3">
                <input value={datos.observacion} onChange={e => cambiar("observacion", e.target.value)} maxLength={1000} className={claseInput} />
              </Campo>
            </div>

            <div className="mt-5">
              <span className={claseLabel}>Soporte {yaTiene === 0 && <span className="text-red-400">*</span>}</span>
              {yaTiene > 0 && <p className="mb-2 text-xs text-emerald-700">Ya tiene {yaTiene} soporte(s) cargado(s). Puede agregar otro si hace falta.</p>}
              <label className={`${claseBotonSecundario} cursor-pointer`}>
                <Paperclip size={15} />
                Seleccionar archivos
                <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png" className="sr-only" onChange={e => setArchivos(Array.from(e.target.files ?? []))} />
              </label>
              {archivos.length > 0 && <ul className="mt-2 space-y-1 text-xs text-slate-600">{archivos.map(a => <li key={a.name}>· {a.name}</li>)}</ul>}
            </div>
          </div>

          <div className="flex justify-end gap-3 border-t border-slate-100 p-6 pt-4">
            <button type="button" onClick={onCerrar} disabled={guardando} className={claseBotonSecundario}>Cancelar</button>
            <button type="button" onClick={legalizar} disabled={guardando} className={claseBotonPrimario}>
              {guardando ? <Loader2 size={15} className="animate-spin" /> : <FileCheck2 size={15} />}
              Legalizar
            </button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  )
}

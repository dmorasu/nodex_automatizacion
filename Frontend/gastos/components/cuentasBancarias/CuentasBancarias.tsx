"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import clsx from "clsx"
import { toast } from "react-toastify"
import { History, Landmark, Pencil, Plus, Power, Wallet } from "lucide-react"
import { guardarCuentaBancaria } from "@/actions/gastos/cuentasBancarias"
import { formatoFechaHoraColombia, formatoMoneda } from "@/src/lib/formato"
import { TIPOS_CUENTA_BANCARIA, type Bolsa, type CuentaBancaria } from "@/src/schemas/gastos"
import { claseBotonPrimario, claseBotonSecundario } from "../ui/estilos"
import ComparacionSaldos from "./ComparacionSaldos"
import ModalCuentaBancaria from "./ModalCuentaBancaria"
import ModalRegistrarSaldo from "./ModalRegistrarSaldo"

const nombreTipo = (codigo: string) => TIPOS_CUENTA_BANCARIA.find(t => t.codigo === codigo)?.nombre ?? codigo

// Cuentas bancarias con sus bolsas y la comparación del último saldo del banco con la suma de las
// bolsas en ese momento. Tesorería (`bolsas` presente) crea, edita y registra saldos; Contabilidad consulta
export default function CuentasBancarias({ cuentas, bolsas, bancos = [], rutaBase }: {
  cuentas: CuentaBancaria[]
  bolsas?: Bolsa[]
  bancos?: { id: number, nombre: string }[]
  rutaBase: string
}) {
  const editable = !!bolsas
  const [edicion, setEdicion] = useState<CuentaBancaria | "nueva" | null>(null)
  const [registrando, setRegistrando] = useState<CuentaBancaria | null>(null)
  const [cambiando, startCambiar] = useTransition()

  const alternarActiva = (cuenta: CuentaBancaria) => startCambiar(async () => {
    const resultado = await guardarCuentaBancaria({ activo: !cuenta.activo }, cuenta.id)
    if (!resultado.ok) return resultado.errores.forEach(error => toast.error(error))
    toast.success(cuenta.activo ? "Cuenta desactivada" : "Cuenta activada")
  })

  return (
    <div className="space-y-4">
      {editable && (
        <div className="flex justify-end">
          <button type="button" onClick={() => setEdicion("nueva")} className={claseBotonPrimario}>
            <Plus size={15} /> Nueva cuenta bancaria
          </button>
        </div>
      )}

      {cuentas.length === 0 && (
        <p className="rounded-xl border border-slate-200 bg-white py-14 text-center text-sm text-slate-400 shadow-sm">No hay cuentas bancarias.</p>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        {cuentas.map(cuenta => {
          const ultimo = cuenta.ultimoSaldo
          // Las bolsas se movieron después del último registro
          const bolsasCambiaron = ultimo && Math.abs(Number(ultimo.saldoBolsas) - Number(cuenta.saldoBolsas)) >= 1
          return (
            <section key={cuenta.id} className={clsx("rounded-xl border bg-white shadow-sm", cuenta.activo ? "border-slate-200" : "border-slate-200 opacity-60")}>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
                <div className="flex items-start gap-3">
                  <span className="rounded-lg bg-emerald-50 p-2 text-emerald-700"><Landmark size={18} /></span>
                  <div>
                    <h2 className="text-sm font-semibold text-slate-800">{cuenta.banco} · {cuenta.numero}</h2>
                    <p className="text-[11px] text-slate-500">
                      {nombreTipo(cuenta.tipoCuenta)}{cuenta.nombre && ` · ${cuenta.nombre}`}{!cuenta.activo && " · Inactiva"}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Link href={`${rutaBase}/${cuenta.id}`} className={`${claseBotonSecundario} h-8 px-3 text-[11px]`}>
                    <History size={14} /> Historial
                  </Link>
                  {editable && (
                    <>
                      <button type="button" onClick={() => setEdicion(cuenta)} className="p-2 text-slate-400 hover:text-emerald-600" aria-label="Editar cuenta">
                        <Pencil size={15} />
                      </button>
                      <button type="button" onClick={() => alternarActiva(cuenta)} disabled={cambiando} className="p-2 text-slate-400 hover:text-emerald-600" aria-label={cuenta.activo ? "Desactivar" : "Activar"} title={cuenta.activo ? "Desactivar" : "Activar"}>
                        <Power size={15} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="space-y-4 p-5">
                {/* Bolsas de la cuenta con su saldo de hoy */}
                <div className="flex flex-wrap gap-1.5">
                  {cuenta.bolsas.map(b => (
                    <span key={b.id} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px]">
                      <Wallet size={12} className="text-slate-400" />
                      <span className="font-medium text-slate-700">{b.nombre}</span>
                      <span className="text-slate-500">{formatoMoneda(b.saldoActual)}</span>
                    </span>
                  ))}
                  {cuenta.bolsas.length === 0 && <span className="text-xs text-slate-400">Sin bolsas</span>}
                </div>

                {ultimo ? (
                  <>
                    <ComparacionSaldos saldoBanco={Number(ultimo.saldoBanco)} saldoBolsas={Number(ultimo.saldoBolsas)} />
                    <p className="text-[11px] text-slate-500">
                      Saldo del {formatoFechaHoraColombia(ultimo.createdAt)}{ultimo.registrador && ` · ${ultimo.registrador.nombreUsuario}`}
                      {bolsasCambiaron && <> · las bolsas suman hoy <b className="text-slate-700">{formatoMoneda(cuenta.saldoBolsas)}</b></>}
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-slate-500">Bolsas: <b className="text-slate-800">{formatoMoneda(cuenta.saldoBolsas)}</b> · sin saldo del banco registrado</p>
                )}

                {editable && cuenta.activo && (
                  <button type="button" onClick={() => setRegistrando(cuenta)} disabled={!cuenta.bolsas.length} className={`${claseBotonSecundario} w-full`}>
                    <Plus size={15} /> Registrar saldo del banco
                  </button>
                )}
              </div>
            </section>
          )
        })}
      </div>

      {edicion && bolsas && (
        <ModalCuentaBancaria cuenta={edicion === "nueva" ? null : edicion} bolsas={bolsas} bancos={bancos} cuentas={cuentas} onCerrar={() => setEdicion(null)} />
      )}
      {registrando && <ModalRegistrarSaldo cuenta={registrando} onCerrar={() => setRegistrando(null)} />}
    </div>
  )
}

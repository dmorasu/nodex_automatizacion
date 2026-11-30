"use client"

import { useActionState, useEffect, useRef, useState } from "react"
import { useFormStatus } from "react-dom"
import { toast } from "react-toastify"
import clsx from "clsx"
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react"
import { Pencil, Plus, X } from "lucide-react"
import { guardarLinea } from "@/actions/administracion"
import { conservarCampos } from "@/src/lib/formularios"
import { NOMBRES_ESTADO_LINEA, NOMBRES_FLUJO_LINEA } from "@/src/auth/permisos"
import { ESTADOS_LINEA, FLUJOS_LINEA, type Catalogos, type EstadoLinea, type Linea } from "@/src/schemas"
import SelectBuscable from "@/components/ui/SelectBuscable"
import { ICONOS_LINEA } from "@/components/ui/iconosLinea"
import IconoLinea from "@/components/ui/IconoLinea"
import { claseBotonPrimario, claseBotonSecundario, claseInput, claseLabel } from "@/components/ui/estilos"

const COLOR_ESTADO: Record<EstadoLinea, string> = {
  ACTIVA: "bg-emerald-50 text-emerald-700 border-emerald-100",
  PROXIMAMENTE: "bg-amber-50 text-amber-700 border-amber-100",
  INACTIVA: "bg-slate-100 text-slate-500 border-slate-200"
}

type Props = { lineas: Linea[], catalogos: Catalogos, esAdministrador: boolean }

export default function TablaLineas({ lineas, catalogos, esAdministrador }: Props) {
  // null = cerrada; "nueva" = crear; una línea = editarla
  const [abierta, setAbierta] = useState<Linea | "nueva" | null>(null)

  return (
    <div className="space-y-4">
      {esAdministrador && (
        <div className="flex justify-end">
          <button type="button" onClick={() => setAbierta("nueva")} className={claseBotonPrimario}>
            <Plus size={15} />
            Nueva línea
          </button>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Orden</th>
              <th className="px-4 py-3">Línea</th>
              <th className="px-4 py-3">Estado</th>
              <th className="px-4 py-3">Operación</th>
              <th className="px-4 py-3">Banco</th>
              <th className="px-4 py-3 text-right">Perfiles</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lineas.map(linea => {
              return (
                <tr key={linea.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3 text-slate-500">{linea.orden}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <IconoLinea icono={linea.icono} size={16} className="shrink-0 text-cyan-500" />
                      <div>
                        <p className="font-semibold text-slate-700">{linea.nombre}</p>
                        <p className="text-[10px] text-slate-400">{linea.codigo} · {NOMBRES_FLUJO_LINEA[linea.flujo]}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={clsx("rounded-full border px-2 py-0.5 text-[10px] font-semibold", COLOR_ESTADO[linea.estado])}>
                      {NOMBRES_ESTADO_LINEA[linea.estado]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{linea.operacion?.nombreOperacion ?? "—"}</td>
                  <td className="px-4 py-3 text-slate-600">{linea.clienteEmpresarial?.nombre ?? "—"}</td>
                  <td className="px-4 py-3 text-right text-slate-600">{linea.totalPerfiles}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setAbierta(linea)}
                      className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 font-semibold text-cyan-600 hover:bg-cyan-50"
                    >
                      <Pencil size={13} />
                      Editar
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <Dialog open={abierta !== null} onClose={() => setAbierta(null)} className="relative z-50">
        <div className="fixed inset-0 bg-slate-900/30" aria-hidden="true" />
        <div className="fixed inset-0 flex items-center justify-center p-4">
          <DialogPanel className="w-full max-w-lg rounded-2xl bg-white shadow-xl">
            {abierta !== null && (
              <FormularioLinea
                key={abierta === "nueva" ? "nueva" : abierta.id}
                linea={abierta === "nueva" ? null : abierta}
                catalogos={catalogos}
                esAdministrador={esAdministrador}
                alTerminar={() => setAbierta(null)}
              />
            )}
          </DialogPanel>
        </div>
      </Dialog>
    </div>
  )
}

function BotonGuardar() {
  const { pending } = useFormStatus()
  return (
    <button type="submit" disabled={pending} className={claseBotonPrimario}>
      {pending ? "Guardando..." : "Guardar"}
    </button>
  )
}

type PropsFormulario = { linea: Linea | null, catalogos: Catalogos, esAdministrador: boolean, alTerminar: () => void }

function FormularioLinea({ linea, catalogos, esAdministrador, alTerminar }: PropsFormulario) {
  const [resultado, accion] = useActionState(guardarLinea.bind(null, linea?.id ?? null), null)

  // Cada resultado se avisa una sola vez (el efecto también corre si cambia alTerminar)
  const avisado = useRef<typeof resultado>(null)
  useEffect(() => {
    if (!resultado || avisado.current === resultado) return
    avisado.current = resultado
    if (resultado.ok) {
      toast.success(linea ? "Línea actualizada" : "Línea creada")
      alTerminar()
    } else {
      resultado.errores.forEach(error => toast.error(error))
    }
  }, [resultado, linea, alTerminar])

  return (
    <form action={accion} onReset={conservarCampos} className="p-6">
      <div className="mb-5 flex items-start justify-between">
        <DialogTitle className="text-base font-semibold text-slate-800">{linea ? linea.nombre : "Nueva línea"}</DialogTitle>
        <button type="button" onClick={alTerminar} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-50 hover:text-slate-600" aria-label="Cerrar">
          <X size={18} />
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {!linea && (
          <div className="sm:col-span-2">
            <label htmlFor="codigo" className={claseLabel}>Código</label>
            <input id="codigo" name="codigo" required placeholder="HIPOTECARIO" className={`${claseInput} uppercase`} />
          </div>
        )}

        <div className="sm:col-span-2">
          <label htmlFor="nombre" className={claseLabel}>Nombre</label>
          <input id="nombre" name="nombre" required defaultValue={linea?.nombre ?? ""} className={claseInput} />
        </div>

        <div>
          <label htmlFor="icono" className={claseLabel}>Ícono</label>
          <select id="icono" name="icono" defaultValue={linea?.icono ?? ""} className={claseInput}>
            <option value="">Genérico</option>
            {Object.keys(ICONOS_LINEA).map(icono => <option key={icono} value={icono}>{icono}</option>)}
          </select>
        </div>

        <div>
          <label htmlFor="flujo" className={claseLabel}>Flujo</label>
          <select id="flujo" name="flujo" defaultValue={linea?.flujo ?? "INMUEBLES"} className={claseInput}>
            {FLUJOS_LINEA.map(flujo => <option key={flujo} value={flujo}>{NOMBRES_FLUJO_LINEA[flujo]}</option>)}
          </select>
        </div>

        <div>
          <label htmlFor="orden" className={claseLabel}>Orden</label>
          <input id="orden" name="orden" type="number" min={0} max={999} defaultValue={linea?.orden ?? 0} className={claseInput} />
        </div>

        {/* Activar, poner en Próximamente o desactivar: solo el Administrador */}
        {esAdministrador && (
          <div className="sm:col-span-2">
            <label htmlFor="estado" className={claseLabel}>Estado</label>
            <select id="estado" name="estado" defaultValue={linea?.estado ?? "PROXIMAMENTE"} className={claseInput}>
              {ESTADOS_LINEA.map(estado => <option key={estado} value={estado}>{NOMBRES_ESTADO_LINEA[estado]}</option>)}
            </select>
          </div>
        )}

        <div className="sm:col-span-2">
          <label htmlFor="operacionId" className={claseLabel}>Operación</label>
          <SelectBuscable id="operacionId" name="operacionId" defaultValue={linea?.operacionId ?? ""} className={claseInput}>
            <option value="">Sin operación</option>
            {catalogos.operaciones.map(o => <option key={o.id} value={o.id}>{o.nombreOperacion}</option>)}
          </SelectBuscable>
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="clienteEmpresarialId" className={claseLabel}>Banco</label>
          <select id="clienteEmpresarialId" name="clienteEmpresarialId" defaultValue={linea?.clienteEmpresarialId ?? ""} className={claseInput}>
            <option value="">Sin banco</option>
            {catalogos.clientesEmpresariales.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </div>
      </div>

      <div className="mt-6 flex justify-end gap-2">
        <button type="button" onClick={alTerminar} className={claseBotonSecundario}>Cancelar</button>
        <BotonGuardar />
      </div>
    </form>
  )
}

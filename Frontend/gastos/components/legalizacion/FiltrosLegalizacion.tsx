import Link from "next/link"
import { Search } from "lucide-react"
import { obtenerBolsasActivas } from "@/src/lib/datosGastos"
import SelectBuscable from "@/components/ui/SelectBuscable"
import { claseBotonSecundario, claseInput } from "../ui/estilos"

// Filtros de las bandejas de Legalización (van en la URL, formulario GET)
// pagoDesde / pagoHasta: solo donde se muestran (`conFechas`)
export const FILTROS_LEGALIZACION = ["busqueda", "bolsaId", "codigoBpr", "placa", "matricula", "pagoDesde", "pagoHasta"] as const
export type FiltrosLegalizacion = Partial<Record<typeof FILTROS_LEGALIZACION[number], string>>

// Solo los filtros con valor, para sumarlos a la consulta del listado de gastos
export const filtrosActivos = (parametros: FiltrosLegalizacion) =>
  Object.fromEntries(FILTROS_LEGALIZACION.map(f => [f, parametros[f]?.trim()]).filter(([, v]) => v)) as Record<string, string>

const claseCampo = `${claseInput} h-9`

// `ocultos` conserva otros parámetros de la URL (ej: el grupo de Descargar documentos);
// `limpiar` es la ruta sin filtros
export default async function FiltrosLegalizacion({ valores, ocultos = {}, limpiar, conFechas = false }: {
  valores: FiltrosLegalizacion
  ocultos?: Record<string, string | undefined>
  limpiar: string
  // Rango de la fecha de pago (Contabilidad y Descargar documentos, 2026-12-02)
  conFechas?: boolean
}) {
  const bolsas = await obtenerBolsasActivas()
  const hayFiltros = Object.keys(filtrosActivos(valores)).length > 0

  return (
    <form className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-6">
      {Object.entries(ocultos).filter(([, v]) => v).map(([nombre, v]) => (
        <input key={nombre} type="hidden" name={nombre} value={v} />
      ))}
      <div className="relative sm:col-span-2 lg:col-span-6">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" />
        <input name="busqueda" defaultValue={valores.busqueda} placeholder="Código, concepto, factura, beneficiario o N° de trámite" className={`${claseCampo} pl-9`} aria-label="Buscar" />
      </div>
      <SelectBuscable name="bolsaId" defaultValue={valores.bolsaId ?? ""} className={claseCampo} aria-label="Bolsa">
        <option value="">Todas las bolsas</option>
        {bolsas.map(b => <option key={b.id} value={b.id}>{b.nombre}</option>)}
      </SelectBuscable>
      <input name="codigoBpr" defaultValue={valores.codigoBpr} placeholder="Código BPR/FTF" className={claseCampo} aria-label="Código BPR/FTF" />
      <input name="placa" defaultValue={valores.placa} placeholder="Placa" className={claseCampo} aria-label="Placa" />
      <input name="matricula" defaultValue={valores.matricula} placeholder="Matrícula inmobiliaria" className={claseCampo} aria-label="Matrícula inmobiliaria" />
      {conFechas && (
        <>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-slate-500">Pagado desde</span>
            <input type="date" name="pagoDesde" defaultValue={valores.pagoDesde} className={claseCampo} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-slate-500">Pagado hasta</span>
            <input type="date" name="pagoHasta" defaultValue={valores.pagoHasta} className={claseCampo} />
          </label>
        </>
      )}
      <div className={`flex items-end gap-2 sm:col-span-2 ${conFechas ? "lg:col-span-6 lg:justify-end" : "lg:col-span-2"}`}>
        <button type="submit" className={`${claseBotonSecundario} h-9 flex-1`}>Filtrar</button>
        {hayFiltros && <Link href={limpiar} className={`${claseBotonSecundario} h-9`}>Limpiar</Link>}
      </div>
    </form>
  )
}

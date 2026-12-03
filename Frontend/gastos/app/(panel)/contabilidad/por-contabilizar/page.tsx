import Link from "next/link"
import clsx from "clsx"
import { FileSpreadsheet, X } from "lucide-react"
import { obtenerCuentas, type FiltrosCuentas } from "@/src/lib/datosLegalizacion"
import { obtenerBolsasActivas } from "@/src/lib/datosGastos"
import { TIPOS_CUENTA_COBRO } from "@/src/schemas/gastos"
import BandejaContabilizar from "@/components/contabilidad/BandejaContabilizar"
import Paginacion from "@/components/ui/Paginacion"
import SelectBuscable from "@/components/ui/SelectBuscable"
import { claseBotonSecundario, claseInput } from "@/components/ui/estilos"

const TAMANO = 50

// Vistas (pedido del usuario, 2026-12-02): los borradores se quedaban en lo pendiente sin que
// Contabilidad pudiera terminarlos y lo contabilizado no se podía consultar.
//  · Por contabilizar: legalizadas sin contabilizar
//  · Borradores: Legalización aún las arma; se pueden contabilizar desde ya (quedan Contabilizadas
//    al legalizarlas, decisión del 2026-11-11)
//  · Contabilizadas: con documento contable (también los borradores contabilizados)
const VISTAS = [
  { codigo: "pendientes", nombre: "Por contabilizar", filtros: { estado: "LEGALIZADA", porContabilizar: "si" } },
  { codigo: "borradores", nombre: "Borradores", filtros: { estado: "BORRADOR", porContabilizar: "si" } },
  { codigo: "contabilizadas", nombre: "Contabilizadas", filtros: { contabilizada: "si" } }
] as const

const CAMPOS = ["busqueda", "tipo", "bolsaId", "desde", "hasta"] as const
type Filtros = Partial<Record<typeof CAMPOS[number], string>>

export default async function PorContabilizarPage(props: { searchParams: Promise<Filtros & { vista?: string, pagina?: string }> }) {
  const searchParams = await props.searchParams
  const vista = VISTAS.find(v => v.codigo === searchParams.vista) ?? VISTAS[0]
  const pagina = Math.max(1, Number(searchParams.pagina) || 1)
  const filtros: Filtros = Object.fromEntries(CAMPOS.map(c => [c, searchParams[c]?.trim()]).filter(([, v]) => v))
  const hayFiltros = Object.keys(filtros).length > 0

  const [{ total, tamano, registros }, bolsas] = await Promise.all([
    obtenerCuentas({ ...vista.filtros, ...filtros, pagina, tamano: TAMANO } as FiltrosCuentas),
    obtenerBolsasActivas()
  ])

  const url = (cambios: Record<string, string | number>) => {
    const parametros = new URLSearchParams(Object.entries({ vista: vista.codigo, ...filtros, ...cambios }).filter(([, v]) => v) as [string, string][])
    return `/contabilidad/por-contabilizar?${parametros}`
  }
  const excel = new URLSearchParams(Object.entries({ ...vista.filtros, ...filtros }).filter(([, v]) => v) as [string, string][])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {VISTAS.map(v => (
          <Link
            key={v.codigo}
            href={url({ vista: v.codigo, pagina: "" })}
            className={clsx("rounded-full border px-3 py-1 text-xs font-semibold", vista.codigo === v.codigo ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-slate-200 text-slate-500 hover:bg-slate-50")}
          >
            {v.nombre}
          </Link>
        ))}
        {total > 0 && (
          <a href={`/descargas/cuentas-cobro?${excel}`} className={`${claseBotonSecundario} ml-auto h-8 text-[11px]`}>
            <FileSpreadsheet size={14} /> Descargar Excel
          </a>
        )}
      </div>

      <form className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="vista" value={vista.codigo} />
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-slate-500">Cuenta o gasto</span>
          <input name="busqueda" defaultValue={filtros.busqueda} placeholder="N.º de cuenta o código del gasto" className={`${claseInput} w-56`} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-slate-500">Tipo</span>
          <SelectBuscable name="tipo" defaultValue={filtros.tipo ?? ""} className={`${claseInput} w-56`}>
            <option value="">Todos</option>
            {TIPOS_CUENTA_COBRO.map(t => <option key={t.codigo} value={t.codigo}>{t.nombre}</option>)}
          </SelectBuscable>
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-slate-500">Bolsa</span>
          <SelectBuscable name="bolsaId" defaultValue={filtros.bolsaId ?? ""} className={`${claseInput} w-44`}>
            <option value="">Todas</option>
            {bolsas.map(b => <option key={b.id} value={b.id}>{b.nombre}</option>)}
          </SelectBuscable>
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-slate-500">Radicación desde</span>
          <input type="date" name="desde" defaultValue={filtros.desde} className={claseInput} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-slate-500">Hasta</span>
          <input type="date" name="hasta" defaultValue={filtros.hasta} className={claseInput} />
        </label>
        <button type="submit" className={claseBotonSecundario}>Filtrar</button>
        {hayFiltros && (
          <Link href={`/contabilidad/por-contabilizar?vista=${vista.codigo}`} className="inline-flex h-10 items-center gap-1 px-2 text-xs text-slate-500 hover:text-slate-700">
            <X size={14} /> Limpiar
          </Link>
        )}
      </form>

      <p className="text-xs text-slate-500">{total} cuenta(s)</p>

      <BandejaContabilizar
        cuentas={registros}
        contabilizadas={vista.codigo === "contabilizadas"}
        vacio={hayFiltros
          ? "No hay cuentas de cobro con estos filtros."
          : vista.codigo === "contabilizadas" ? "Aún no hay cuentas contabilizadas." : vista.codigo === "borradores" ? "No hay borradores." : "No hay cuentas de cobro pendientes de contabilizar."}
      />

      <Paginacion pagina={pagina} total={total} tamano={tamano} url={p => url({ pagina: p })} />
    </div>
  )
}

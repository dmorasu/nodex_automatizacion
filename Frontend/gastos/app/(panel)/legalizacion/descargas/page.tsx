import Link from "next/link"
import { fetchApi } from "@/src/lib/api"
import { ListadoGastosSchema } from "@/src/schemas/gastos"
import BandejaDescargaDocumentos from "@/components/legalizacion/BandejaDescargaDocumentos"
import ExportarExcel from "@/components/gastos/ExportarExcel"
import Paginacion from "@/components/ui/Paginacion"
import FiltrosLegalizacion, { filtrosActivos, type FiltrosLegalizacion as Filtros } from "@/components/legalizacion/FiltrosLegalizacion"

const TAMANO = 100
const RUTA = "/legalizacion/descargas"

// Grupos de gastos reembolsables (ya pagados) para descargar sus documentos
const GRUPOS = [
  { codigo: "", nombre: "Todos los pagados", filtros: { pagados: "si" } },
  { codigo: "sin-factura", nombre: "Sin factura", filtros: { estado: "PAGADO" } },
  { codigo: "facturados", nombre: "Con factura", filtros: { estado: "FACTURADO" } },
  { codigo: "en-cuenta", nombre: "En cuenta de cobro", filtros: { estado: "EN_CUENTA_COBRO" } },
  { codigo: "legalizados", nombre: "Legalizados", filtros: { estado: "LEGALIZADO" } }
] as const

// Seleccione los gastos y descargue todos sus documentos en un ZIP, sin carpetas (las operaciones
// con descarga de pago unificada bajan un solo PDF de pago por gasto)
// Paginada (2026-12-02): antes se veían solo 100 y se bajaban 50; ahora "Seleccionar los N" trae
// todos los de la consulta (hasta 1000) y se bajan en varios ZIP
export default async function DescargasPage(props: { searchParams: Promise<Filtros & { grupo?: string, pagina?: string }> }) {
  const searchParams = await props.searchParams
  const grupo = GRUPOS.find(g => g.codigo === (searchParams.grupo ?? "")) ?? GRUPOS[0]
  const filtros = filtrosActivos(searchParams)
  const pagina = Math.max(1, Number(searchParams.pagina) || 1)

  const base = new URLSearchParams({ alcance: "todos", reembolsable: "si", ...grupo.filtros, ...filtros })
  const consulta = new URLSearchParams({ ...Object.fromEntries(base), pagina: String(pagina), tamano: String(TAMANO) })
  const { total, registros } = ListadoGastosSchema.parse(await (await fetchApi(`/gastos/solicitudes?${consulta}`)).json())

  return (
    <div className="space-y-4">

      <div className="flex flex-wrap gap-2 text-xs">
        {GRUPOS.map(g => {
          // Al cambiar de grupo se conservan los filtros
          const parametros = new URLSearchParams(Object.entries({ grupo: g.codigo, ...filtros }).filter(([, v]) => v) as [string, string][])
          return (
            <Link
              key={g.codigo}
              href={`/legalizacion/descargas?${parametros}`}
              className={`rounded-full border px-3 py-1 font-semibold ${grupo.codigo === g.codigo ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}
            >
              {g.nombre}
            </Link>
          )
        })}
      </div>

      <FiltrosLegalizacion valores={searchParams} ocultos={{ grupo: grupo.codigo }} conFechas limpiar={grupo.codigo ? `/legalizacion/descargas?grupo=${grupo.codigo}` : "/legalizacion/descargas"} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">{total} gasto(s)</p>
        {total > 0 && <ExportarExcel consulta={consulta} archivo="legalizacion-documentos" />}
      </div>

      <BandejaDescargaDocumentos gastos={registros} todasLasPaginas={{ total, consulta: base.toString() }} />

      <Paginacion pagina={pagina} total={total} tamano={TAMANO} url={p => `${RUTA}?${new URLSearchParams(Object.entries({ grupo: grupo.codigo, ...filtros, pagina: String(p) }).filter(([, v]) => v) as [string, string][])}`} />
    </div>
  )
}

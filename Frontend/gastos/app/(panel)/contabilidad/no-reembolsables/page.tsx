import Link from "next/link"
import { fetchApi } from "@/src/lib/api"
import { formatoFecha, formatoMoneda } from "@/src/lib/formato"
import { ListadoGastosSchema } from "@/src/schemas/gastos"
import BandejaContabilizarGastos from "@/components/contabilidad/BandejaContabilizarGastos"
import ExportarExcel from "@/components/gastos/ExportarExcel"
import BandejaSoportes from "@/components/legalizacion/BandejaSoportes"
import TablaGastosPorFacturar from "@/components/legalizacion/TablaGastosPorFacturar"
import FiltrosLegalizacion, { filtrosActivos, type FiltrosLegalizacion as Filtros } from "@/components/legalizacion/FiltrosLegalizacion"
import Buscador from "@/components/ui/Buscador"
import Paginacion from "@/components/ui/Paginacion"

const TAMANO = 100

// "Contabilizados" (2026-12-02): lo ya contabilizado se consulta aparte y no se queda en lo pendiente
const VISTAS = [
  { codigo: "sin-factura", nombre: "Sin factura" },
  { codigo: "soportes", nombre: "Soportes del tramitador" },
  { codigo: "por-contabilizar", nombre: "Por contabilizar" },
  { codigo: "contabilizados", nombre: "Contabilizados" }
] as const

type Parametros = Filtros & { vista?: string, estado?: string, pagina?: string }

// Gastos NO reembolsables: los asume la bolsa y no pasan por Legalización.
// Contabilidad registra su factura (o aprueba la que sube el tramitador) y los contabiliza.
export default async function NoReembolsablesPage(props: { searchParams: Promise<Parametros> }) {
  const searchParams = await props.searchParams
  const vista = VISTAS.some(v => v.codigo === searchParams.vista) ? searchParams.vista! : "sin-factura"
  const pagina = Math.max(1, Number(searchParams.pagina) || 1)

  return (
    <div className="space-y-4">

      <div className="flex flex-wrap gap-2 text-xs">
        {VISTAS.map(v => (
          <Link
            key={v.codigo}
            href={`/contabilidad/no-reembolsables?vista=${v.codigo}`}
            className={`rounded-full border px-3 py-1 font-semibold ${vista === v.codigo ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}
          >
            {v.nombre}
          </Link>
        ))}
      </div>

      {vista === "sin-factura" && (
        <>
          <Buscador valor={searchParams.busqueda} ocultos={{ vista }} />
          <TablaGastosPorFacturar
            filtros={{ reembolsable: "no" }}
            busqueda={searchParams.busqueda}
            vacio="No hay gastos no reembolsables pagados sin factura."
            archivo="contabilidad-no-reembolsables-sin-factura"
            conCreacion
            avisoSoporte
          />
        </>
      )}

      {vista === "soportes" && (
        <BandejaSoportes
          estado={searchParams.estado}
          reembolsable="no"
          urlEstado={estado => `/contabilidad/no-reembolsables?vista=soportes&estado=${estado}`}
        />
      )}

      {(vista === "por-contabilizar" || vista === "contabilizados") && (
        <Contabilizacion vista={vista} filtros={searchParams} pagina={pagina} />
      )}
    </div>
  )
}

// Por contabilizar: legalizados con su factura (los que quedaron en una cuenta de cobro se
// contabilizan con su cuenta). Contabilizados: con su documento contable
async function Contabilizacion({ vista, filtros, pagina }: { vista: "por-contabilizar" | "contabilizados", filtros: Filtros, pagina: number }) {
  const activos = filtrosActivos(filtros)
  const base = {
    alcance: "todos",
    estado: vista === "por-contabilizar" ? "LEGALIZADO" : "CONTABILIZADO",
    reembolsable: "no",
    sinCuentaCobro: "si",
    ...activos
  }
  const consulta = new URLSearchParams({ ...base, pagina: String(pagina), tamano: String(TAMANO) })
  const { total, registros } = ListadoGastosSchema.parse(await (await fetchApi(`/gastos/solicitudes?${consulta}`)).json())
  const url = (p: number) => `/contabilidad/no-reembolsables?${new URLSearchParams({ vista, ...activos, pagina: String(p) })}`
  const hayFiltros = Object.keys(activos).length > 0

  return (
    <div className="space-y-3">
      <FiltrosLegalizacion valores={filtros} ocultos={{ vista }} limpiar={`/contabilidad/no-reembolsables?vista=${vista}`} conFechas />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">{total} gasto(s)</p>
        {total > 0 && <ExportarExcel consulta={new URLSearchParams(base)} archivo={vista === "por-contabilizar" ? "contabilidad-por-contabilizar" : "contabilidad-contabilizados"} />}
      </div>

      {vista === "por-contabilizar" ? (
        <BandejaContabilizarGastos
          gastos={registros}
          todasLasPaginas={{ total, consulta: new URLSearchParams(base).toString() }}
          vacio={hayFiltros ? "No hay gastos con estos filtros." : "No hay gastos no reembolsables pendientes de contabilizar."}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Gasto</th>
                <th className="px-4 py-3 font-semibold">Beneficiario</th>
                <th className="px-4 py-3 font-semibold">Bolsa</th>
                <th className="px-4 py-3 font-semibold">Fecha de pago</th>
                <th className="px-4 py-3 font-semibold">Factura</th>
                <th className="px-4 py-3 font-semibold text-right">Valor factura</th>
                <th className="px-4 py-3 font-semibold">Documento contable</th>
                <th className="px-4 py-3 font-semibold">Contabilizado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {registros.map(g => (
                <tr key={g.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <Link href={`/solicitudes/${g.id}`} className="font-semibold text-emerald-700 hover:underline">{g.codigo}</Link>
                    <p className="text-[11px] text-slate-400">{g.conceptoPago}</p>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{g.beneficiario.nombre}</td>
                  <td className="px-4 py-3 text-slate-600">{g.bolsa?.nombre ?? "—"}</td>
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{formatoFecha(g.fechaPago)}</td>
                  <td className="px-4 py-3 text-slate-600">{g.factura?.numeroFactura ?? "—"}</td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-800 whitespace-nowrap">{formatoMoneda(g.factura?.valorFactura)}</td>
                  <td className="px-4 py-3 font-medium text-slate-700">{g.documentoContable ?? "—"}</td>
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{formatoFecha(g.fechaContabilizacion ?? null)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {registros.length === 0 && (
            <p className="py-14 text-center text-sm text-slate-400">{hayFiltros ? "No hay gastos con estos filtros." : "Aún no hay gastos no reembolsables contabilizados."}</p>
          )}
        </div>
      )}

      <Paginacion pagina={pagina} total={total} tamano={TAMANO} url={url} />
    </div>
  )
}

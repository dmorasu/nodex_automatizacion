import PaginaEstadoBolsas, { type FiltrosEstadoBolsas } from "@/components/tablero/PaginaEstadoBolsas"

export default async function EstadoBolsasPage(props: { searchParams: Promise<FiltrosEstadoBolsas> }) {
  const searchParams = await props.searchParams
  return <PaginaEstadoBolsas ruta="/contabilidad/estado-bolsas" rutaPagadoTramitador="/contabilidad/reintegros-tramitador" filtros={searchParams} />
}

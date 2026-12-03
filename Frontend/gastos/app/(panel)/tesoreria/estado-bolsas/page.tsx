import { TESORERIA_OPERATIVA } from "@/src/auth/permisos"
import { requiereAcceso } from "@/src/auth/dal"
import PaginaEstadoBolsas, { type FiltrosEstadoBolsas } from "@/components/tablero/PaginaEstadoBolsas"

export default async function EstadoBolsasPage(props: { searchParams: Promise<FiltrosEstadoBolsas> }) {
  const searchParams = await props.searchParams
  // Tesorería y Analista de Tesorería, como Pagado por tramitador
  await requiereAcceso(TESORERIA_OPERATIVA)
  return <PaginaEstadoBolsas ruta="/tesoreria/estado-bolsas" rutaPagadoTramitador="/tesoreria/reintegros-tramitador" filtros={searchParams} />
}

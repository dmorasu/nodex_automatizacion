import { requiereAcceso } from "@/src/auth/dal"
import { ROLES } from "@/src/auth/permisos"
import PaginaHistorial from "@/components/cuentasBancarias/PaginaHistorial"

export default async function HistorialCuentaBancariaPage(props: { params: Promise<{ id: string }>, searchParams: Promise<{ desde?: string, hasta?: string }> }) {
  await requiereAcceso([ROLES.TESORERIA])
  const [params, searchParams] = await Promise.all([props.params, props.searchParams])
  return <PaginaHistorial id={Number(params.id)} rutaBase="/tesoreria/cuentas-bancarias" desde={searchParams.desde} hasta={searchParams.hasta} />
}

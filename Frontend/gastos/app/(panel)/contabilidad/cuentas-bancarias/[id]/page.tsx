import PaginaHistorial from "@/components/cuentasBancarias/PaginaHistorial"

export default async function HistorialCuentaBancariaContabilidadPage(props: { params: Promise<{ id: string }>, searchParams: Promise<{ desde?: string, hasta?: string }> }) {
  const [params, searchParams] = await Promise.all([props.params, props.searchParams])
  return <PaginaHistorial id={Number(params.id)} rutaBase="/contabilidad/cuentas-bancarias" desde={searchParams.desde} hasta={searchParams.hasta} />
}

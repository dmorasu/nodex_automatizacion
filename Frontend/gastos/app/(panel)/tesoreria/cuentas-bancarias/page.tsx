import { requiereAcceso } from "@/src/auth/dal"
import { ROLES } from "@/src/auth/permisos"
import { obtenerBolsas } from "@/src/lib/datosTesoreria"
import { obtenerCuentasBancarias } from "@/src/lib/datosCuentasBancarias"
import { obtenerCatalogos } from "@/src/lib/datosGastos"
import CuentasBancarias from "@/components/cuentasBancarias/CuentasBancarias"

// Cuentas bancarias de las bolsas: Tesorería las administra y registra el saldo del banco
export default async function CuentasBancariasPage() {
  await requiereAcceso([ROLES.TESORERIA])
  const [cuentas, bolsas, catalogos] = await Promise.all([obtenerCuentasBancarias(), obtenerBolsas(), obtenerCatalogos()])
  return <CuentasBancarias cuentas={cuentas} bolsas={bolsas} bancos={catalogos.bancos} rutaBase="/tesoreria/cuentas-bancarias" />
}

import { obtenerCuentasBancarias } from "@/src/lib/datosCuentasBancarias"
import CuentasBancarias from "@/components/cuentasBancarias/CuentasBancarias"

// Contabilidad consulta las cuentas bancarias (las administra Tesorería)
export default async function CuentasBancariasContabilidadPage() {
  const cuentas = await obtenerCuentasBancarias()
  return <CuentasBancarias cuentas={cuentas} rutaBase="/contabilidad/cuentas-bancarias" />
}

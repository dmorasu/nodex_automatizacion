import { requiereAcceso } from "@/src/auth/dal"
import { ROLES, TESORERIA_OPERATIVA, tieneAcceso } from "@/src/auth/permisos"
import PestanasAgrupadas from "@/components/ui/PestanasAgrupadas"

// Tesorería general paga todo menos las compras de certificados; Tesorería - Certificados
// paga solo esas (CTL, Cámara de Comercio y RUNT); la Auxiliar de Tesorería - Caja menor solo maneja
// su caja. Cada uno ve sus pestañas.
export default async function TesoreriaLayout({ children }: { children: React.ReactNode }) {
  const sesion = await requiereAcceso([...TESORERIA_OPERATIVA, ROLES.TESORERIA_CERTIFICADOS, ROLES.AUXILIAR_TESORERIA_CAJA])
  const general = tieneAcceso(sesion.roles, TESORERIA_OPERATIVA)
  // Bolsas: solo Tesorería (el Analista de Tesorería no); Pagado por tramitador: los dos
  const administraBolsas = tieneAcceso(sesion.roles, [ROLES.TESORERIA])
  const certificados = tieneAcceso(sesion.roles, [ROLES.TESORERIA_CERTIFICADOS, ROLES.ANALISTA_TESORERIA])
  const caja = general || sesion.roles.includes(ROLES.AUXILIAR_TESORERIA_CAJA)
  const pagos = general || certificados

  // Agrupadas en dos niveles (eran doce en una sola fila y quedaban muy estrechas)
  const grupos = [
    {
      nombre: "Pagos",
      pestanas: [
        ...(general ? [{ href: "/tesoreria", nombre: "Por pagar" }] : []),
        ...(certificados ? [{ href: "/tesoreria/certificados", nombre: "Certificados (CTL, Cámara y RUNT)" }] : []),
        ...(general ? [{ href: "/tesoreria/anticipos", nombre: "Gastos de anticipos" }] : []),
        ...(caja ? [{ href: "/tesoreria/caja-menor", nombre: "Caja menor" }] : []),
        ...(general ? [{ href: "/tesoreria/programados", nombre: "Programados" }] : []),
        ...(pagos ? [{ href: "/tesoreria/lotes", nombre: "Pagos realizados" }] : [])
      ]
    },
    {
      nombre: "Bolsas y bancos",
      pestanas: [
        ...(administraBolsas ? [{ href: "/tesoreria/bolsas", nombre: "Bolsas" }] : []),
        ...(administraBolsas ? [{ href: "/tesoreria/cuentas-bancarias", nombre: "Cuentas bancarias" }] : []),
        ...(general ? [{ href: "/tesoreria/estado-bolsas", nombre: "Estado de las bolsas" }] : [])
      ]
    },
    {
      nombre: "Consultas",
      pestanas: [
        ...(general ? [{ href: "/tesoreria/cuentas", nombre: "Cuentas de cobro" }] : []),
        ...(general ? [{ href: "/tesoreria/cuentas-tramitadores", nombre: "Cuentas de tramitadores" }] : []),
        ...(general ? [{ href: "/tesoreria/reintegros-tramitador", nombre: "Pagado por tramitador" }] : [])
      ]
    }
  ]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-800">Tesorería</h1>
      </div>

      <PestanasAgrupadas grupos={grupos} />

      {children}
    </div>
  )
}

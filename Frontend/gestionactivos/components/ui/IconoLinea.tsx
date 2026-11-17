import { Layers } from "lucide-react"
import { ICONOS_LINEA } from "./iconosLinea"

// Ícono de la línea según su nombre guardado (activos_lineas.icono); sin ícono, uno genérico
export default function IconoLinea({ icono, size, className }: { icono: string | null, size?: number, className?: string }) {
  const Icono = (icono && ICONOS_LINEA[icono]) || Layers
  return <Icono size={size} className={className} />
}

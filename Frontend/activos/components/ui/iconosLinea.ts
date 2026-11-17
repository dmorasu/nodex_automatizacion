import { Building2, Car, FileSignature, HandCoins, Home, Landmark, Store, Truck, type LucideIcon } from "lucide-react"

// Ícono de cada línea: la línea guarda el nombre (activos_lineas.icono), aquí se traduce
export const ICONOS_LINEA: Record<string, LucideIcon> = {
  building: Building2,
  car: Car,
  "hand-coins": HandCoins,
  store: Store,
  home: Home,
  truck: Truck,
  "file-signature": FileSignature,
  landmark: Landmark
}

// Colores de las tarjetas, en orden de la línea. Las clases van completas (Tailwind solo genera
// las que lee literalmente); la primera es el turquesa de la app
export const ASPECTOS_LINEA = [
  { fondo: "from-teal-300 to-cyan-600", sombra: "shadow-cyan-500/30", borde: "hover:border-cyan-300", halo: "bg-cyan-400" },
  { fondo: "from-amber-400 to-orange-600", sombra: "shadow-orange-500/30", borde: "hover:border-orange-300", halo: "bg-orange-400" },
  { fondo: "from-pink-400 to-fuchsia-600", sombra: "shadow-pink-500/30", borde: "hover:border-pink-300", halo: "bg-pink-400" },
  { fondo: "from-violet-400 to-purple-600", sombra: "shadow-violet-500/30", borde: "hover:border-violet-300", halo: "bg-violet-400" },
  { fondo: "from-sky-400 to-blue-600", sombra: "shadow-sky-500/30", borde: "hover:border-sky-300", halo: "bg-sky-400" },
  { fondo: "from-teal-400 to-cyan-600", sombra: "shadow-teal-500/30", borde: "hover:border-teal-300", halo: "bg-teal-400" },
  { fondo: "from-red-400 to-rose-700", sombra: "shadow-red-500/30", borde: "hover:border-red-300", halo: "bg-red-400" },
  { fondo: "from-indigo-400 to-indigo-600", sombra: "shadow-indigo-500/30", borde: "hover:border-indigo-300", halo: "bg-indigo-400" }
]

export const aspectoDeLinea = (orden: number) => ASPECTOS_LINEA[Math.max(0, orden - 1) % ASPECTOS_LINEA.length]

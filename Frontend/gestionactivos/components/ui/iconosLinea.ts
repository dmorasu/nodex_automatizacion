import { BadgeDollarSign, Briefcase, Building2, Car, ClipboardCheck, FileSignature, Gavel, HandCoins, Home, KeyRound, Landmark, Layers, Receipt, Scale, ShieldCheck, Sparkles, Store, Truck, Users, Wrench, type LucideIcon } from "lucide-react"

// Ícono de cada línea: la línea guarda el nombre (activos_lineas.icono), aquí se traduce
export const ICONOS_LINEA: Record<string, LucideIcon> = {
  building: Building2,
  car: Car,
  "hand-coins": HandCoins,
  store: Store,
  home: Home,
  truck: Truck,
  "file-signature": FileSignature,
  landmark: Landmark,
  // 2026-11-23 · Catálogo de 21 líneas
  "shield-check": ShieldCheck,
  layers: Layers,
  wrench: Wrench,
  sparkles: Sparkles,
  "badge-dollar": BadgeDollarSign,
  "clipboard-check": ClipboardCheck,
  scale: Scale,
  key: KeyRound,
  briefcase: Briefcase,
  gavel: Gavel,
  receipt: Receipt,
  users: Users
}

// Aspecto por flujo (portada, 2026-11-23): Inmuebles en el turquesa de la app, Vehículos en índigo y las
// que atienden los dos en ámbar. Clases completas para que Tailwind las genere
export const ASPECTO_FLUJO = {
  INMUEBLES: { fondo: "from-teal-400 to-cyan-600", sombra: "shadow-cyan-500/30", borde: "hover:border-cyan-300", halo: "bg-cyan-400", suave: "bg-cyan-50 text-cyan-700", punto: "bg-cyan-500" },
  VEHICULOS: { fondo: "from-indigo-400 to-violet-600", sombra: "shadow-indigo-500/30", borde: "hover:border-indigo-300", halo: "bg-indigo-400", suave: "bg-indigo-50 text-indigo-700", punto: "bg-indigo-500" },
  AMBOS: { fondo: "from-amber-400 to-orange-500", sombra: "shadow-orange-500/30", borde: "hover:border-amber-300", halo: "bg-amber-400", suave: "bg-amber-50 text-amber-700", punto: "bg-amber-500" }
} as const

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

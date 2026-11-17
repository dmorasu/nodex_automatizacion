import type { Config } from "tailwindcss"

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      // Nombres de color de las pantallas del prototipo de Inmuebles (components/inmuebles), con la
      // paleta de Nodex Gestión de Activos (turquesa y slate) en lugar de la del prototipo
      colors: {
        // Turquesa de Nodex Gestión de Activos (cyan-600 / cyan-700), igual que los botones de components/ui/estilos.ts
        primario: { DEFAULT: "#0891b2", oscuro: "#0e7490", suave: "#ecfeff" },
        tinta: { DEFAULT: "#1e293b", suave: "#475569", tenue: "#94a3b8" },
        borde: { DEFAULT: "#e2e8f0", suave: "#f1f5f9" },
        fondo: "#f8fafc",
        rojo: "#dc2626",
        ambar: "#b45309",
        verde: "#15803d",
        dorado: { DEFAULT: "#0d9488", oscuro: "#0f766e", suave: "#f0fdfa" },
        crema: "#f8fafc"
      }
    },
  },
  plugins: [],
}

export default config

import type { Config } from "tailwindcss"

// Turquesa de Nodex Gestión de Activos (decisión del usuario, 2026-11-22: el portal con el aspecto de Nodex)
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        primario: { DEFAULT: "#0891b2", oscuro: "#0e7490", suave: "#ecfeff", borde: "#a5f3fc" },
        tinta: { DEFAULT: "#1e293b", suave: "#475569", tenue: "#94a3b8" },
        borde: { DEFAULT: "#e2e8f0", suave: "#f1f5f9" },
        fondo: "#f8fafc"
      }
    }
  },
  plugins: []
}

export default config

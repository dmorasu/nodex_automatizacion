import nextVitals from "eslint-config-next/core-web-vitals"
import nextTs from "eslint-config-next/typescript"

// Next 16 ya no trae `next lint`: se corre ESLint directo con la configuración de Next
const eslintConfig = [
  ...nextVitals,
  ...nextTs,
  // Reglas nuevas de React 19 que marcan código que funciona: quedan como aviso
  // para no reescribir componentes en la migración
  { rules: { "react-hooks/set-state-in-effect": "warn" } },
  // Pantallas copiadas del prototipo de Inmuebles: reglas de optimización del compilador de React que
  // marcan listas de dependencias con expresiones (ej: `d.contratos.join()`) o memorias que no puede
  // conservar. El código funciona igual que en el prototipo: quedan como aviso
  {
    files: ["components/inmuebles/**", "app/(panel)/inmuebles/**"],
    rules: {
      "react-hooks/use-memo": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/static-components": "warn"
    }
  },
  // lib/inmuebles es la copia exacta de las reglas del prototipo (npm run verificar:activos en el
  // Backend): no se edita, así que tampoco se le aplica el lint
  { ignores: [".next/**", "node_modules/**", "public/**", "next-env.d.ts", "lib/inmuebles/**"] }
]

export default eslintConfig

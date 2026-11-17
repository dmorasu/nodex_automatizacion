import clsx from "clsx"
import { FileText, Wallet } from "lucide-react"

export type AccesoApp = { nombre: string, url: string, app: "tramites" | "gastos" }

// Saltos a las otras apps de Nodex, cada una con su color (Trámites sky, Gastos emerald).
// Abren en otra pestaña: cada app tiene su propia sesión
export default function AccesosApps({ accesos, enColumna = false }: { accesos: AccesoApp[], enColumna?: boolean }) {
  if (!accesos.length) return null

  return (
    <div className={clsx("flex gap-2", enColumna && "flex-col")}>
      {accesos.map(({ nombre, url, app }) => {
        const Icono = app === "tramites" ? FileText : Wallet
        return (
          <a
            key={app}
            href={url}
            target="_blank"
            rel="noreferrer"
            className={clsx(
              "flex items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition",
              enColumna ? "py-3" : "h-10",
              app === "tramites"
                ? "border-sky-100 bg-sky-50 text-sky-700 hover:bg-sky-100"
                : "border-emerald-100 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
            )}
          >
            <Icono size={15} />
            {nombre}
          </a>
        )
      })}
    </div>
  )
}

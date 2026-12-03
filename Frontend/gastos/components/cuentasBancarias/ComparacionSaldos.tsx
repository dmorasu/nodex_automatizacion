import clsx from "clsx"
import { AlertTriangle, CheckCircle2 } from "lucide-react"
import { formatoMoneda } from "@/src/lib/formato"

// Menos de un peso se toma como cuadrado (redondeos)
export const cuadra = (diferencia: number) => Math.abs(diferencia) < 1

// Texto de la diferencia: banco − bolsas
export const textoDiferencia = (diferencia: number) =>
  cuadra(diferencia)
    ? "Cuadra"
    : diferencia < 0
      ? `Al banco le faltan ${formatoMoneda(-diferencia)}`
      : `El banco tiene ${formatoMoneda(diferencia)} de más`

// Dos barras en la misma escala (bolsas y banco) y la diferencia resaltada: la parte que falta o
// sobra se dibuja rayada sobre la barra más corta para que se vea de un vistazo dónde está el hueco
export default function ComparacionSaldos({ saldoBanco, saldoBolsas }: { saldoBanco: number, saldoBolsas: number }) {
  const diferencia = saldoBanco - saldoBolsas
  const maximo = Math.max(Math.abs(saldoBanco), Math.abs(saldoBolsas), 1)
  const ancho = (valor: number) => `${Math.max(0, (valor / maximo) * 100)}%`
  const ok = cuadra(diferencia)

  const filas = [
    { nombre: "Suma de las bolsas", valor: saldoBolsas, color: "#2a78d6" },
    { nombre: "Saldo en el banco", valor: saldoBanco, color: "#eb6834" }
  ]
  const menor = Math.min(saldoBanco, saldoBolsas)

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        {filas.map(f => (
          <div key={f.nombre} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[130px_1fr_130px]">
            <span className="text-[11px] font-medium text-slate-500">{f.nombre}</span>
            <span className="text-right text-xs font-semibold text-slate-800 sm:order-last">{formatoMoneda(f.valor)}</span>
            <div className="relative col-span-2 h-4 rounded bg-slate-100 sm:col-span-1" title={`${f.nombre}: ${formatoMoneda(f.valor)}`}>
              <div className="absolute inset-y-0 left-0 rounded" style={{ width: ancho(f.valor), backgroundColor: f.color }} />
              {/* En la barra más corta, el tramo que le falta para igualar a la otra */}
              {!ok && f.valor === menor && (
                <div
                  className="absolute inset-y-0 rounded border border-dashed border-red-400"
                  style={{
                    left: ancho(f.valor),
                    width: `${(Math.abs(diferencia) / maximo) * 100}%`,
                    backgroundImage: "repeating-linear-gradient(45deg, rgba(220,38,38,.25) 0 4px, transparent 4px 8px)"
                  }}
                />
              )}
            </div>
          </div>
        ))}
      </div>

      <div className={clsx(
        "flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold",
        ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"
      )}>
        {ok ? <CheckCircle2 size={16} className="shrink-0" /> : <AlertTriangle size={16} className="shrink-0" />}
        <span>{textoDiferencia(diferencia)}</span>
        {!ok && <span className="ml-auto font-bold">{formatoMoneda(diferencia)}</span>}
      </div>
    </div>
  )
}

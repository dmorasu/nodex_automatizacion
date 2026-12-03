"use client"

import { useState } from "react"
import clsx from "clsx"
import { formatoFechaHoraColombia, formatoMoneda, formatoMonedaCorto } from "@/src/lib/formato"
import type { RegistroSaldoBanco } from "@/src/schemas/gastos"
import { cuadra, textoDiferencia } from "./ComparacionSaldos"

// Medidas del lienzo (el SVG se estira al ancho con viewBox)
const ANCHO = 760
const ALTO = 240
const M = { arriba: 16, derecha: 16, abajo: 28, izquierda: 64 }

// Escala con cortes redondos que siempre incluye el cero
const escala = (minimo: number, maximo: number, cortes = 4) => {
  const bajo = Math.min(0, minimo)
  const alto = Math.max(0, maximo)
  const rango = alto - bajo || 1
  const bruto = rango / cortes
  const potencia = 10 ** Math.floor(Math.log10(bruto))
  const paso = [1, 2, 2.5, 5, 10].map(m => m * potencia).find(p => p >= bruto) ?? bruto
  const desde = Math.floor(bajo / paso) * paso
  const hasta = Math.ceil(alto / paso) * paso
  return { desde, hasta, marcas: Array.from({ length: Math.round((hasta - desde) / paso) + 1 }, (_, i) => desde + i * paso) }
}

// Fecha corta del eje: "02/12"
const diaMes = (iso: string) => formatoFechaHoraColombia(iso).slice(0, 5)

// Diferencia (banco − bolsas) en cada registro: una línea sobre el cero y el mayor salto marcado,
// para ubicar el día en que se descuadró. Debajo, la tabla con todos los registros
export default function HistorialSaldos({ registros }: { registros: RegistroSaldoBanco[] }) {
  const [activo, setActivo] = useState<number | null>(null)

  if (registros.length === 0) {
    return <p className="rounded-xl border border-slate-200 bg-white py-14 text-center text-sm text-slate-400 shadow-sm">No hay saldos registrados en estas fechas.</p>
  }

  // De más viejo a más reciente para la gráfica
  const puntos = [...registros].reverse().map(r => ({ r, t: new Date(r.createdAt).getTime(), d: Number(r.diferencia) }))
  const { desde, hasta, marcas } = escala(Math.min(...puntos.map(p => p.d)), Math.max(...puntos.map(p => p.d)))
  const t0 = puntos[0].t
  const t1 = puntos[puntos.length - 1].t
  const x = (t: number) => M.izquierda + (t1 === t0 ? (ANCHO - M.izquierda - M.derecha) / 2 : ((t - t0) / (t1 - t0)) * (ANCHO - M.izquierda - M.derecha))
  const y = (v: number) => M.arriba + ((hasta - v) / (hasta - desde || 1)) * (ALTO - M.arriba - M.abajo)
  const linea = puntos.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.d).toFixed(1)}`).join(" ")

  // Mayor cambio de la diferencia frente al registro anterior
  const salto = registros.reduce<RegistroSaldoBanco | null>((mayor, r) =>
    r.cambio !== null && !cuadra(Number(r.cambio)) && (!mayor || Math.abs(Number(r.cambio)) > Math.abs(Number(mayor.cambio))) ? r : mayor, null)

  // Hasta 6 fechas en el eje
  const paso = Math.max(1, Math.ceil(puntos.length / 6))
  const fechasEje = puntos.filter((_, i) => i % paso === 0 || i === puntos.length - 1)
  const enFoco = puntos.find(p => p.r.id === activo)

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-700">Diferencia entre el banco y las bolsas</h2>
          {salto && (
            <p className="text-xs text-slate-600">
              Mayor salto: <b className="text-red-700">{formatoMoneda(salto.cambio)}</b> el {formatoFechaHoraColombia(salto.createdAt)}
            </p>
          )}
        </div>

        <div className="relative">
          <svg viewBox={`0 0 ${ANCHO} ${ALTO}`} className="h-auto w-full" role="img" aria-label="Diferencia entre el saldo del banco y la suma de las bolsas en cada registro">
            {marcas.map(m => (
              <g key={m}>
                <line x1={M.izquierda} x2={ANCHO - M.derecha} y1={y(m)} y2={y(m)} stroke={m === 0 ? "#64748b" : "#e2e8f0"} strokeWidth={m === 0 ? 1.5 : 1} />
                <text x={M.izquierda - 8} y={y(m)} dy="0.32em" textAnchor="end" className="fill-slate-400 text-[10px]">{formatoMonedaCorto(m)}</text>
              </g>
            ))}
            {fechasEje.map(p => (
              <text key={p.r.id} x={x(p.t)} y={ALTO - 8} textAnchor="middle" className="fill-slate-400 text-[10px]">{diaMes(p.r.createdAt)}</text>
            ))}
            <path d={linea} fill="none" stroke="#2a78d6" strokeWidth={2} strokeLinejoin="round" />
            {puntos.map(p => {
              const esSalto = salto?.id === p.r.id
              return (
                <g key={p.r.id}>
                  {esSalto && <circle cx={x(p.t)} cy={y(p.d)} r={9} fill="none" stroke="#dc2626" strokeWidth={2} />}
                  <circle cx={x(p.t)} cy={y(p.d)} r={activo === p.r.id ? 5.5 : 4} fill={cuadra(p.d) ? "#2a78d6" : "#dc2626"} stroke="#fff" strokeWidth={2} />
                  {/* Zona de toque más grande que el punto */}
                  <circle
                    cx={x(p.t)} cy={y(p.d)} r={14} fill="transparent"
                    onMouseEnter={() => setActivo(p.r.id)} onMouseLeave={() => setActivo(null)}
                    onClick={() => setActivo(p.r.id)}
                  />
                </g>
              )
            })}
          </svg>

          {enFoco && (
            <div
              className="pointer-events-none absolute z-10 w-56 -translate-x-1/2 -translate-y-full rounded-lg border border-slate-200 bg-white p-3 text-[11px] shadow-lg"
              style={{ left: `${(x(enFoco.t) / ANCHO) * 100}%`, top: `calc(${(y(enFoco.d) / ALTO) * 100}% - 10px)` }}
            >
              <p className="font-semibold text-slate-700">{formatoFechaHoraColombia(enFoco.r.createdAt)}</p>
              <p className="mt-1 flex justify-between text-slate-500">Banco <b className="text-slate-800">{formatoMoneda(enFoco.r.saldoBanco)}</b></p>
              <p className="flex justify-between text-slate-500">Bolsas <b className="text-slate-800">{formatoMoneda(enFoco.r.saldoBolsas)}</b></p>
              <p className="mt-1 font-semibold text-slate-700">{textoDiferencia(enFoco.d)}</p>
            </div>
          )}
        </div>
      </section>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 font-semibold">Fecha</th>
              <th className="px-4 py-3 text-right font-semibold">Banco</th>
              <th className="px-4 py-3 text-right font-semibold">Bolsas</th>
              <th className="px-4 py-3 text-right font-semibold">Diferencia</th>
              <th className="px-4 py-3 text-right font-semibold">Cambio</th>
              <th className="px-4 py-3 font-semibold">Detalle de las bolsas</th>
              <th className="px-4 py-3 font-semibold">Registrado por</th>
              <th className="px-4 py-3 font-semibold">Observación</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {registros.map(r => {
              const diferencia = Number(r.diferencia)
              const esSalto = salto?.id === r.id
              return (
                <tr key={r.id} className={clsx(esSalto ? "bg-red-50/70" : activo === r.id ? "bg-slate-50" : "hover:bg-slate-50")} onMouseEnter={() => setActivo(r.id)} onMouseLeave={() => setActivo(null)}>
                  <td className="px-4 py-3 whitespace-nowrap text-slate-600">{formatoFechaHoraColombia(r.createdAt)}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap text-slate-700">{formatoMoneda(r.saldoBanco)}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap text-slate-700">{formatoMoneda(r.saldoBolsas)}</td>
                  <td className={clsx("px-4 py-3 text-right whitespace-nowrap font-semibold", cuadra(diferencia) ? "text-emerald-700" : "text-red-700")}>
                    {cuadra(diferencia) ? "Cuadra" : formatoMoneda(diferencia)}
                  </td>
                  <td className={clsx("px-4 py-3 text-right whitespace-nowrap", esSalto ? "font-bold text-red-700" : "text-slate-500")}>
                    {r.cambio === null || cuadra(Number(r.cambio)) ? "—" : formatoMoneda(r.cambio)}
                  </td>
                  <td className="px-4 py-3 text-[11px] text-slate-500">
                    {r.detalleBolsas.map(b => `${b.nombre}: ${formatoMoneda(b.saldo)}`).join(" · ")}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{r.registrador?.nombreUsuario ?? "—"}</td>
                  <td className="px-4 py-3 text-slate-500">{r.observacion ?? "—"}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

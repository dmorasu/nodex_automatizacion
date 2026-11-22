'use client'
import { useState } from 'react'
import { cx, Icon } from './ui'

// Calendario mensual para el portal (llamada y cita de firma): solo se eligen los días que permite
// `habilitado`; se pasa de mes entre `desde` y `hasta`. Sin toLocale* (formatos propios)
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
const SEMANA = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
const iso = (a: number, m: number, d: number) => `${a}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`

export function Calendario({ valor, onCambio, habilitado, desde, hasta, hoy }: {
  valor: string, onCambio: (iso: string) => void, habilitado: (iso: string) => boolean, desde: string, hasta: string, hoy: string
}) {
  const inicial = (valor || desde).slice(0, 7)
  const [mes, setMes] = useState(inicial)
  const [a, m] = mes.split('-').map(Number)
  const primero = new Date(Date.UTC(a, m - 1, 1)).getUTCDay()
  const vacios = (primero + 6) % 7 // la semana empieza el lunes
  const dias = new Date(Date.UTC(a, m, 0)).getUTCDate()
  const mover = (n: number) => { const f = new Date(Date.UTC(a, m - 1 + n, 1)); setMes(iso(f.getUTCFullYear(), f.getUTCMonth(), 1).slice(0, 7)) }
  const hayAntes = mes > desde.slice(0, 7)
  const hayDespues = mes < hasta.slice(0, 7)
  return (
    <div className="rounded-xl border border-borde p-3">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" onClick={() => mover(-1)} disabled={!hayAntes} aria-label="Mes anterior" className="grid h-8 w-8 place-items-center rounded-lg text-tinta-suave hover:bg-fondo disabled:opacity-30"><Icon n="right" className="h-4 w-4 rotate-180" /></button>
        <span className="text-sm font-semibold">{MESES[m - 1]} {a}</span>
        <button type="button" onClick={() => mover(1)} disabled={!hayDespues} aria-label="Mes siguiente" className="grid h-8 w-8 place-items-center rounded-lg text-tinta-suave hover:bg-fondo disabled:opacity-30"><Icon n="right" className="h-4 w-4" /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {SEMANA.map((d, i) => <span key={i} className="pb-1 text-[11px] font-semibold text-tinta-tenue">{d}</span>)}
        {Array.from({ length: vacios }, (_, i) => <span key={`v${i}`} />)}
        {Array.from({ length: dias }, (_, i) => {
          const dia = iso(a, m - 1, i + 1)
          const puede = dia >= desde && dia <= hasta && habilitado(dia)
          const elegido = dia === valor
          return (
            <button key={dia} type="button" disabled={!puede} onClick={() => onCambio(dia)} aria-pressed={elegido} aria-label={dia}
              className={cx('relative h-10 rounded-lg text-sm transition',
                elegido ? 'bg-primario font-semibold text-white shadow-sm' : puede ? 'font-medium text-tinta hover:bg-primario-suave' : 'text-slate-300',
                dia === hoy && !elegido && 'ring-1 ring-primario/40')}>
              {i + 1}
            </button>
          )
        })}
      </div>
    </div>
  )
}

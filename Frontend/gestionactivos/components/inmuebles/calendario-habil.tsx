'use client';
import { useState } from 'react';
import { esHabil, fmtLargo, sumarDias } from '@/lib/inmuebles/dominio/calendario';
import { MAX_DIAS_AGENDA } from '@/lib/inmuebles/dominio/motor';
import { cx } from './ui';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** Solo días hábiles: fines de semana, festivos y fechas pasadas aparecen apagados y no se pueden elegir. */
export function CalendarioHabil({ valor, onCambio, hoy, minimo, color = '#7d6645', sinTope = false }: { valor: string; onCambio: (d: string) => void; hoy: string; minimo: string; color?: string; sinTope?: boolean }) {
  const [mes, setMes] = useState((valor || minimo).slice(0, 7));
  const inicio = `${mes}-01`;
  const blancos = (new Date(`${inicio}T12:00:00Z`).getUTCDay() + 6) % 7;
  const diasMes = Array.from({ length: 31 }, (_, i) => sumarDias(inicio, i)).filter((d) => d.slice(0, 7) === mes);
  const max = sumarDias(hoy, sinTope ? 365 : MAX_DIAS_AGENDA);
  const disponible = (d: string) => esHabil(d) && d <= max && d >= minimo;
  const mover = (n: number) => { const [y, m] = mes.split('-').map(Number); setMes(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)); };
  const titulo = `${MESES[Number(inicio.slice(5, 7)) - 1]} de ${inicio.slice(0, 4)}`;
  return (
    <div className="rounded-lg border border-borde bg-white p-3">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" aria-label="Mes anterior" disabled={mes <= hoy.slice(0, 7)} onClick={() => mover(-1)} className="rounded px-2 py-0.5 text-lg leading-none disabled:opacity-30">‹</button>
        <span className="text-sm font-semibold capitalize">{titulo}</span>
        <button type="button" aria-label="Mes siguiente" disabled={mes >= max.slice(0, 7)} onClick={() => mover(1)} className="rounded px-2 py-0.5 text-lg leading-none disabled:opacity-30">›</button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-tinta-tenue">{['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => <span key={i}>{d}</span>)}</div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {Array.from({ length: blancos }, (_, i) => <span key={`b${i}`} />)}
        {diasMes.map((d) => { const ok = disponible(d), sel = d === valor; return <button key={d} type="button" disabled={!ok} aria-label={fmtLargo(d)} aria-pressed={sel} onClick={() => onCambio(d)} className={cx('rounded py-1.5 text-sm tabular-nums', sel ? 'font-semibold text-white' : ok ? 'hover:bg-crema' : 'cursor-not-allowed text-slate-300')} style={sel ? { background: color } : undefined}>{Number(d.slice(8))}</button>; })}
      </div>
      <p className="mt-2 text-xs text-tinta-tenue">{sinTope ? 'Solo días hábiles.' : `Solo días hábiles, hasta ${MAX_DIAS_AGENDA} días desde hoy.`}</p>
    </div>
  );
}

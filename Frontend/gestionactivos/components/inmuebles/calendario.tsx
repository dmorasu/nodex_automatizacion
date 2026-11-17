'use client';
import { RefCaso } from './casos';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ACT, ETAPA_CORTA } from '@/lib/inmuebles/dominio/actividades';
import { aDia, deDia, esHabil, fmt, fmtLargo, NOMBRE_MES, sumarHabiles } from '@/lib/inmuebles/dominio/calendario';
import type { Caso } from '@/lib/inmuebles/dominio/tipos';
import { nombreUsuario, useDatos } from '@/components/inmuebles/store';
import { Boton, cx, Icon, Vacio } from './ui';

/** Color del mapa de calor según cuántas gestiones hay ese día (y rojo si ya pasó). */
const calor = (n: number, max: number, pasado: boolean) => {
  if (!n) return 'bg-white';
  if (pasado) return n >= max * 0.5 ? 'bg-red-500 text-white' : n >= max * 0.2 ? 'bg-red-300' : 'bg-red-100';
  const r = n / Math.max(1, max);
  return r > 0.66 ? 'bg-[#7d6645] text-white' : r > 0.33 ? 'bg-[#6d9be0] text-white' : r > 0.1 ? 'bg-[#b9cff1]' : 'bg-[#e3ecfa]';
};

/**
 * Calendario de gestiones (decisión 28-oct): cada caso dice cuándo hay que volver a gestionarlo
 * (próxima gestión = última gestión + días de seguimiento de su actividad). El calendario lo muestra como
 * mapa de calor por día; lo atrasado se acumula en rojo y, con la base al día, se puede adelantar lo que viene.
 */
export function CalendarioGestiones({ casos, mostrarAnalista = false }: { casos: Caso[]; mostrarAnalista?: boolean }) {
  const { derivados, diag, hoy, esContingencia } = useDatos();
  const [mes, setMes] = useState(hoy.slice(0, 7));
  const [dia, setDia] = useState<string | null>(hoy);
  const porDia = useMemo(() => {
    const m = new Map<string, Caso[]>();
    for (const c of casos) { const p = derivados.get(c.codigo)?.proxima; if (p) m.set(p, [...(m.get(p) ?? []), c]); }
    return m;
  }, [casos, derivados]);
  const atrasados = casos.filter((c) => { const p = derivados.get(c.codigo)?.proxima; return p && p < hoy; });
  const deHoy = porDia.get(hoy) ?? [];
  const prox5 = sumarHabiles(hoy, 5);
  const semana = casos.filter((c) => { const p = derivados.get(c.codigo)?.proxima; return p && p > hoy && p <= prox5; });
  const [y, m] = mes.split('-').map(Number);
  const primero = aDia(`${mes}-01`);
  const desplaz = (new Date(y, m - 1, 1).getDay() + 6) % 7; // lunes = 0
  const diasMes = new Date(y, m, 0).getDate();
  const celdas: (string | null)[] = [...Array(desplaz).fill(null), ...Array.from({ length: diasMes }, (_, i) => deDia(primero + i))];
  while (celdas.length % 7) celdas.push(null);
  const max = Math.max(1, ...celdas.filter(Boolean).map((d) => porDia.get(d!)?.length ?? 0));
  const mover = (k: number) => { const d = new Date(y, m - 1 + k, 1); setMes(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); };
  const lista = dia === 'atrasados' ? atrasados : dia === 'semana' ? semana : dia ? porDia.get(dia) ?? [] : [];
  const resumen = (t: string, n: number, id: string, tono: string) => (
    <button onClick={() => setDia(id)} className={cx('rounded-lg border px-3 py-2 text-left', dia === id ? 'border-primario ring-1 ring-primario' : 'border-borde hover:bg-fondo')}>
      <div className={cx('text-xl font-semibold tabular-nums', tono)}>{n}</div><div className="text-[11px] text-tinta-suave">{t}</div>
    </button>
  );
  if (!casos.length) return <Vacio titulo="Sin casos activos" icono="calendar" />;
  return (
    <div className="space-y-4 p-4">
      <div className="grid grid-cols-3 gap-2">
        {resumen('atrasados (antes de hoy)', atrasados.length, 'atrasados', 'text-rojo')}
        {resumen('para hoy', deHoy.length, hoy, 'text-amber-700')}
        {resumen('próximos 5 días hábiles · para adelantar', semana.length, 'semana', 'text-primario')}
      </div>
      <div>
        <div className="mb-2 flex items-center justify-between">
          <button onClick={() => mover(-1)} className="rounded p-1 text-tinta-suave hover:bg-fondo" aria-label="Mes anterior"><Icon n="left" /></button>
          <div className="text-sm font-semibold capitalize">{NOMBRE_MES[m - 1]} {y}</div>
          <div className="flex items-center gap-1">{mes !== hoy.slice(0, 7) && <button onClick={() => { setMes(hoy.slice(0, 7)); setDia(hoy); }} className="rounded px-2 py-0.5 text-xs font-medium text-primario hover:bg-primario-suave">Hoy</button>}<button onClick={() => mover(1)} className="rounded p-1 text-tinta-suave hover:bg-fondo" aria-label="Mes siguiente"><Icon n="right" /></button></div>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-tinta-tenue">{['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => <div key={i}>{d}</div>)}</div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {celdas.map((d, i) => {
            if (!d) return <div key={i} />;
            const n = porDia.get(d)?.length ?? 0;
            const habil = esHabil(d);
            return (
              <button key={d} onClick={() => setDia(d)} title={`${fmt(d)}: ${n} ${n === 1 ? 'gestión' : 'gestiones'}`} className={cx('relative h-11 rounded-md border text-left text-[11px] transition', calor(n, max, d < hoy), d === hoy ? 'border-tinta' : 'border-borde-suave', dia === d && 'ring-2 ring-primario', !habil && !n && 'bg-fondo text-tinta-tenue')}>
                <span className="absolute left-1 top-0.5">{Number(d.slice(8))}</span>
                {n > 0 && <span className="absolute bottom-0.5 right-1 text-sm font-semibold tabular-nums">{n}</span>}
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-tinta-tenue">
          <span className="flex items-center gap-1">Menos <span className="h-3 w-3 rounded-sm bg-[#e3ecfa]" /><span className="h-3 w-3 rounded-sm bg-[#b9cff1]" /><span className="h-3 w-3 rounded-sm bg-[#6d9be0]" /><span className="h-3 w-3 rounded-sm bg-[#7d6645]" /> Más gestiones</span>
          <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-red-300" /> Ya pasó la fecha (atrasado)</span>
        </div>
      </div>
      <div className="rounded-lg border border-borde">
        <div className="flex items-center justify-between border-b border-borde-suave px-3 py-2 text-sm font-semibold">
          <span>{dia === 'atrasados' ? 'Atrasados' : dia === 'semana' ? 'Para adelantar (próximos 5 días hábiles)' : dia ? fmtLargo(dia) : ''} <span className="font-normal text-tinta-tenue">· {lista.length}</span></span>
          {lista.length > 0 && <Link href={`/inmuebles/caso?id=${[...lista].sort((a, b) => (diag.get(b.codigo)?.puntaje ?? 0) - (diag.get(a.codigo)?.puntaje ?? 0))[0].codigo}`}><Boton v="secundario" icono="bolt" className="h-7 px-2.5 text-xs">Empezar</Boton></Link>}
        </div>
        {lista.length ? (
          <ul className="max-h-[300px] divide-y divide-borde-suave overflow-auto">
            {lista.map((c) => {
              const a = ACT[c.actividadId];
              return (
                <li key={c.codigo} className="flex items-center gap-3 px-3 py-2 text-xs">
                  <RefCaso c={c} href={`/inmuebles/caso?id=${c.codigo}`} className="w-36 shrink-0" />
                  <div className="min-w-0 flex-1"><div className="truncate">{c.locatario}</div><div className="truncate text-xs text-tinta-tenue">{ETAPA_CORTA[a.etapa]} · {a.nombre}{c.estado === 'SUSPENDIDO' && ' · suspendido'}{mostrarAnalista && ` · ${nombreUsuario(c.analistaId)}`}{esContingencia(c) && ` · de ${nombreUsuario(c.analistaId).split(' ')[0]} (contingencia)`}</div></div>
                  <span className="shrink-0 text-xs tabular-nums text-tinta-suave">{fmt(derivados.get(c.codigo)?.proxima)}</span>
                </li>
              );
            })}
          </ul>
        ) : <p className="px-3 py-4 text-xs text-tinta-suave">{dia && dia > hoy ? 'Nada programado para ese día.' : 'Nada pendiente.'}</p>}
      </div>
    </div>
  );
}

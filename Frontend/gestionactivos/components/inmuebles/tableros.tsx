'use client';
import { TIEMPOS } from '@/lib/inmuebles/dominio/parametros';
import { estadoEtapa } from '@/lib/inmuebles/dominio/plazos';
/**
 * Tableros (reemplazan el Power BI). Los mismos componentes sirven a Bancolombia (modo 'banco', solo lectura,
 * sin datos internos) y a GPA (modo 'gpa', con equipo y datos internos).
 */
import { useMemo, useState } from 'react';
import { ACT, ACTIVIDADES, ETAPAS, ETAPAS_BIZAGI, ETAPA_CORTA, etapaBizagi, RESPONSABLE_NOMBRE } from '@/lib/inmuebles/dominio/actividades';
import { aDia, diasHabiles, fmt, fmtCorto, MES_CORTO } from '@/lib/inmuebles/dominio/calendario';
import { cortesSemanales, evolucionSemanal } from '@/lib/inmuebles/dominio/evolucion';
import { contratoDe, META_CONTRACTUAL, META_GPA, requiereSeguimiento } from '@/lib/inmuebles/dominio/indicadores';
import { cortesQuincenales, hojaGraficos } from '@/lib/inmuebles/dominio/informe';
import { prgActual } from '@/lib/inmuebles/dominio/motor';
import type { Caso, Etapa, Responsable } from '@/lib/inmuebles/dominio/tipos';
import { CONTORNO_COLOMBIA, COORDENADAS, REGIONALES, tarifaPara } from '@/lib/inmuebles/datos/catalogos';
import { descargarXlsx } from '@/lib/inmuebles/datos/excel';
import { useDatos, type Derivados } from '@/components/inmuebles/store';
import { CeldaComentario, COLS_BANDEJA, filasInforme, RefCaso, TablaCasos } from './casos';
import { EvolucionCasos } from './evolucion';
import { pasaFiltro, type Filtro } from './filtro-supervision';
import { ACTOR_COLOR, Arbol, Barras, BarrasH, Dona, ESTADO_COLOR, Leyenda, Lineas, MapaInteractivo, SERIE } from './graficos';
import { Boton, cx, Entrada, Icon, Kpi, num, pct, pesos, Pestanas, Selector, Tarjeta, QuitarFiltros } from './ui';

export type Modo = 'gpa' | 'banco';
export type TabTablero = 'general' | 'asignaciones' | 'finalizados' | 'regional' | 'estadisticas' | 'ans' | 'evolucion' | 'informe';

const ACTORES: Responsable[] = ['LOCATARIO', 'BANCO', 'NOTARIA', 'REGISTRO', 'GPA', 'CATASTRO'];
const mesDe = (iso?: string | null) => (iso ? iso.slice(0, 7) : null);
const etiquetaMes = (m: string) => `${MES_CORTO[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
const ultimosMeses = (hoy: string, n = 12) => {
  const out: string[] = []; let y = Number(hoy.slice(0, 4)), m = Number(hoy.slice(5, 7));
  for (let i = 0; i < n; i++) { out.unshift(`${y}-${String(m).padStart(2, '0')}`); m--; if (!m) { m = 12; y--; } }
  return out;
};
const menosUnAnio = (m: string) => `${Number(m.slice(0, 4)) - 1}${m.slice(4)}`;
const prom = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const contarPorMes = (casos: Caso[], f: (c: Caso) => string | null | undefined) => { const m: Record<string, number> = {}; for (const c of casos) { const k = mesDe(f(c)); if (k) m[k] = (m[k] ?? 0) + 1; } return m; };

/** Semáforo del ANS contractual (90 días calendario), como la columna ALERTA 90 DÍAS del banco. */
export const alerta90 = (d: Derivados) => (d.ans.diasCalendario > META_CONTRACTUAL ? 'Vencido' : d.ans.diasCalendario >= TIEMPOS.riesgoAns ? 'En riesgo' : 'En tiempo');
const A90_COLOR: Record<string, string> = { 'En tiempo': ESTADO_COLOR.bueno, 'En riesgo': ESTADO_COLOR.aviso, Vencido: ESTADO_COLOR.critico };

/** Tarjetas de días de gestión por actor (promedio por caso). */
function DiasPorActor({ casos }: { casos: Caso[] }) {
  const { derivados } = useDatos();
  const vivos = casos.filter((c) => c.estado !== 'DESISTIDO');
  const p = (k: Responsable | 'total') => prom(vivos.map((c) => derivados.get(c.codigo)!.tiempos[k]));
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
      <div className="rounded-lg border border-borde bg-white p-3"><div className="text-[11px] font-medium text-tinta-suave">Total (prom.)</div><div className="text-xl font-semibold tabular-nums">{num(p('total'), 1)}</div><div className="text-[11px] text-tinta-tenue">días hábiles</div></div>
      {ACTORES.map((a) => (
        <div key={a} className="rounded-lg border border-borde bg-white p-3"><div className="flex items-center gap-1.5 text-[11px] font-medium text-tinta-suave"><span className="h-2 w-2 rounded-full" style={{ background: ACTOR_COLOR[a] }} />{RESPONSABLE_NOMBRE[a]}</div><div className="text-xl font-semibold tabular-nums">{num(p(a), 1)}</div><div className="text-[11px] text-tinta-tenue">días hábiles</div></div>
      ))}
    </div>
  );
}

/** Frase de lectura automática (el "qué significa" de cada tablero). */
const Lectura = ({ children }: { children: React.ReactNode }) => (
  <div className="flex gap-2.5 rounded-xl border border-primario/15 bg-primario-suave/60 px-4 py-3 text-sm text-tinta"><Icon n="sparkle" className="mt-0.5 h-4 w-4 shrink-0 text-primario" /><div>{children}</div></div>
);

/* ------------------------------------ 1. Status general ------------------------------------ */
const ESTADOS_TORTA = [
  { k: 'EN TRÁMITE', nombre: 'En curso', color: '#2a78d6' },
  { k: 'FINALIZADO-RAD', nombre: 'Finalizado (mutación radicada)', color: '#1baf7a' },
  { k: 'FINALIZADO-MUT', nombre: 'Mutación finalizada', color: '#008300' },
  { k: 'SUSPENDIDO', nombre: 'Suspendido', color: '#eda100' },
  { k: 'DESISTIDO', nombre: 'Desistido', color: '#9aa4b2' },
];
const claveEstado = (c: Caso) => (c.estado === 'FINALIZADO' ? (c.actividadId === 'mutacion-finalizada' ? 'FINALIZADO-MUT' : 'FINALIZADO-RAD') : c.estado);

/** Estado del caso para los filtros: ACTIVOS (en trámite + suspendidos + radicados en seguimiento) o cada estado. */
export const OPCIONES_ESTADO = [{ k: 'ACTIVOS', nombre: 'Activos (requieren gestión)' }, ...ESTADOS_TORTA];
export const pasaEstado = (c: Caso, estado: string) => !estado || (estado === 'ACTIVOS' ? requiereSeguimiento(c) : claveEstado(c) === estado);
/** Tipos de alerta para filtrar: seguimiento (próxima gestión) y ANS de 90 días. */
export const OPCIONES_ALERTA: { k: string; nombre: string; grupo: string }[] = [
  { k: 'S:Seguimiento Vencido', nombre: 'Seguimiento vencido', grupo: 'Seguimiento' }, { k: 'S:Seguimiento Vence Hoy', nombre: 'Vence hoy', grupo: 'Seguimiento' },
  { k: 'S:Seguimiento Próximo a vencer', nombre: 'Próximo a vencer', grupo: 'Seguimiento' }, { k: 'S:Seguimiento al día', nombre: 'Al día', grupo: 'Seguimiento' },
  { k: 'A:Vencido', nombre: 'ANS contractual vencido', grupo: 'ANS contractual' }, { k: 'A:En riesgo', nombre: 'ANS contractual en riesgo', grupo: 'ANS contractual' }, { k: 'A:En tiempo', nombre: 'ANS contractual en tiempo', grupo: 'ANS contractual' },
];
export const pasaAlerta = (c: Caso, d: Derivados | undefined, alerta: string) => {
  if (!alerta) return true;
  if (!d) return false;
  if (alerta.startsWith('S:')) return d.alerta === alerta.slice(2);
  return !c.hitos.solicitudMutacion && requiereSeguimiento(c) && alerta90(d) === alerta.slice(2);
};

/** Status general: los filtros (estado, etapa, actividad, responsable, alerta…) están arriba y aplican a todos los tableros. */
function General({ casos, modo, estado, alerta, onEstado, onAlerta }: { casos: Caso[]; modo: Modo; estado: string; alerta: string; onEstado: (v: string) => void; onAlerta: (v: string) => void }) {
  const { derivados } = useDatos();
  const torta = ESTADOS_TORTA.map((e) => ({ nombre: e.nombre, valor: casos.filter((c) => claveEstado(c) === e.k).length, color: e.color, k: e.k }));
  const activos = casos.filter(requiereSeguimiento);
  const enANS = activos.filter((c) => !c.hitos.solicitudMutacion); // el ANS contractual cierra al radicar la mutación
  const a90 = ['En tiempo', 'En riesgo', 'Vencido'].map((k) => ({ nombre: k, valor: enANS.filter((c) => alerta90(derivados.get(c.codigo)!) === k).length, color: A90_COLOR[k] }));
  const tiempoActivo = ACTORES.map((a) => ({ a, v: activos.reduce((s, c) => s + derivados.get(c.codigo)!.tiempos[a], 0) }));
  const totT = tiempoActivo.reduce((s, x) => s + x.v, 0) || 1;
  const top = [...tiempoActivo].sort((x, y) => y.v - x.v)[0];
  const resp: Responsable[] = ['LOCATARIO', 'BANCO', 'NOTARIA', 'REGISTRO', 'GPA', 'CATASTRO'];
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi etiqueta="Casos" valor={num(casos.length)} icono="layers" />
        <Kpi etiqueta="Activos" valor={num(activos.length)} icono="clock" tono="azul" />
        <Kpi etiqueta="Finalizados" valor={num(casos.filter((c) => c.estado === 'FINALIZADO').length)} icono="check" tono="verde" />
        <Kpi etiqueta="Suspendidos" valor={num(casos.filter((c) => c.estado === 'SUSPENDIDO').length)} icono="flag" />
        <Kpi etiqueta="Desistidos" valor={num(casos.filter((c) => c.estado === 'DESISTIDO').length)} icono="x" />
      </div>
      <Lectura>De los {num(enANS.length)} casos que aún no radican la mutación, <b>{a90[2].valor}</b> superan los {META_CONTRACTUAL} días del ANS contractual y <b>{a90[1].valor}</b> están en riesgo. El {pct(top.v / totT)} del tiempo acumulado de los casos activos está en manos de <b>{RESPONSABLE_NOMBRE[top.a].toLowerCase()}</b>.</Lectura>
      <div><h3 className="mb-2 text-sm font-semibold">Días de gestión promedio por actor</h3><DiasPorActor casos={casos} /></div>
      <div className="grid gap-5 md:grid-cols-2">
        <Tarjeta titulo="Casos por estado">
          <Dona datos={torta.filter((x) => x.valor)} centro={num(casos.length)} />
          <div className="mt-3 flex flex-wrap gap-1.5">{torta.map((t) => <button key={t.k} onClick={() => onEstado(estado === t.k ? '' : t.k)} className={cx('flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs', estado === t.k ? 'bg-tinta text-white' : 'bg-fondo text-tinta-suave hover:text-tinta')}><span className="h-2 w-2 rounded-full" style={{ background: t.color }} />{t.nombre} · {num(t.valor)} ({pct(t.valor / Math.max(1, casos.length))})</button>)}</div>
        </Tarjeta>
        <Tarjeta titulo={`Alerta de ${META_CONTRACTUAL} días (ANS contractual)`}>
          <Dona datos={a90} centro={num(enANS.length)} />
          <div className="mt-3 flex flex-wrap gap-1.5">{a90.map((t) => <button key={t.nombre} onClick={() => onAlerta(alerta === `A:${t.nombre}` ? '' : `A:${t.nombre}`)} className={cx('flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs', alerta === `A:${t.nombre}` ? 'bg-tinta text-white' : 'bg-fondo text-tinta-suave hover:text-tinta')}><span className="h-2 w-2 rounded-full" style={{ background: t.color }} />{t.nombre} · {num(t.valor)}</button>)}</div>
        </Tarjeta>
      </div>
      <div className="grid gap-5">

        <Tarjeta titulo="Casos activos por etapa y responsable" cuerpo="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-fondo text-xs text-tinta-suave"><tr><th className="px-4 py-2 text-left font-medium">Etapa</th>{resp.map((r) => <th key={r} className="px-3 py-2 text-right font-medium">{RESPONSABLE_NOMBRE[r]}</th>)}<th className="px-4 py-2 text-right font-medium">Total</th></tr></thead>
              <tbody>
                {ETAPAS.map((e) => {
                  const xs = activos.filter((c) => ACT[c.actividadId].etapa === e);
                  return <tr key={e} className="border-t border-borde-suave"><td className="px-4 py-2">{ETAPA_CORTA[e]}</td>{resp.map((r) => { const n = xs.filter((c) => ACT[c.actividadId].responsable === r).length; return <td key={r} className={cx('px-3 py-2 text-right tabular-nums', !n && 'text-tinta-tenue')}>{n || '·'}</td>; })}<td className="px-4 py-2 text-right font-semibold tabular-nums">{xs.length}</td></tr>;
                })}
              </tbody>
            </table>
          </div>
        </Tarjeta>
      </div>
      <Tarjeta titulo="Casos activos" sub={modo === 'banco' ? 'Abre un caso para ver su detalle y trazabilidad.' : undefined} cuerpo="p-0">
        <TablaCasos comentariosInternos={modo !== 'banco'} casos={activos} columnas={modo === 'banco' ? ['codigo', 'prg', 'asignacion', 'matricula', 'ciudad', 'regional', 'locatario', 'estado', 'etapa', 'actividad', 'responsable', 'dias'] : COLS_BANDEJA} hrefCaso={(c) => (modo === 'banco' ? `/banco?caso=${c.codigo}` : `/inmuebles/caso?id=${c.codigo}`)} ordenInicial="dias" />
      </Tarjeta>
    </div>
  );
}

/* ------------------------------ Tendencia anual (año vs. año anterior) ------------------------------ */
const Variacion = ({ a, b }: { a: number; b: number }) => {
  if (!b) return <span className="text-tinta-tenue">sin dato del año anterior</span>;
  const v = (a - b) / b;
  return <span className={cx('font-semibold', v > 0 ? 'text-verde' : v < 0 ? 'text-rojo' : 'text-tinta-suave')}>{v > 0 ? '▲' : v < 0 ? '▼' : '='} {v > 0 ? '+' : ''}{pct(v)} ({a - b >= 0 ? '+' : ''}{num(a - b)}) vs. {b}</span>;
};

/**
 * Tendencia mensual del año elegido (o el actual) contra el año anterior, con los datos visibles y la variación.
 * Si el año es el actual, la comparación es del mismo periodo (enero al mes en curso).
 */
function TendenciaAnual({ casos, anio, mes, fecha, nombre, color, explicacion }: { casos: Caso[]; anio: string; mes: string; fecha: (c: Caso) => string | null | undefined; nombre: string; color: string; explicacion: string }) {
  const { hoy } = useDatos();
  const Y = Number(anio || hoy.slice(0, 4));
  const m = contarPorMes(casos, fecha);
  const MES = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
  const hasta = Y === Number(hoy.slice(0, 4)) ? Number(hoy.slice(5, 7)) : 12;
  const val = (y: number, mm: string, corte = true) => (corte && y === Y && Number(mm) > hasta ? null : m[`${y}-${mm}`] ?? 0);
  const actual = MES.map((mm) => val(Y, mm)), previo = MES.map((mm) => val(Y - 1, mm, false));
  const tot = (xs: (number | null)[], n = hasta) => xs.slice(0, n).reduce((s: number, v) => s + (v ?? 0), 0);
  const mSel = mes || String(hasta).padStart(2, '0');
  const iSel = Number(mSel) - 1;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi etiqueta={`${nombre} ${Y}${hasta < 12 ? ` (ene–${MES_CORTO[hasta - 1]})` : ''}`} valor={num(tot(actual))} icono="calendar" sub={<Variacion a={tot(actual)} b={tot(previo)} />} />
        <Kpi etiqueta={`${MES_CORTO[iSel]} ${Y}`} valor={num(actual[iSel] ?? 0)} icono="chart" sub={<Variacion a={actual[iSel] ?? 0} b={previo[iSel] ?? 0} />} />
        <Kpi etiqueta={`Promedio mensual ${Y}`} valor={num(tot(actual) / hasta, 1)} icono="chart" sub={`${Y - 1}: ${num(tot(previo, 12) / 12, 1)} por mes`} />
        <Kpi etiqueta={`Total ${Y - 1}`} valor={num(tot(previo, 12))} icono="layers" />
      </div>
      <Tarjeta titulo={`${nombre} por mes · ${Y} vs. ${Y - 1}`} sub={explicacion}>
        <Lineas categorias={MES.map((mm) => `${MES_CORTO[Number(mm) - 1]} ${Y}`)} etiquetasX={MES.map((mm) => MES_CORTO[Number(mm) - 1])} series={[{ id: 'a', nombre: String(Y), color, valores: actual }, { id: 'b', nombre: String(Y - 1), color: '#8a94a6', punteada: true, valores: previo }]} alto={250} />
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-tinta-suave"><tr><th className="py-1 pr-2 text-left font-medium">Mes</th>{MES.map((mm) => <th key={mm} className={cx('px-1 py-1 text-right font-medium', mm === mSel && 'text-primario')}>{MES_CORTO[Number(mm) - 1]}</th>)}<th className="py-1 pl-2 text-right font-semibold">Total</th></tr></thead>
            <tbody>
              <tr className="border-t border-borde-suave"><td className="py-1 pr-2 font-semibold" style={{ color }}>{Y}</td>{actual.map((v, i) => <td key={i} className="px-1 py-1 text-right tabular-nums">{v ?? '—'}</td>)}<td className="py-1 pl-2 text-right font-semibold tabular-nums">{num(tot(actual))}</td></tr>
              <tr className="border-t border-borde-suave text-tinta-suave"><td className="py-1 pr-2">{Y - 1}</td>{previo.map((v, i) => <td key={i} className="px-1 py-1 text-right tabular-nums">{v}</td>)}<td className="py-1 pl-2 text-right tabular-nums">{num(tot(previo, 12))}</td></tr>
              <tr className="border-t border-borde-suave"><td className="py-1 pr-2 text-tinta-suave">Variación</td>{actual.map((v, i) => { const p = previo[i] ?? 0; const d = v == null || !p ? null : (v - p) / p; return <td key={i} className={cx('px-1 py-1 text-right tabular-nums', d == null ? 'text-tinta-tenue' : d > 0 ? 'text-verde' : d < 0 ? 'text-rojo' : '')}>{d == null ? '—' : `${d > 0 ? '▲' : d < 0 ? '▼' : ''}${Math.round(Math.abs(d) * 100)}%`}</td>; })}<td /></tr>
            </tbody>
          </table>
        </div>
      </Tarjeta>
    </div>
  );
}

/* ------------------------------------ 2. Asignaciones ------------------------------------ */
function Asignaciones({ casos, anio, mes }: { casos: Caso[]; anio: string; mes: string }) {
  const { hoy } = useDatos();
  const Y = anio || hoy.slice(0, 4);
  const delAnio = casos.filter((c) => c.fechaAsignacion.startsWith(Y) && (!mes || c.fechaAsignacion.slice(5, 7) === mes));
  const porReg = REGIONALES.map((r, i) => ({ nombre: r, valor: delAnio.filter((c) => c.regional === r).length, color: SERIE[i] }));
  return (
    <div className="space-y-5">
      <TendenciaAnual casos={casos} anio={anio} mes={mes} fecha={(c) => c.fechaAsignacion} nombre="Asignados" color={SERIE[0]} explicacion="Casos que asignó el banco cada mes (fecha de asignación). Línea punteada: mismo mes del año anterior. ▲ creció · ▼ disminuyó." />
      <Tarjeta titulo={`Asignación por regional · ${mes ? `${MES_CORTO[Number(mes) - 1]} ` : ''}${Y}`}><Arbol datos={porReg.filter((x) => x.valor)} /></Tarjeta>
    </div>
  );
}

/* ------------------------------------ 3. Finalizados ------------------------------------ */
/** Finalizado = como lo ve el banco: RADICACIÓN de la mutación catastral (cierra el ANS de 90 días). */
function Finalizados({ casos, anio, mes }: { casos: Caso[]; anio: string; mes: string }) {
  const { hoy, derivados } = useDatos();
  const Y = anio || hoy.slice(0, 4);
  const fin = casos.filter((c) => c.hitos.solicitudMutacion && c.estado !== 'DESISTIDO');
  const delPeriodo = fin.filter((c) => c.hitos.solicitudMutacion!.startsWith(Y) && (!mes || c.hitos.solicitudMutacion!.slice(5, 7) === mes));
  const porReg = REGIONALES.map((r, i) => ({ nombre: r, valor: Math.round(prom(delPeriodo.filter((c) => c.regional === r).map((c) => derivados.get(c.codigo)!.tiempos.total))), color: SERIE[i] }));
  return (
    <div className="space-y-5">
      <Lectura>Un caso queda <b>finalizado para el banco</b> el día que se <b>radica la mutación catastral</b> (así lo marca Bizagi y ahí cierra el ANS de {META_CONTRACTUAL} días). La mutación finalizada es un momento posterior que GPA sigue hasta el cierre, pero no cuenta aquí.</Lectura>
      <TendenciaAnual casos={fin} anio={anio} mes={mes} fecha={(c) => c.hitos.solicitudMutacion} nombre="Finalizados" color={SERIE[2]} explicacion="Casos que radicaron la mutación catastral cada mes. Línea punteada: mismo mes del año anterior." />
      <div><h3 className="mb-2 text-sm font-semibold">Días de gestión promedio de los finalizados de {mes ? `${MES_CORTO[Number(mes) - 1]} ` : ''}{Y}</h3><DiasPorActor casos={delPeriodo} /></div>
      <Tarjeta titulo={`Días hábiles promedio por regional · ${Y}`}><Arbol datos={porReg.filter((x) => x.valor)} formato={(n) => `${num(n)} d`} /></Tarjeta>
    </div>
  );
}

/* ------------------------------------ 4. Regional ------------------------------------ */
/**
 * Por regional: casos que REQUIEREN GESTIÓN (en trámite y suspendidos; los radicados en seguimiento de mutación
 * cuentan como en trámite). «ANS vencido / en riesgo» se mide solo en los que aún no radican la mutación.
 * Clic en cualquier número o municipio para ver esos casos.
 */
function Regional({ casos, modo }: { casos: Caso[]; modo: Modo }) {
  const { derivados } = useDatos();
  const [est, setEst] = useState<'' | 'EN TRÁMITE' | 'SUSPENDIDO'>('');
  const [ver, setVer] = useState<{ titulo: string; lista: Caso[] } | null>(null);
  const base = casos.filter(requiereSeguimiento);
  const enTramite = base.filter((c) => c.estado !== 'SUSPENDIDO'), susp = base.filter((c) => c.estado === 'SUSPENDIDO');
  const activos = est === 'SUSPENDIDO' ? susp : est === 'EN TRÁMITE' ? enTramite : base;
  const a90 = (c: Caso) => (c.hitos.solicitudMutacion ? 'Radicado' : alerta90(derivados.get(c.codigo)!));
  const porMun = new Map<string, Caso[]>(); for (const c of activos) porMun.set(c.municipio, [...(porMun.get(c.municipio) ?? []), c]);
  const puntos = [...porMun.entries()].filter(([k]) => COORDENADAS[k]).map(([k, xs]) => ({ nombre: k.split(',')[0], clave: k, lat: COORDENADAS[k][0], lon: COORDENADAS[k][1], valor: xs.length, vencidos: xs.filter((c) => a90(c) === 'Vencido').length, riesgo: xs.filter((c) => a90(c) === 'En riesgo').length }));
  const sinMapa = [...porMun.entries()].filter(([k]) => !COORDENADAS[k]).reduce((s, [, v]) => s + v.length, 0);
  const abrir = (titulo: string, lista: Caso[]) => { setVer({ titulo, lista }); setTimeout(() => document.getElementById('lista-regional')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); };
  const Num = ({ xs, t, cls }: { xs: Caso[]; t: string; cls?: string }) => <button onClick={() => abrir(t, xs)} disabled={!xs.length} className={cx('rounded px-1.5 tabular-nums hover:bg-primario-suave hover:underline disabled:no-underline disabled:hover:bg-transparent', cls)}>{xs.length}</button>;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1.5">
          {([['', `Todos los que requieren gestión (${base.length})`], ['EN TRÁMITE', `En trámite (${enTramite.length})`], ['SUSPENDIDO', `Suspendidos (${susp.length})`]] as const).map(([k, t]) => <button key={k} onClick={() => setEst(k)} className={cx('rounded-full px-3 py-1.5 text-xs font-medium', est === k ? 'bg-tinta text-white' : 'bg-white text-tinta-suave ring-1 ring-borde hover:text-tinta')}>{t}</button>)}
        </div>
        <span className="ml-auto rounded-lg bg-primario-suave px-3 py-1.5 text-sm"><b className="tabular-nums text-primario">{num(activos.length)}</b> casos en {new Set(activos.map((c) => c.regional)).size} regionales y {porMun.size} municipios</span>
      </div>
      <Lectura>Aquí se miden los casos que <b>requieren gestión</b>: en trámite (incluye los que ya radicaron la mutación y siguen en seguimiento) y suspendidos. «ANS vencido» y «en riesgo» se calculan sobre los que aún no radican la mutación (más de {META_CONTRACTUAL} o entre {TIEMPOS.riesgoAns} y {META_CONTRACTUAL} días calendario desde la asignación). Haz clic en un número o en un municipio del mapa para ver esos casos.</Lectura>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Tarjeta titulo="Mapa de casos por municipio" sub={`Rueda del mouse o botones para acercar; arrastra para moverte.${sinMapa ? ` ${sinMapa} casos de municipios sin coordenadas están en la tabla.` : ''}`}>
          <MapaInteractivo puntos={puntos} contorno={CONTORNO_COLOMBIA} onClick={(k) => abrir(`Municipio ${k}`, porMun.get(k) ?? [])} />
        </Tarjeta>
        <Tarjeta titulo="Por regional" cuerpo="p-0">
          <table className="w-full text-sm">
            <thead className="bg-fondo text-xs text-tinta-suave"><tr>{['Regional', 'Casos', 'ANS vencido', 'En riesgo', 'Seguim. vencido', 'Días háb. prom.'].map((h, i) => <th key={h} className={cx('px-3 py-2 font-medium', i ? 'text-right' : 'text-left')}>{h}</th>)}</tr></thead>
            <tbody>
              {REGIONALES.map((r) => {
                const xs = activos.filter((c) => c.regional === r);
                return (
                  <tr key={r} className="border-t border-borde-suave">
                    <td className="px-3 py-2 font-medium">{r}</td>
                    <td className="px-3 py-2 text-right"><Num xs={xs} t={`${r}: casos`} /></td>
                    <td className="px-3 py-2 text-right"><Num xs={xs.filter((c) => a90(c) === 'Vencido')} t={`${r}: ANS contractual vencido`} cls="text-rojo" /></td>
                    <td className="px-3 py-2 text-right"><Num xs={xs.filter((c) => a90(c) === 'En riesgo')} t={`${r}: ANS en riesgo`} cls="text-amber-700" /></td>
                    <td className="px-3 py-2 text-right"><Num xs={xs.filter((c) => derivados.get(c.codigo)?.alerta === 'Seguimiento Vencido')} t={`${r}: seguimiento vencido`} cls="text-rojo" /></td>
                    <td className="px-3 py-2 text-right tabular-nums">{num(prom(xs.map((c) => derivados.get(c.codigo)!.tiempos.total)), 1)}</td>
                  </tr>
                );
              })}
              <tr className="border-t border-borde bg-fondo font-semibold"><td className="px-3 py-2">Total</td><td className="px-3 py-2 text-right"><Num xs={activos} t="Todas las regionales" /></td><td className="px-3 py-2 text-right"><Num xs={activos.filter((c) => a90(c) === 'Vencido')} t="ANS vencido" cls="text-rojo" /></td><td className="px-3 py-2 text-right"><Num xs={activos.filter((c) => a90(c) === 'En riesgo')} t="ANS en riesgo" cls="text-amber-700" /></td><td className="px-3 py-2 text-right"><Num xs={activos.filter((c) => derivados.get(c.codigo)?.alerta === 'Seguimiento Vencido')} t="Seguimiento vencido" cls="text-rojo" /></td><td /></tr>
            </tbody>
          </table>
          <div className="border-t border-borde-suave p-4"><h4 className="mb-2 text-xs font-semibold text-tinta-suave">Municipios con más casos (clic para verlos)</h4><BarrasH datos={[...porMun.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 8).map(([k, v]) => ({ etiqueta: k, valor: v.length, clave: k }))} onClick={(k) => abrir(`Municipio ${k}`, porMun.get(k) ?? [])} /></div>
        </Tarjeta>
      </div>
      {ver && (
        <div id="lista-regional">
          <Tarjeta titulo={`${ver.titulo} · ${num(ver.lista.length)} casos`} acciones={<button onClick={() => setVer(null)} className="text-sm text-tinta-suave hover:text-tinta">Cerrar</button>} cuerpo="p-0">
            <TablaCasos comentariosInternos={modo !== 'banco'} casos={ver.lista} columnas={['codigo', 'prg', 'matricula', 'locatario', 'ciudad', 'estado', 'actividad', 'responsable', ...(modo === 'gpa' ? ['analista' as const, 'alerta' as const] : []), 'dias']} hrefCaso={(c) => (modo === 'banco' ? `/banco?caso=${c.codigo}` : `/inmuebles/caso?id=${c.codigo}`)} ordenInicial="dias" />
          </Tarjeta>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------ 5. Estadísticas ------------------------------------ */
/** Contratos distintos por mes: solo para visualizar junto a los PRG. */
const contratosPorMes = (casos: Caso[], f: (c: Caso) => string | null | undefined) => { const m: Record<string, Set<string>> = {}; for (const c of casos) { const k = mesDe(f(c)); if (k) (m[k] ??= new Set()).add(contratoDe(c)); } return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.size])) as Record<string, number>; };

function Estadisticas({ casos }: { casos: Caso[] }) {
  const { hoy } = useDatos();
  const meses = ultimosMeses(hoy, 12);
  const series: { t: string; f: (c: Caso) => string | null | undefined; color: string; doble?: boolean }[] = [
    { t: 'Asignaciones', f: (c) => c.fechaAsignacion, color: SERIE[0] },
    { t: 'Recepción de documentos', f: (c) => c.hitos.finEntregaDocs, color: SERIE[1], doble: true },
    { t: 'Boletas de registro (ingreso a registro)', f: (c) => c.hitos.ingresoRegistro, color: SERIE[4] },
    { t: 'Radicaciones de mutación catastral (finalizados)', f: (c) => c.hitos.solicitudMutacion, color: SERIE[2] },
  ];
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {series.map((s) => { const m = contarPorMes(casos, s.f); const t = meses.reduce((a, k) => a + (m[k] ?? 0), 0); const con = s.doble ? contratosPorMes(casos, s.f) : null; return <Kpi key={s.t} etiqueta={s.t} valor={num(t)} sub={`promedio ${num(t / 12, 1)} / mes${con ? ` · ${num(meses.reduce((a, k) => a + (con[k] ?? 0), 0))} por contrato` : ''}`} />; })}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        {series.map((s) => {
          const m = contarPorMes(casos, s.f);
          const con = s.doble ? contratosPorMes(casos, s.f) : null;
          return (
            <Tarjeta key={s.t} titulo={`${s.t} por mes`} sub={con ? 'Últimos 12 meses, por PRG y por contrato solo para visualizar: la medición sigue por PRG. Gris: mismo mes del año anterior, por PRG.' : 'Barras: últimos 12 meses · gris: mismo mes del año anterior.'}>
              <Barras categorias={meses} etiquetasX={meses.map(etiquetaMes)} series={[{ id: 'ant', nombre: 'Año anterior', color: '#c5ccd8' }, { id: 'act', nombre: con ? 'Por PRG' : 'Este periodo', color: s.color }, ...(con ? [{ id: 'con', nombre: 'Por contrato', color: SERIE[2] }] : [])]} valores={{ ant: meses.map((k) => m[menosUnAnio(k)] ?? 0), act: meses.map((k) => m[k] ?? 0), ...(con ? { con: meses.map((k) => con[k] ?? 0) } : {}) }} alto={190} />
            </Tarjeta>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------ 6. ANS ------------------------------------ */
/**
 * Proyección de facturación (coordinación): la factura se causa al llegar a «Seguimiento registro EP». Con el motor
 * predictivo se estima en qué mes llega cada caso abierto, por etapa, y qué casos empujar para que entren este mes.
 */
function ProyeccionFacturacion({ casos }: { casos: Caso[] }) {
  const { derivados, hoy } = useDatos();
  const abiertos = casos.filter((c) => requiereSeguimiento(c) && !c.hitos.ingresoRegistro && c.estado !== 'DESISTIDO');
  const conF = abiertos.map((c) => ({ c, f: derivados.get(c.codigo)?.pronostico?.facturacionProbable, faltan: derivados.get(c.codigo)?.pronostico?.faltanHabiles ?? 999 })).filter((x): x is { c: Caso; f: string; faltan: number } => !!x.f);
  const meses = Array.from({ length: 4 }, (_, i) => { const [y, m] = hoy.split('-').map(Number); const d = new Date(y, m - 1 + i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  const porMes = meses.map((mm) => { const xs = conF.filter((x) => x.f.startsWith(mm)); return { mm, n: xs.length, valor: xs.length * tarifaPara(`${mm}-01`), porEtapa: ETAPAS.map((e) => xs.filter((x) => ACT[x.c.actividadId].etapa === e).length) }; });
  // Mes objetivo: el actual; si le quedan 5 días hábiles o menos, el siguiente.
  const finDe = (mm: string) => new Date(Number(mm.slice(0, 4)), Number(mm.slice(5, 7)), 0).toISOString().slice(0, 10);
  const quedanActual = Math.max(0, diasHabiles(hoy, finDe(meses[0])));
  const iObj = quedanActual <= 5 ? 1 : 0;
  const habilesMes = Math.max(0, diasHabiles(hoy, finDe(meses[iObj])));
  const nombreObj = `${MES_CORTO[Number(meses[iObj].slice(5)) - 1]} ${meses[iObj].slice(0, 4)}`;
  // Para presionar: los que llegarían el mes siguiente al objetivo pero les falta poco: si se aceleran, se facturan en el mes objetivo.
  const presionar = conF.filter((x) => x.f.startsWith(meses[iObj + 1]) && x.faltan <= habilesMes + 5).sort((a, b) => a.faltan - b.faltan);
  const pendientesFacturar = casos.filter((c) => c.hitos.ingresoRegistro && !c.facturado && c.estado !== 'DESISTIDO');
  return (
    <Tarjeta titulo="Proyección de facturación" sub={`Se factura al llegar a «Seguimiento registro EP» (${pesos(tarifaPara(hoy))} antes de IVA por caso). Estimado con la duración real de cada actividad; se recalcula cada día.`}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi etiqueta="Ya causados sin facturar" valor={num(pendientesFacturar.length)} tono="verde" icono="check" sub={pesos(pendientesFacturar.reduce((s, c) => s + (c.honorarios ?? tarifaPara(c.hitos.ingresoRegistro!)), 0))} />
        {porMes.map((p, i) => <Kpi key={p.mm} etiqueta={`${i === 0 ? 'Este mes' : 'Proyectado'} · ${MES_CORTO[Number(p.mm.slice(5)) - 1]} ${p.mm.slice(0, 4)}`} valor={num(p.n)} tono={i === 0 ? 'azul' : 'neutro'} icono="calendar" sub={pesos(p.valor)} />)}
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-fondo text-xs text-tinta-suave"><tr><th className="px-3 py-2 text-left font-medium">Etapa actual del caso</th>{porMes.map((p) => <th key={p.mm} className="px-3 py-2 text-right font-medium">{MES_CORTO[Number(p.mm.slice(5)) - 1]} {p.mm.slice(2, 4)}</th>)}</tr></thead>
          <tbody>{ETAPAS.map((e, i) => porMes.some((p) => p.porEtapa[i]) && <tr key={e} className="border-t border-borde-suave"><td className="px-3 py-1.5">{ETAPA_CORTA[e]}</td>{porMes.map((p) => <td key={p.mm} className="px-3 py-1.5 text-right tabular-nums">{p.porEtapa[i] || '·'}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <div className="mt-4">
        <div className="mb-1.5 text-sm font-semibold">Dónde presionar para facturar más en {nombreObj} ({presionar.length})</div>
        <p className="mb-2 text-xs text-tinta-suave">Casos que llegarían a registro un mes después pero les falta poco: si se aceleran (firmas, notaría, rentas), se facturan en {nombreObj}. Hay {habilesMes} días hábiles hasta el cierre de {nombreObj}.</p>
        {presionar.length ? (
          <div className="max-h-[280px] overflow-auto rounded-lg border border-borde-suave">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-fondo text-left text-xs text-tinta-suave"><tr>{['Contrato', 'Actividad', 'Responsable', 'Le faltan', 'Llegaría', 'Valor', 'Último comentario'].map((h) => <th key={h} className="px-3 py-1.5 font-medium">{h}</th>)}</tr></thead>
              <tbody>{presionar.slice(0, 40).map(({ c, f, faltan }) => (
                <tr key={c.codigo} className="border-t border-borde-suave">
                  <td className="px-3 py-1.5"><RefCaso c={c} href={`/inmuebles/caso?id=${c.codigo}`} /></td>
                  <td className="px-3 py-1.5 text-xs">{ACT[c.actividadId].nombre}</td>
                  <td className="px-3 py-1.5 text-xs">{RESPONSABLE_NOMBRE[ACT[c.actividadId].responsable]}</td>
                  <td className="px-3 py-1.5 tabular-nums">{faltan} d háb.</td>
                  <td className="px-3 py-1.5 tabular-nums">{fmt(f)}</td>
                  <td className="px-3 py-1.5 tabular-nums">{pesos(tarifaPara(hoy))}</td>
                      <td className="px-3 py-1.5"><CeldaComentario c={c} /></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className="text-sm text-tinta-suave">No hay casos cerca de entrar este mes.</p>}
      </div>
    </Tarjeta>
  );
}

function ANS({ casos, modo }: { casos: Caso[]; modo?: Modo }) {
  const { hoy, derivados } = useDatos();
  const meses = ultimosMeses(hoy, 12);
  const fin = casos.filter((c) => c.hitos.solicitudMutacion && c.estado !== 'DESISTIDO');
  const cumpleC = fin.filter((c) => derivados.get(c.codigo)!.ans.cumpleContractual);
  const cumpleG = fin.filter((c) => derivados.get(c.codigo)!.ans.cumpleGPA);
  const porMes = (xs: Caso[]) => contarPorMes(xs, (c) => c.hitos.solicitudMutacion);
  const mF = porMes(fin), mC = porMes(cumpleC), mG = porMes(cumpleG);
  // Cuellos de botella: días promedio por etapa en los finalizados y % del total
  const etapaDias = ETAPAS.map((e) => {
    const xs = fin.map((c) => c.historial.filter((t) => ACT[t.actividadId].etapa === e && t.actividadId !== 'mutacion-radicada' && t.actividadId !== 'mutacion-finalizada').reduce((s, t) => s + Math.max(0, aDia(t.salida ?? hoy) - aDia(t.entrada)), 0));
    return { e, p: prom(xs) };
  });
  const totalE = etapaDias.reduce((s, x) => s + x.p, 0) || 1;
  const peor = [...etapaDias].sort((a, b) => b.p - a.p)[0];
  const actorTot = ACTORES.filter((a) => a !== 'CATASTRO').map((a) => ({ a, v: fin.reduce((s, c) => s + derivados.get(c.codigo)!.tiempos[a], 0) }));
  const sumA = actorTot.reduce((s, x) => s + x.v, 0) || 1;
  const bloque = (t: string, meta: string, cumplen: Caso[], m: Record<string, number>, prome: string) => (
    <Tarjeta titulo={t} sub={meta}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi etiqueta="% cumplimiento" valor={pct(cumplen.length / Math.max(1, fin.length))} tono={cumplen.length / Math.max(1, fin.length) >= 0.8 ? 'verde' : 'rojo'} />
        <Kpi etiqueta="Finalizados" valor={num(fin.length)} />
        <Kpi etiqueta="Cumplieron" valor={num(cumplen.length)} tono="verde" />
        <Kpi etiqueta="Fuera de meta" valor={num(fin.length - cumplen.length)} tono="rojo" sub={prome} />
      </div>
      <div className="mt-4">
        <Barras categorias={meses} etiquetasX={meses.map(etiquetaMes)} series={[{ id: 'f', nombre: 'Finalizados', color: '#c5ccd8' }, { id: 'c', nombre: 'Cumplieron', color: ESTADO_COLOR.bueno }]} valores={{ f: meses.map((k) => mF[k] ?? 0), c: meses.map((k) => m[k] ?? 0) }} alto={200} />
        <div className="mt-2 grid grid-cols-6 gap-1 text-center text-[11px] text-tinta-suave md:grid-cols-12">{meses.map((k) => <div key={k}><div className="font-medium tabular-nums text-tinta">{mF[k] ? pct((m[k] ?? 0) / mF[k]) : '—'}</div>{etiquetaMes(k)}</div>)}</div>
      </div>
    </Tarjeta>
  );
  return (
    <div className="space-y-5">
      <Lectura>
        El cumplimiento del ANS contractual es <b>{pct(cumpleC.length / Math.max(1, fin.length))}</b> y el de la meta operativa de GPA es <b>{pct(cumpleG.length / Math.max(1, fin.length))}</b>. La etapa que más pesa es <b>{ETAPA_CORTA[peor.e]}</b> ({pct(peor.p / totalE)} del tiempo de un caso). Por actor, el locatario concentra el {pct((actorTot.find((x) => x.a === 'LOCATARIO')?.v ?? 0) / sumA)} de los días hábiles y GPA el {pct((actorTot.find((x) => x.a === 'GPA')?.v ?? 0) / sumA)}.
      </Lectura>
      {bloque(`1. ANS contractual (${META_CONTRACTUAL} días calendario)`, 'De la fecha de asignación a la radicación de la mutación catastral, con todos los actores.', cumpleC, mC, `prom. ${num(prom(fin.map((c) => derivados.get(c.codigo)!.ans.diasCalendario)), 1)} días calendario`)}
      {bloque(`2. Desempeño operativo GPA (${META_GPA} días hábiles)`, 'Solo el tiempo atribuible a GPA: excluye locatario, banco, notaría y registro.', cumpleG, mG, `prom. ${num(prom(fin.map((c) => derivados.get(c.codigo)!.tiempos.GPA)), 1)} días hábiles`)}
      {modo === 'gpa' && <ProyeccionFacturacion casos={casos} />}
      <Tarjeta titulo="3. Análisis de cuellos de botella">
        <BarrasH datos={etapaDias.map((x) => ({ etiqueta: ETAPA_CORTA[x.e], valor: Math.round(x.p), sub: pct(x.p / totalE) }))} color={SERIE[1]} formato={(n) => `${n} d`} />
      </Tarjeta>
    </div>
  );
}

/* ------------------------------------ 7. Evolución de casos (lunes a lunes) ------------------------------------ */
function Evolucion({ casos, modo, hasta }: { casos: Caso[]; modo: Modo; hasta?: string }) {
  return <EvolucionCasos casos={casos} modo={modo} hasta={hasta} />;
}

/** Último día del periodo elegido en los filtros (año y/o mes); la evolución termina ahí. */
const finPeriodo = (anio: string, mes: string): string | undefined => {
  if (!anio && !mes) return undefined;
  const y = Number(anio || new Date().getFullYear()), m = mes ? Number(mes) : 12;
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

/* ------------------------------------ 8. Informe descargable ------------------------------------ */
/** Hoja aparte del informe: los casos que superaron el tiempo de la etapa, por actividad. La ve también el banco. */
const filasEstacionados = (lista: Caso[], hoy: string, normas: ReturnType<typeof useDatos>['normasEtapa']) => [
  ['# CONTRATO LEASING', 'PRG ACTUAL', 'MATRÍCULA', 'LOCATARIO', 'ETAPA', 'ACTIVIDAD ACTUAL', 'RESPONSABLE', 'DÍAS HÁBILES EN LA ETAPA', 'SE ESTACIONA DESDE (DÍAS HÁBILES)'],
  ...lista.filter((c) => c.estado === 'EN TRÁMITE' || c.estado === 'SUSPENDIDO').map((c) => ({ c, e: estadoEtapa(c, hoy, normas) })).filter((x) => x.e.nivel === 'ESTACIONADO')
    .sort((a, b) => ACT[a.c.actividadId].nombre.localeCompare(ACT[b.c.actividadId].nombre) || b.e.lleva - a.e.lleva)
    .map(({ c, e }) => [c.contratos.join(' - '), prgActual(c), c.matricula, c.locatario, ACT[c.actividadId].etapa, ACT[c.actividadId].nombre, RESPONSABLE_NOMBRE[ACT[c.actividadId].responsable], e.lleva, e.umbral]),
];

function Informe({ casos, modo }: { casos: Caso[]; modo: Modo }) {
  const { derivados, hoy, normasEtapa } = useDatos();
  const [estados, setEstados] = useState<Set<string>>(new Set(['EN TRÁMITE', 'SUSPENDIDO', 'FINALIZADO']));
  const [etapa, setEtapa] = useState('');
  // Comparativo quincenal: por defecto contra el último lunes de corte; se puede elegir otro o ninguno.
  const cortes = useMemo(() => cortesQuincenales(12, hoy).reverse(), [hoy]);
  const [corte, setCorte] = useState(cortes[0]);
  const lista = casos.filter((c) => estados.has(c.estado) && (!etapa || ACT[c.actividadId].etapa === etapa));
  const toggle = (e: string) => { const s = new Set(estados); s.has(e) ? s.delete(e) : s.add(e); setEstados(s); };
  return (
    <div className="space-y-5">
      <Tarjeta titulo="Informe descargable">
        <div className="flex flex-wrap items-center gap-2">
          {['EN TRÁMITE', 'SUSPENDIDO', 'FINALIZADO', 'DESISTIDO'].map((e) => <button key={e} onClick={() => toggle(e)} className={cx('rounded-full px-3 py-1.5 text-sm font-medium', estados.has(e) ? 'bg-primario text-white' : 'bg-fondo text-tinta-suave')}>{e}</button>)}
          <Selector value={etapa} onChange={(e) => setEtapa(e.target.value)} className="w-64"><option value="">Todas las etapas</option>{ETAPAS.map((e) => <option key={e}>{e}</option>)}</Selector>
          <Selector aria-label="Comparar contra el corte" value={corte} onChange={(e) => setCorte(e.target.value)} className="w-64"><option value="">Sin comparativo</option>{cortes.map((c) => <option key={c} value={c}>Comparar contra el lunes {fmt(c)}</option>)}</Selector>
          <Boton icono="download" className="ml-auto" onClick={() => descargarXlsx(`informe_finalizaciones_inmuebles_${hoy.split('-').reverse().join('-')}.xlsx`, [{ nombre: 'Informe', filas: filasInforme(lista, derivados, modo === 'gpa', false, { hoy, normas: normasEtapa, corte: corte || null }) }, { nombre: 'Estacionados', filas: filasEstacionados(lista, hoy, normasEtapa) }, hojaGraficos(lista, hoy, normasEtapa)])}>Descargar Excel ({num(lista.length)})</Boton>
        </div>
      </Tarjeta>
      <Tarjeta cuerpo="p-0"><TablaCasos comentariosInternos={modo !== 'banco'} casos={lista} columnas={['codigo', 'prg', 'asignacion', 'matricula', 'ciudad', 'regional', 'locatario', 'documento', 'estado', 'etapa', 'actividad', 'responsable']} hrefCaso={(c) => (modo === 'banco' ? `/banco?caso=${c.codigo}` : `/inmuebles/caso?id=${c.codigo}`)} ordenInicial="codigo" /></Tarjeta>
    </div>
  );
}

/* ------------------------------------ Contenedor ------------------------------------ */
export const TABS_TABLERO: { id: TabTablero; t: string; icono: string }[] = [
  { id: 'general', t: 'Status general', icono: 'home' },
  { id: 'asignaciones', t: 'Asignaciones', icono: 'inbox' },
  { id: 'finalizados', t: 'Finalizados', icono: 'check' },
  { id: 'regional', t: 'Por regional', icono: 'map' },
  { id: 'estadisticas', t: 'Estadísticas', icono: 'chart' },
  { id: 'ans', t: 'ANS', icono: 'shield' },
  { id: 'evolucion', t: 'Evolución de casos', icono: 'refresh' },
  { id: 'informe', t: 'Informe descargable', icono: 'download' },
];

export function Tableros({ modo, tabInicial = 'general', filtroCaso }: { modo: Modo; tabInicial?: TabTablero; /** Supervisión: solo los casos de un colaborador o equipo. */ filtroCaso?: Filtro }) {
  const { casos: todosLosCasos, usuarios } = useDatos();
  const casos = useMemo(() => (filtroCaso ? todosLosCasos.filter(pasaFiltro(filtroCaso, usuarios)) : todosLosCasos), [todosLosCasos, filtroCaso, usuarios]);
  const [tab, setTab] = useState<TabTablero>(tabInicial);
  // Filtros comunes a todos los tableros (decisión 28-oct): año, mes, etapa, etapa Bizagi y actividad del locatario,
  // además de regional y tipo de contrato. Año y mes se miden sobre la fecha elegida (asignación o radicación).
  // Ajustes 29-oct: también estado del caso, responsable, tipo de alerta y búsqueda; aplican a TODOS los tableros.
  const VACIO = { regional: '', tipo: '', anio: '', mes: '', fecha: 'asignacion' as 'asignacion' | 'radicacion', etapa: '', bizagi: '', actividad: '', estado: '', responsable: '', alerta: '', q: '' };
  const [f, setF] = useState(VACIO);
  const { derivados } = useDatos();
  const anios = useMemo(() => [...new Set(casos.map((c) => c.fechaAsignacion.slice(0, 4)))].sort().reverse(), [casos]);
  const qn = f.q.replace(/\s/g, '').toUpperCase();
  const sinFecha = useMemo(() => casos.filter((c) => (!f.regional || c.regional === f.regional) && (!f.tipo || c.tipoContrato === f.tipo) && (!f.etapa || ACT[c.actividadId].etapa === f.etapa) && (!f.bizagi || etapaBizagi(c.actividadId) === f.bizagi) && (!f.actividad || c.actividadId === f.actividad)
    && pasaEstado(c, f.estado) && (!f.responsable || ACT[c.actividadId].responsable === f.responsable) && pasaAlerta(c, derivados.get(c.codigo), f.alerta)
    && (!qn || c.contratos.some((k) => k.includes(qn)) || c.matricula.toUpperCase().replace(/\s/g, '').includes(qn) || c.prgs.some((p) => p.prg.includes(qn)) || c.locatario.toUpperCase().replace(/\s/g, '').includes(qn))), [casos, f, derivados, qn]);
  const filtrados = useMemo(() => {
    if (!f.anio && !f.mes) return sinFecha;
    const pref = `${f.anio || '....'}-${f.mes || '..'}`;
    const re = new RegExp(`^${pref.replace(/\./g, '\\d')}`);
    return sinFecha.filter((c) => { const d = f.fecha === 'radicacion' ? c.hitos.solicitudMutacion : c.fechaAsignacion; return !!d && re.test(d); });
  }, [sinFecha, f]);
  const activos = Object.entries(f).filter(([k, v]) => k !== 'fecha' && v).length;
  // A la vista los filtros para decidir (periodo, estado, etapa, actividad, responsable, alerta); el resto en «Más filtros».
  const secundarios = [f.bizagi, f.regional, f.tipo, f.q].filter(Boolean).length;
  const [mas, setMas] = useState(false);
  const verMas = mas || secundarios > 0;
  // Actividades con su cantidad, solo las que existen en los casos (dentro de la etapa elegida).
  const porActividad = useMemo(() => { const m = new Map<string, number>(); for (const c of casos) m.set(c.actividadId, (m.get(c.actividadId) ?? 0) + 1); return m; }, [casos]);
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Pestanas activa={tab} onCambio={setTab} items={TABS_TABLERO} className="min-w-0 flex-1 overflow-x-auto" />
      </div>
      <div className="mb-5 space-y-2 rounded-xl border border-borde bg-white px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Icon n="filter" className="h-4 w-4 text-tinta-tenue" />
          <Selector value={f.anio} onChange={(e) => setF({ ...f, anio: e.target.value })} className="w-36" aria-label="Año"><option value="">Todos los años</option>{anios.map((a) => <option key={a}>{a}</option>)}</Selector>
          <Selector value={f.mes} onChange={(e) => setF({ ...f, mes: e.target.value })} className="w-40" aria-label="Mes"><option value="">Todos los meses</option>{MES_CORTO.map((m, i) => <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>)}</Selector>
          {(f.anio || f.mes) && <Selector value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value as 'asignacion' | 'radicacion' })} className="w-56" aria-label="Fecha de referencia"><option value="asignacion">por fecha de asignación</option><option value="radicacion">por fecha de radicación mutación</option></Selector>}
          <Selector value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value })} className="w-56" aria-label="Estado del caso"><option value="">Todos los estados</option>{OPCIONES_ESTADO.map((e) => <option key={e.k} value={e.k}>{e.nombre}</option>)}</Selector>
          <Selector value={f.etapa} onChange={(e) => setF({ ...f, etapa: e.target.value, actividad: '' })} className="w-44" aria-label="Etapa"><option value="">Todas las etapas</option>{ETAPAS.map((e) => <option key={e} value={e}>{ETAPA_CORTA[e]}</option>)}</Selector>
          <Selector value={f.actividad} onChange={(e) => setF({ ...f, actividad: e.target.value })} className="w-72" aria-label="Actividad del locatario"><option value="">Todas las actividades</option>{ACTIVIDADES.filter((a) => (!f.etapa || a.etapa === f.etapa) && (!f.bizagi || etapaBizagi(a.id) === f.bizagi) && (porActividad.has(a.id) || f.actividad === a.id)).map((a) => <option key={a.id} value={a.id}>{a.nombre} ({num(porActividad.get(a.id) ?? 0)})</option>)}</Selector>
          <Selector value={f.responsable} onChange={(e) => setF({ ...f, responsable: e.target.value })} className="w-52" aria-label="Responsable"><option value="">Todos los responsables</option>{ACTORES.map((r) => <option key={r} value={r}>{RESPONSABLE_NOMBRE[r]}</option>)}</Selector>
          <Selector value={f.alerta} onChange={(e) => setF({ ...f, alerta: e.target.value })} className="w-56" aria-label="Tipo de alerta"><option value="">Todas las alertas</option>{['Seguimiento', 'ANS contractual'].map((g) => <optgroup key={g} label={g}>{OPCIONES_ALERTA.filter((a) => a.grupo === g).map((a) => <option key={a.k} value={a.k}>{a.nombre}</option>)}</optgroup>)}</Selector>
          {!verMas && <button onClick={() => setMas(true)} className="rounded-lg px-2 py-1.5 text-sm font-medium text-primario hover:bg-primario-suave">+ Más filtros</button>}
          <QuitarFiltros activo={activos > 0} n={activos} onClick={() => { setF(VACIO); setMas(false); }} />
          <span className="ml-auto text-xs text-tinta-tenue">{num(filtrados.length)} casos · datos al {fmt(new Date().toISOString().slice(0, 10))}{tab === 'evolucion' && (f.anio || f.mes) ? ' · la evolución usa sus propios periodos' : ''}</span>
        </div>
        {verMas && (
          <div className="flex flex-wrap items-center gap-2 border-t border-borde-suave pt-2">
            <span className="text-xs font-medium text-tinta-tenue">Más filtros:</span>
            <Selector value={f.bizagi} onChange={(e) => setF({ ...f, bizagi: e.target.value })} className="w-60" aria-label="Etapa Bizagi"><option value="">Todas las etapas Bizagi</option>{ETAPAS_BIZAGI.map((e) => <option key={e}>{e}</option>)}</Selector>
            <Entrada value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Contrato, matrícula, PRG o locatario" className="w-60" />
            <Selector value={f.regional} onChange={(e) => setF({ ...f, regional: e.target.value })} className="w-52" aria-label="Regional"><option value="">Todas las regionales</option>{REGIONALES.map((r) => <option key={r}>{r}</option>)}</Selector>
            <Selector value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })} className="w-56" aria-label="Tipo de contrato"><option value="">LF y AO</option><option value="LF">Leasing financiero (LF)</option><option value="AO">Arrendamiento operativo (AO)</option></Selector>
            {!secundarios && <button onClick={() => setMas(false)} className="text-xs text-tinta-tenue hover:text-tinta">Ocultar</button>}
          </div>
        )}
      </div>
      {tab === 'general' && <General casos={filtrados} modo={modo} estado={f.estado} alerta={f.alerta} onEstado={(v) => setF({ ...f, estado: v })} onAlerta={(v) => setF({ ...f, alerta: v })} />}
      {/* Asignaciones y finalizados reciben todo el periodo para comparar el año elegido con el anterior. */}
      {tab === 'asignaciones' && <Asignaciones casos={sinFecha} anio={f.anio} mes={f.mes} />}
      {tab === 'finalizados' && <Finalizados casos={sinFecha} anio={f.anio} mes={f.mes} />}
      {tab === 'regional' && <Regional casos={filtrados} modo={modo} />}
      {tab === 'estadisticas' && <Estadisticas casos={filtrados} />}
      {tab === 'ans' && <ANS casos={filtrados} modo={modo} />}
      {tab === 'evolucion' && <Evolucion casos={sinFecha} modo={modo} hasta={finPeriodo(f.anio, f.mes)} />}
      {tab === 'informe' && <Informe casos={filtrados} modo={modo} />}
    </div>
  );
}

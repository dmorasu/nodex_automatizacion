'use client';
import { diasMutacion, TIEMPOS } from '@/lib/inmuebles/dominio/parametros';
import { RefCaso } from './casos';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ACT, ACTIVIDADES, ETAPA_CORTA } from '@/lib/inmuebles/dominio/actividades';
import { aDia, deDia, diasCalendario, diasHabiles, esHabil, fmt, fmtLargo, MES_CORTO, NOMBRE_MES } from '@/lib/inmuebles/dominio/calendario';
import { numContratos, requiereSeguimiento, META_CONTRACTUAL } from '@/lib/inmuebles/dominio/indicadores';
import { logroDe, metaDe, METRICA, sugerirMeta } from '@/lib/inmuebles/dominio/metas';
import type { Caso, Gestion, Hito, Usuario } from '@/lib/inmuebles/dominio/tipos';
import { EQUIPO_NOMBRE } from '@/lib/inmuebles/datos/catalogos';
import { descargarXlsx } from '@/lib/inmuebles/datos/excel';
import { actividadNombre, useDatos } from '@/components/inmuebles/store';
import { Barras, Lineas, SERIE } from './graficos';
import { Boton, cx, Kpi, num, pct, Selector, Tarjeta, QuitarFiltros } from './ui';

/**
 * Indicadores personales (decisiones 28-oct): cada persona ve solo lo suyo, filtrado por AÑO y MES:
 *  - qué hizo cada día, semana, mes o año (mapa de calor + detalle de las gestiones guardadas en la plataforma);
 *  - su meta del mes (la fija la coordinación; se sugiere con lo que tiene en fábrica);
 *  - lo que mide su etapa: embudo de contacto, o radicaciones y mutaciones finalizadas en catastro.
 */
const dia = (g: Gestion) => g.fechaReal ?? g.fecha.slice(0, 10);
const mediana = (v: number[]) => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const etiquetaMes = (m: string) => `${MES_CORTO[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
const lunesDe = (iso: string) => deDia(aDia(iso) - ((new Date(iso + 'T12:00').getDay() + 6) % 7));

interface Periodo { anio: string; mes: string } // mes '' = todo el año
const enPeriodo = (iso: string | undefined | null, p: Periodo) => !!iso && iso.startsWith(p.mes ? `${p.anio}-${p.mes}` : p.anio);

type GestionCaso = Gestion & { caso: Caso };
const tipoGestion = (g: Gestion) => (g.actividadNueva ? 'Cambio de actividad' : g.estadoNuevo ? 'Cambio de estado' : g.comentario.startsWith('Datos actualizados') ? 'Datos del caso' : g.comentario.startsWith('Reasignación') ? 'Reasignación' : 'Seguimiento');

/** Mapa de calor del año: cada cuadro es un día; más oscuro = más gestiones registradas. */
function MapaCalorAnio({ anio, porDia, sel, onSel, hoy }: { anio: string; porDia: Map<string, number>; sel: string | null; onSel: (d: string) => void; hoy: string }) {
  const ini = aDia(lunesDe(`${anio}-01-01`)), fin = aDia(`${anio}-12-31`);
  const semanas: string[][] = [];
  for (let d = ini; d <= fin; d += 7) semanas.push(Array.from({ length: 7 }, (_, k) => deDia(d + k)));
  const max = Math.max(1, ...porDia.values());
  const color = (n: number) => (!n ? '#eef1f5' : n / max > 0.66 ? '#7d6645' : n / max > 0.33 ? '#6d9be0' : n / max > 0.1 ? '#b9cff1' : '#dde7f7');
  return (
    <div className="overflow-x-auto">
      <div className="inline-flex gap-[3px]">
        <div className="mr-1 flex flex-col gap-[3px] pt-4 text-[9px] text-tinta-tenue">{['L', '', 'M', '', 'V', '', 'D'].map((t, i) => <div key={i} className="h-[11px] leading-[11px]">{t}</div>)}</div>
        {semanas.map((s, i) => (
          <div key={i} className="flex flex-col gap-[3px]">
            <div className="h-3 text-[9px] text-tinta-tenue">{s.find((d) => d.slice(8) === '01' && d.startsWith(anio)) ? MES_CORTO[Number(s.find((d) => d.slice(8) === '01')!.slice(5, 7)) - 1] : ''}</div>
            {s.map((d) => {
              const fuera = !d.startsWith(anio) || d > hoy;
              const n = porDia.get(d) ?? 0;
              return <button key={d} disabled={fuera} onClick={() => onSel(d)} title={`${fmt(d)}: ${n} ${n === 1 ? 'gestión' : 'gestiones'}`} className={cx('h-[11px] w-[11px] rounded-[2px]', sel === d && 'ring-2 ring-tinta ring-offset-1', fuera && 'opacity-20')} style={{ background: fuera ? '#f3f4f6' : color(n) }} />;
            })}
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-1 text-[10px] text-tinta-tenue">Menos {['#eef1f5', '#dde7f7', '#b9cff1', '#6d9be0', '#7d6645'].map((c) => <span key={c} className="h-[11px] w-[11px] rounded-[2px]" style={{ background: c }} />)} Más</div>
    </div>
  );
}

/** Lo que hizo la persona: mapa de calor, gráfica por día/semana/mes y el detalle de cada gestión guardada. */
function LoQueHice({ u, p }: { u: Usuario; p: Periodo }) {
  const { casos, hoy, usuarios } = useDatos();
  const [escala, setEscala] = useState<'dia' | 'semana' | 'mes'>(p.mes ? 'dia' : 'mes');
  const [sel, setSel] = useState<{ tipo: 'dia' | 'semana' | 'mes'; v: string } | null>(null);
  const todas: GestionCaso[] = useMemo(() => casos.flatMap((c) => c.gestiones.filter((g) => g.usuarioId === u.id && g.origen !== 'PORTAL' && g.origen !== 'SISTEMA').map((g) => ({ ...g, caso: c }))), [casos, u.id]);
  const delAnio = todas.filter((g) => dia(g).startsWith(p.anio));
  const porDiaAnio = useMemo(() => { const m = new Map<string, number>(); for (const g of delAnio) m.set(dia(g), (m.get(dia(g)) ?? 0) + 1); return m; }, [delAnio]);
  const delPeriodo = delAnio.filter((g) => enPeriodo(dia(g), p));
  const esc = p.mes ? escala : escala === 'dia' ? 'semana' : escala;
  const cats = useMemo(() => {
    if (esc === 'mes') return Array.from({ length: 12 }, (_, i) => `${p.anio}-${String(i + 1).padStart(2, '0')}`).filter((m) => m <= hoy.slice(0, 7));
    const ini = p.mes ? `${p.anio}-${p.mes}-01` : `${p.anio}-01-01`;
    const finMes = p.mes ? `${p.anio}-${p.mes}-${String(new Date(Number(p.anio), Number(p.mes), 0).getDate()).padStart(2, '0')}` : `${p.anio}-12-31`;
    const fin = finMes > hoy ? hoy : finMes;
    const out: string[] = [];
    if (esc === 'dia') { for (let d = aDia(ini); d <= aDia(fin); d++) if (esHabil(deDia(d))) out.push(deDia(d)); }
    else for (let d = aDia(lunesDe(ini)); d <= aDia(fin); d += 7) out.push(deDia(d));
    return out;
  }, [esc, p, hoy]);
  const clave = (iso: string) => (esc === 'dia' ? iso : esc === 'semana' ? lunesDe(iso) : iso.slice(0, 7));
  const valores = useMemo(() => {
    const seg = cats.map(() => 0), mov = cats.map(() => 0);
    for (const g of delPeriodo) { const i = cats.indexOf(clave(dia(g))); if (i < 0) continue; if (g.actividadNueva || g.estadoNuevo) mov[i]++; else seg[i]++; }
    return { seg, mov };
  }, [delPeriodo, cats]);
  const etq = (c: string) => (esc === 'mes' ? etiquetaMes(c) : esc === 'semana' ? `sem ${fmt(c).slice(0, 5)}` : fmt(c).slice(0, 5));
  const lista = (sel ? delAnio.filter((g) => (sel.tipo === 'dia' ? dia(g) === sel.v : sel.tipo === 'semana' ? lunesDe(dia(g)) === sel.v : dia(g).startsWith(sel.v))) : delPeriodo).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const tituloLista = sel ? (sel.tipo === 'dia' ? fmtLargo(sel.v) : sel.tipo === 'semana' ? `Semana del ${fmt(sel.v)}` : `${NOMBRE_MES[Number(sel.v.slice(5, 7)) - 1]} ${sel.v.slice(0, 4)}`) : p.mes ? `${NOMBRE_MES[Number(p.mes) - 1]} ${p.anio}` : `Año ${p.anio}`;
  const resumenTipos = Object.entries(lista.reduce<Record<string, number>>((m, g) => { const t = tipoGestion(g); m[t] = (m[t] ?? 0) + 1; return m; }, {}));
  const casosDistintos = new Set(lista.map((g) => g.caso.codigo)).size;
  const descargar = () => descargarXlsx(`mis_gestiones_${tituloLista.replace(/\W+/g, '_')}.xlsx`, [{ nombre: 'Gestiones', filas: [['Fecha', 'Hora', 'Caso', 'Locatario', 'Tipo', 'Actividad anterior', 'Actividad nueva', 'Estado nuevo', 'Comentario'], ...lista.map((g) => [dia(g), g.fecha.slice(11, 16), g.caso.codigo, g.caso.locatario, tipoGestion(g), g.actividadAnterior ? actividadNombre(g.actividadAnterior) : '', g.actividadNueva ? actividadNombre(g.actividadNueva) : '', g.estadoNuevo ?? '', g.comentario])], anchos: [12, 8, 10, 34, 18, 30, 30, 14, 80] }]);
  // Tus récords: mejor día, mejor mes y racha de días hábiles seguidos con gestión.
  const porDiaTodo = new Map<string, number>(); for (const g of todas) porDiaTodo.set(dia(g), (porDiaTodo.get(dia(g)) ?? 0) + 1);
  const porMesTodo = new Map<string, number>(); for (const g of todas) porMesTodo.set(dia(g).slice(0, 7), (porMesTodo.get(dia(g).slice(0, 7)) ?? 0) + 1);
  const mejorDia = [...porDiaTodo.entries()].sort((a, b) => b[1] - a[1])[0];
  const mejorMes = [...porMesTodo.entries()].sort((a, b) => b[1] - a[1])[0];
  const racha = (() => { let n = 0, d = aDia(hoy); if (!porDiaTodo.has(hoy)) d--; for (let k = 0; k < 400; k++, d--) { const iso = deDia(d); if (!esHabil(iso)) continue; if (porDiaTodo.has(iso)) n++; else break; } return n; })();
  const mesActual = porMesTodo.get(hoy.slice(0, 7)) ?? 0;
  // Mensaje del día: la persona sabe que la productividad se monitorea.
  const hoyN = todas.filter((g) => dia(g) === hoy).length;
  const promDia = (() => { const ds = new Map<string, number>(); for (const g of todas) { const d = dia(g); if (aDia(d) > aDia(hoy) - 30 && d < hoy) ds.set(d, (ds.get(d) ?? 0) + 1); } return ds.size ? [...ds.values()].reduce((a, b) => a + b, 0) / ds.size : 0; })();
  const animo = hoyN === 0 ? { e: '😟', t: 'Hoy no se evidencian gestiones registradas.', c: 'border-red-200 bg-red-50 text-red-900' }
    : hoyN < promDia * 0.6 ? { e: '😐', t: `Hoy llevas ${hoyN} ${hoyN === 1 ? 'gestión' : 'gestiones'}; tu promedio diario es ${promDia.toFixed(1)}.`, c: 'border-amber-200 bg-amber-50 text-amber-900' }
    : hoyN >= promDia * 1.2 ? { e: '🚀', t: `¡Gran día! Llevas ${hoyN} gestiones (tu promedio es ${promDia.toFixed(1)}).`, c: 'border-green-200 bg-green-50 text-green-900' }
    : { e: '🙂', t: `Vas bien: ${hoyN} gestiones hoy (tu promedio es ${promDia.toFixed(1)}).`, c: 'border-green-200 bg-green-50 text-green-900' };
  return (
    <Tarjeta titulo="Lo que hiciste">
      <div className="space-y-5">
        <div className={cx('flex items-center gap-3 rounded-xl border px-4 py-3 text-sm', animo.c)}>
          <span className="text-3xl" aria-hidden>{animo.e}</span>
          <div><b>{animo.t}</b><div className="text-xs opacity-80">La coordinación monitorea la productividad diaria: registra cada llamada, correo o avance en la plataforma (y cópialo en Bizagi).</div></div>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi etiqueta="🏆 Tu mejor día" valor={mejorDia ? num(mejorDia[1]) : '—'} icono="star" sub={mejorDia ? `gestiones el ${fmtLargo(mejorDia[0])}` : 'aún sin gestiones'} />
          <Kpi etiqueta="📅 Tu mejor mes" valor={mejorMes ? num(mejorMes[1]) : '—'} icono="calendar" sub={mejorMes ? `${NOMBRE_MES[Number(mejorMes[0].slice(5)) - 1]} ${mejorMes[0].slice(0, 4)}` : ''} />
          <Kpi etiqueta="🔥 Racha" valor={`${racha} ${racha === 1 ? 'día' : 'días'}`} icono="bolt" sub="días hábiles seguidos con gestión" />
          <Kpi etiqueta="Este mes" valor={num(mesActual)} icono="chart" sub={mejorMes && mesActual >= mejorMes[1] ? '¡Vas en tu mejor mes!' : mejorMes ? `te faltan ${mejorMes[1] - mesActual} para igualar tu mejor mes` : ''} />
        </div>
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm"><b className="tabular-nums">{num(delPeriodo.length)}</b> gestiones en {p.mes ? `${NOMBRE_MES[Number(p.mes) - 1]} ${p.anio}` : p.anio} · promedio <b className="tabular-nums">{(delPeriodo.length / Math.max(1, valores.seg.filter((_, i) => valores.seg[i] + valores.mov[i] > 0).length || 1)).toFixed(1)}</b> por {esc === 'dia' ? 'día con gestión' : esc === 'semana' ? 'semana' : 'mes'}</div>
            <div className="flex rounded-lg border border-borde bg-white p-0.5 text-xs">
              {([['dia', 'Por día'], ['semana', 'Por semana'], ['mes', 'Por mes']] as const).filter(([id]) => p.mes || id !== 'dia').map(([id, t]) => <button key={id} onClick={() => setEscala(id)} className={cx('rounded-md px-2.5 py-1 font-medium', esc === id ? 'bg-primario text-white' : 'text-tinta-suave')}>{t}</button>)}
            </div>
          </div>
          <Lineas categorias={cats} etiquetasX={cats.map(etq)} series={[{ id: 'yo', nombre: 'Tus gestiones', color: '#7d6645', valores: cats.map((_, i) => valores.seg[i] + valores.mov[i]) }]} alto={220} />
          <p className="mt-1 text-[11px] text-tinta-tenue">Gestiones que registraste en la plataforma. De tus {num(delPeriodo.length)} gestiones del periodo, {num(valores.mov.reduce((a, b) => a + b, 0))} movieron el caso de actividad o estado.</p>
        </div>
        <div className="flex justify-end"><Boton v="secundario" icono="download" onClick={descargar}>Descargar mis gestiones del periodo (Excel)</Boton></div>
      </div>
    </Tarjeta>
  );
}

/** Meta del equipo (resultado que mide su etapa) frente a lo logrado, mes a mes. */
function Meta({ u, p }: { u: Usuario; p: Periodo }) {
  const { casos, metas, usuarios, hoy } = useDatos();
  if (!u.grupo) return null;
  const m = METRICA[u.grupo];
  const meses = Array.from({ length: 12 }, (_, i) => `${p.anio}-${String(i + 1).padStart(2, '0')}`).filter((x) => x <= hoy.slice(0, 7));
  const logros = meses.map((mes) => casos.filter((c) => logroDe(c, u)?.startsWith(mes)).length);
  // Contacto: los contratos se muestran al lado solo para visualizar; la meta se sigue midiendo por PRG.
  const contratosMes = u.grupo === 'CONTACTO' ? meses.map((mes) => numContratos(casos.filter((c) => logroDe(c, u)?.startsWith(mes)))) : null;
  const metaMes = (mes: string) => metaDe(metas, u.id, mes)?.valor ?? sugerirMeta(casos, u, usuarios, mes).sugerida;
  const valMeta = meses.map(metaMes);
  const mesSel = p.mes ? `${p.anio}-${p.mes}` : hoy.slice(0, 7) <= `${p.anio}-12` ? hoy.slice(0, 7) : `${p.anio}-12`;
  const i = meses.indexOf(mesSel);
  const logrado = p.mes ? logros[i] ?? 0 : logros.reduce((a, b) => a + b, 0);
  const meta = p.mes ? valMeta[i] ?? metaMes(mesSel) : valMeta.reduce((a, b) => a + b, 0);
  const fijada = !!metaDe(metas, u.id, mesSel);
  return (
    <Tarjeta titulo={`${m.nombre} · tu meta`} sub={fijada || !p.mes ? undefined : "Meta sugerida"}>
      <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
        <div>
          <div className="text-xs text-tinta-suave">{p.mes ? `${NOMBRE_MES[Number(p.mes) - 1]} ${p.anio}` : `Año ${p.anio} (acumulado)`}</div>
          <div className="mt-1 text-4xl font-semibold tabular-nums">{logrado}<span className="ml-1 text-base font-normal text-tinta-tenue">/ {meta}</span></div>
          <div className="mt-2 h-2 rounded-full bg-fondo"><div className="h-full rounded-full" style={{ width: `${Math.min(100, (logrado / Math.max(1, meta)) * 100)}%`, background: logrado >= meta ? '#0ca30c' : '#7d6645' }} /></div>
          <div className="mt-1.5 text-xs text-tinta-suave">{logrado >= meta ? '¡Meta cumplida!' : `Faltan ${meta - logrado} ${m.unidad}.`}</div>
        </div>
        <Barras categorias={meses} etiquetasX={meses.map(etiquetaMes)} series={[{ id: 'l', nombre: contratosMes ? 'Logrado (por PRG)' : 'Logrado', color: SERIE[2] }, ...(contratosMes ? [{ id: 'c', nombre: 'Por contrato', color: SERIE[0] }] : []), { id: 'm', nombre: 'Meta', color: '#c9d3e0' }]} valores={{ l: logros, ...(contratosMes ? { c: contratosMes } : {}), m: valMeta }} alto={180} />
      </div>
    </Tarjeta>
  );
}

const PASOS: { t: string; h: Hito | 'asignacion'; desc: string }[] = [
  { t: 'Asignados', h: 'asignacion', desc: 'Casos que recibiste en contacto' },
  { t: 'Primer contacto', h: 'notificacionInicial', desc: 'Correo inicial y llamada' },
  { t: 'Contacto efectivo', h: 'contactoEfectivo', desc: 'El locatario respondió' },
  { t: 'Documentos recibidos', h: 'finEntregaDocs', desc: 'El locatario entregó los documentos' },
  { t: 'Documentos validados', h: 'finValidacionDocs', desc: 'Revisados por la abogada' },
];
const fueMioEnContacto = (c: Caso, u: Usuario) => c.historial.some((t) => t.analistaId === u.id && ACT[t.actividadId].etapa === 'CONTACTO CON EL LOCATARIO');

function Contacto({ u, p }: { u: Usuario; p: Periodo }) {
  const { casos, hoy } = useDatos();
  const mios = useMemo(() => casos.filter((c) => c.estado !== 'DESISTIDO' && enPeriodo(c.fechaAsignacion, p) && fueMioEnContacto(c, u)), [casos, u, p]);
  const f = (c: Caso, h: Hito | 'asignacion') => (h === 'asignacion' ? c.fechaAsignacion : c.hitos[h]);
  const pasos = PASOS.map((x, i) => {
    const llegaron = mios.filter((c) => f(c, x.h));
    const prev = i ? PASOS[i - 1].h : null;
    return { ...x, n: llegaron.length, med: prev ? mediana(llegaron.filter((c) => f(c, prev)).map((c) => diasHabiles(f(c, prev)!, f(c, x.h)!))) : null };
  });
  const gestionesPorCaso = mios.map((c) => c.gestiones.filter((g) => g.usuarioId === u.id && g.origen !== 'PORTAL' && dia(g) <= (c.hitos.finEntregaDocs ?? hoy)).length);
  const max = pasos[0].n || 1;
  return (
    <Tarjeta titulo="Embudo de contacto">
      <div className="space-y-2.5">
        {pasos.map((x, i) => (
          <div key={x.t} className="grid items-center gap-3 sm:grid-cols-[180px_minmax(0,1fr)_170px]">
            <div><div className="text-sm font-medium">{x.t}</div><div className="text-[11px] text-tinta-tenue">{x.desc}</div></div>
            <div className="h-7 rounded-md bg-fondo"><div className="flex h-full items-center rounded-md px-2 text-xs font-semibold text-white" style={{ width: `${Math.max(6, (x.n / max) * 100)}%`, background: SERIE[i === 3 ? 2 : 0], opacity: 1 - i * 0.1 }}>{num(x.n)}</div></div>
            <div className="text-xs text-tinta-suave">{i === 0 ? '100 %' : `${pct(x.n / max)} del total`}{x.med != null && <div className={cx(i === 3 && 'font-semibold text-tinta')}>{i === 3 ? 'El cliente tarda ' : ''}{x.med} d háb. desde el paso anterior</div>}</div>
          </div>
        ))}
      </div>
      <div className="mt-4 grid gap-3 border-t border-borde-suave pt-4 sm:grid-cols-2">
        <div className="rounded-lg bg-fondo p-3"><div className="text-2xl font-semibold tabular-nums">{mediana(gestionesPorCaso) ?? '—'}</div><div className="text-xs text-tinta-suave">gestiones de contacto por caso hasta recibir documentos (mediana)</div></div>
        <div className="rounded-lg bg-fondo p-3"><div className="text-2xl font-semibold tabular-nums">{pasos[3].med ?? '—'}<span className="ml-1 text-sm font-normal text-tinta-tenue">d háb.</span></div><div className="text-xs text-tinta-suave">tarda el cliente en entregar documentos desde el contacto efectivo</div></div>
      </div>
    </Tarjeta>
  );
}

/** Catastro: radicaciones y mutaciones finalizadas por día/mes, ANS de radicación y mutaciones fuera de 90 días. */
function Catastro({ u, p }: { u: Usuario; p: Periodo }) {
  const { casos, hoy, metas, usuarios } = useDatos();
  const [esc, setEsc] = useState<'dia' | 'mes'>(p.mes ? 'dia' : 'mes');
  const suyos = useMemo(() => casos.filter((c) => c.historial.some((t) => (t.actividadId === 'pendiente-radicacion' || t.actividadId === 'mutacion-radicada') && t.analistaId === u.id)), [casos, u.id]);
  const e = p.mes ? esc : 'mes';
  const cats = e === 'mes' ? Array.from({ length: 12 }, (_, i) => `${p.anio}-${String(i + 1).padStart(2, '0')}`).filter((m) => m <= hoy.slice(0, 7))
    : (() => { const out: string[] = []; const ini = aDia(`${p.anio}-${p.mes}-01`); for (let d = ini; deDia(d).startsWith(`${p.anio}-${p.mes}`) && deDia(d) <= hoy; d++) if (esHabil(deDia(d))) out.push(deDia(d)); return out; })();
  const cuenta = (h: Hito) => cats.map((k) => suyos.filter((c) => c.hitos[h] && (e === 'mes' ? c.hitos[h]!.startsWith(k) : c.hitos[h] === k)).length);
  const rad = cuenta('solicitudMutacion'), finz = cuenta('finMutacion');
  const radPer = suyos.filter((c) => enPeriodo(c.hitos.solicitudMutacion, p));
  const enAns = radPer.filter((c) => c.hitos.envioBuenRegistro && diasHabiles(c.hitos.envioBuenRegistro, c.hitos.solicitudMutacion!) <= TIEMPOS.ansRadicacion).length;
  // Productividad: lo que le entró a la etapa en el periodo frente a lo que sacó (la salida es la radicación; finalizar depende de catastro).
  const ingresaron = casos.filter((c) => { const t = c.historial.find((h) => ACT[h.actividadId].grupo === 'CATASTRO' && h.analistaId === u.id); return !!t && enPeriodo(t.entrada, p); }).length;
  const mesMeta = p.mes ? `${p.anio}-${p.mes}` : hoy.slice(0, 7);
  const metaMes = metaDe(metas, u.id, mesMeta)?.valor ?? sugerirMeta(casos, u, usuarios, mesMeta).sugerida;
  const radMes = suyos.filter((c) => c.hitos.solicitudMutacion?.startsWith(mesMeta)).length;
  const abiertas = suyos.filter((c) => c.actividadId === 'mutacion-radicada' && c.hitos.solicitudMutacion);
  const fuera90 = abiertas.filter((c) => diasMutacion(c.hitos.solicitudMutacion!, hoy) > TIEMPOS.mutacion);
  const proximas = abiertas.filter((c) => { const d = diasMutacion(c.hitos.solicitudMutacion!, hoy); return TIEMPOS.mutacion - d <= TIEMPOS.porVencerMutacion && d <= TIEMPOS.mutacion; });
  const etq = (k: string) => (e === 'mes' ? etiquetaMes(k) : fmt(k).slice(0, 5));
  const selector = p.mes && <div className="flex rounded-lg border border-borde bg-white p-0.5 text-xs">{([['dia', 'Por día'], ['mes', 'Por mes']] as const).map(([id, t]) => <button key={id} onClick={() => setEsc(id)} className={cx('rounded-md px-2.5 py-1 font-medium', e === id ? 'bg-primario text-white' : 'text-tinta-suave')}>{t}</button>)}</div>;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi etiqueta="Radicaciones en el periodo" valor={num(radPer.length)} tono="azul" icono="map" />
        <Kpi etiqueta="Meta de radicaciones" valor={`${num(radMes)} de ${num(metaMes)}`} tono={radMes >= metaMes ? 'verde' : 'ambar'} icono="flag" sub={`en ${NOMBRE_MES[Number(mesMeta.slice(5)) - 1]}`} />
        <Kpi etiqueta="Productividad" valor={`${num(ingresaron)} → ${num(radPer.length)}`} icono="layers" sub="ingresaron a la etapa → radicadas" />
        <Kpi etiqueta={`Radicadas en ≤ ${TIEMPOS.ansRadicacion} días hábiles`} valor={radPer.length ? pct(enAns / radPer.length) : '—'} tono={radPer.length && enAns / radPer.length < 0.8 ? 'rojo' : 'verde'} icono="shield" sub="desde el buen registro" />
        <Kpi etiqueta="Mutaciones abiertas" valor={num(abiertas.length)} icono="clock" sub={`${proximas.length} por vencer`} />
        <Kpi etiqueta={`Superan ${TIEMPOS.mutacion} días`} valor={num(fuera90.length)} tono="rojo" icono="alert" sub="seguimiento urgente" />
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <Tarjeta titulo="Radicaciones de mutación" acciones={selector}><Barras categorias={cats} etiquetasX={cats.map(etq)} series={[{ id: 'r', nombre: 'Radicadas', color: SERIE[5] }]} valores={{ r: rad }} mostrarTotales alto={200} /></Tarjeta>
        <Tarjeta titulo="Mutaciones finalizadas" acciones={selector}><Barras categorias={cats} etiquetasX={cats.map(etq)} series={[{ id: 'f', nombre: 'Finalizadas', color: SERIE[2] }]} valores={{ f: finz }} mostrarTotales alto={200} /></Tarjeta>
      </div>
    </>
  );
}

/** Para escrituración y jurídico: cuánto duran los casos en sus actividades. */
function MisActividadesTiempo({ u }: { u: Usuario }) {
  const { casos, normas } = useDatos();
  const filas = ACTIVIDADES.filter((a) => a.grupo === u.grupo).map((a) => {
    const t = casos.flatMap((c) => c.historial.filter((h) => h.actividadId === a.id && h.analistaId === u.id && h.salida));
    const ok = a.ansDias != null ? t.filter((h) => diasHabiles(h.entrada, h.salida!) <= a.ansDias!).length : null;
    return { a, n: t.length, med: mediana(t.map((h) => diasHabiles(h.entrada, h.salida!))), normal: normas[a.id]?.mediana, ok };
  }).filter((f) => f.n);
  if (!filas.length) return null;
  return (
    <Tarjeta titulo="Tiempo en tus actividades" cuerpo="p-0">
      <table className="w-full text-sm">
        <thead className="bg-fondo text-xs text-tinta-suave"><tr>{['Actividad', 'Casos', 'Tu mediana', 'Mediana general', 'ANS', 'Dentro del ANS'].map((h, i) => <th key={h} className={cx('px-4 py-2 font-medium', i ? 'text-right' : 'text-left')}>{h}</th>)}</tr></thead>
        <tbody>{filas.map((f) => <tr key={f.a.id} className="border-t border-borde-suave"><td className="px-4 py-2">{f.a.nombre}<div className="text-[11px] text-tinta-tenue">{ETAPA_CORTA[f.a.etapa]}</div></td><td className="px-4 py-2 text-right tabular-nums">{num(f.n)}</td><td className="px-4 py-2 text-right tabular-nums">{f.med ?? '—'} d</td><td className="px-4 py-2 text-right tabular-nums text-tinta-suave">{f.normal ?? '—'} d</td><td className="px-4 py-2 text-right tabular-nums text-tinta-suave">{f.a.ansDias ?? '—'} d</td><td className="px-4 py-2 text-right tabular-nums">{f.ok == null ? <span className="text-tinta-tenue">sin ANS</span> : pct(f.ok / f.n)}</td></tr>)}</tbody>
      </table>
    </Tarjeta>
  );
}

/**
 * «¿Cómo miden mi gestión?»: los indicadores que le mide el banco a la etapa de la persona (Anexo Operativo,
 * acuerdos de servicio) y los internos de GPA, con qué mide cada uno, la meta y su resultado (últimos 90 días).
 */
function ComoMeMiden({ u }: { u: Usuario }) {
  const { casos, diag, hoy, metas, usuarios } = useDatos();
  const [abierto, setAbierto] = useState(false); // plegado por defecto: no ocupa pantalla hasta que se abre
  if (!u.grupo) return null;
  const desde = aDia(hoy) - 90;
  const acts = ACTIVIDADES.filter((a) => a.grupo === u.grupo && a.ansDias != null);
  const filas: { ind: string; que: string; meta: string; res: string; ok: boolean | null; fuente: string }[] = acts.map((a) => {
    const t = casos.flatMap((c) => c.historial.filter((h) => h.actividadId === a.id && h.analistaId === u.id && h.salida && aDia(h.salida) >= desde));
    const ok = t.filter((h) => diasHabiles(h.entrada, h.salida!) <= a.ansDias!).length;
    return { ind: a.nombre, que: `Días hábiles desde que el caso entra a «${a.nombre}» hasta que sale`, meta: `≤ ${a.ansDias} ${a.ansDias === 1 ? 'día hábil' : 'días hábiles'}`, res: t.length ? `${pct(ok / t.length)} a tiempo (${ok} de ${t.length})` : 'Sin casos en 90 días', ok: t.length ? ok / t.length >= 0.8 : null, fuente: 'Banco · Anexo Operativo' };
  });
  if (u.grupo === 'CONTACTO') {
    const mios = casos.filter((c) => c.historial.some((t) => t.analistaId === u.id && t.actividadId === 'contacto-inicial') && aDia(c.fechaAsignacion) >= desde && c.hitos.notificacionInicial);
    // El correo inicial sale solo al crear el caso: esos casos cumplen. Los de la base migrada se miden con sus fechas.
    const ok = mios.filter((c) => c.gestiones.some((g) => g.notificacion?.plantilla === 'P1' && g.notificacion.automatica) || diasHabiles(c.fechaAsignacion, c.hitos.notificacionInicial!) <= 2).length;
    filas.unshift({ ind: 'Primer contacto (correo inicial)', que: 'Correo inicial al cliente: sale automático al crear el caso', meta: '≤ 2 días hábiles', res: mios.length ? `${pct(ok / mios.length)} a tiempo (${ok} de ${mios.length})` : 'Sin casos en 90 días', ok: mios.length ? ok / mios.length >= 0.8 : null, fuente: 'Banco · Anexo Operativo' });
  }
  const propios = casos.filter((c) => c.analistaId === u.id && requiereSeguimiento(c));
  const alDia = propios.filter((c) => diag.get(c.codigo)?.nivel !== 'vencido').length;
  filas.push({ ind: 'Seguimiento al día', que: 'Casos con la próxima gestión sin vencer (cada 1 a 5 días hábiles según la actividad)', meta: '100 % de tus casos', res: propios.length ? `${pct(alDia / propios.length)} (${alDia} de ${propios.length})` : '—', ok: propios.length ? alDia / propios.length >= 0.9 : null, fuente: 'Banco · gestión cada 5 días' });
  const fin = casos.filter((c) => c.historial.some((t) => t.analistaId === u.id) && c.hitos.solicitudMutacion && aDia(c.hitos.solicitudMutacion) >= desde);
  const fin90 = fin.filter((c) => diasCalendario(c.fechaAsignacion, c.hitos.solicitudMutacion!) + 1 <= META_CONTRACTUAL).length;
  filas.push({ ind: `ANS contractual de ${META_CONTRACTUAL} días`, que: 'Días calendario desde la asignación hasta la radicación de la mutación (todo el proceso, todos los equipos)', meta: '≤ 90 días calendario', res: fin.length ? `${pct(fin90 / fin.length)} de los casos donde participaste (${fin90} de ${fin.length})` : 'Sin radicaciones en 90 días', ok: fin.length ? fin90 / fin.length >= 0.8 : null, fuente: 'Banco · contrato' });
  const mes = hoy.slice(0, 7);
  const metaMes = metaDe(metas, u.id, mes)?.valor ?? sugerirMeta(casos, u, usuarios, mes).sugerida;
  const logro = casos.filter((c) => logroDe(c, u)?.startsWith(mes)).length;
  filas.push({ ind: `Meta del mes: ${METRICA[u.grupo].nombre.toLowerCase()}`, que: `Resultado que produce tu etapa en el mes (${METRICA[u.grupo].unidad})`, meta: `${metaMes} en ${NOMBRE_MES[Number(mes.slice(5)) - 1]}`, res: `${logro} (${pct(logro / Math.max(1, metaMes))})`, ok: logro >= metaMes, fuente: 'GPA · coordinación' });
  return (
    <Tarjeta titulo="¿Cómo miden mi gestión?" sub={`${filas.filter((x) => x.ok).length} de ${filas.filter((x) => x.ok != null).length} indicadores en meta (últimos 90 días)`} acciones={<Boton v="secundario" icono={abierto ? 'x' : 'eye'} onClick={() => setAbierto(!abierto)}>{abierto ? 'Minimizar' : 'Ver detalle'}</Boton>} cuerpo="p-0">
      {abierto && <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-fondo text-left text-xs text-tinta-suave"><tr>{['Indicador', 'Qué mide', 'Meta', 'Tu resultado', 'Quién lo mide'].map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>{filas.map((f) => (
            <tr key={f.ind} className="border-t border-borde-suave align-top">
              <td className="px-4 py-2 font-medium">{f.ind}</td>
              <td className="px-4 py-2 text-xs text-tinta-suave">{f.que}</td>
              <td className="whitespace-nowrap px-4 py-2 text-xs">{f.meta}</td>
              <td className="px-4 py-2"><span className={cx('rounded-md px-2 py-0.5 text-xs font-semibold', f.ok == null ? 'text-tinta-tenue' : f.ok ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700')}>{f.ok == null ? '' : f.ok ? '✓ ' : '✗ '}{f.res}</span></td>
              <td className="whitespace-nowrap px-4 py-2 text-[11px] text-tinta-tenue">{f.fuente}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>}
    </Tarjeta>
  );
}

export function MisIndicadores({ u }: { u: Usuario }) {
  const { casos, diag, hoy, metas, usuarios } = useDatos();
  const anios = useMemo(() => { const s = new Set<string>(); for (const c of casos) for (const g of c.gestiones) if (g.usuarioId === u.id) s.add(dia(g).slice(0, 4)); s.add(hoy.slice(0, 4)); return [...s].sort().reverse(); }, [casos, u.id, hoy]);
  const [p, setP] = useState<Periodo>({ anio: hoy.slice(0, 4), mes: hoy.slice(5, 7) });
  const activos = casos.filter((c) => c.analistaId === u.id && requiereSeguimiento(c));
  const n = (nv: string) => activos.filter((c) => diag.get(c.codigo)?.nivel === nv).length;
  const venc = n('vencido');
  const alDia = activos.length - venc;
  const susp = activos.filter((c) => c.estado === 'SUSPENDIDO').length;
  const gPer = casos.reduce((s, c) => s + c.gestiones.filter((g) => g.usuarioId === u.id && g.origen !== 'SISTEMA' && g.origen !== 'PORTAL' && enPeriodo(dia(g), p)).length, 0);
  const mesesDisp = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).filter((m) => `${p.anio}-${m}` <= hoy.slice(0, 7));
  // % de cumplimiento de la meta en el periodo (mes elegido, o acumulado del año).
  const cumple = (() => {
    if (!u.grupo) return null;
    const meses = p.mes ? [`${p.anio}-${p.mes}`] : Array.from({ length: 12 }, (_, i) => `${p.anio}-${String(i + 1).padStart(2, '0')}`).filter((x) => x <= hoy.slice(0, 7));
    const meta = meses.reduce((s, mm) => s + (metaDe(metas, u.id, mm)?.valor ?? sugerirMeta(casos, u, usuarios, mm).sugerida), 0);
    const logro = casos.filter((c) => { const f = logroDe(c, u); return !!f && meses.some((mm) => f.startsWith(mm)); }).length;
    return { meta, logro, unidad: METRICA[u.grupo].unidad, etiqueta: p.mes ? NOMBRE_MES[Number(p.mes) - 1] : `año ${p.anio}` };
  })();
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-borde bg-white px-4 py-3">
        <span className="text-sm text-tinta-suave">Equipo <b className="text-tinta">{EQUIPO_NOMBRE[u.grupo ?? ''] ?? u.cargo}</b></span>
        <div className="ml-auto flex items-center gap-2">
          <span className="text-xs font-medium text-tinta-tenue">Periodo</span>
          <Selector value={p.anio} onChange={(e) => setP({ anio: e.target.value, mes: e.target.value === hoy.slice(0, 4) ? p.mes : '' })} className="w-24">{anios.map((a) => <option key={a}>{a}</option>)}</Selector>
          <QuitarFiltros activo={p.anio !== hoy.slice(0, 4) || p.mes !== hoy.slice(5, 7)} onClick={() => setP({ anio: hoy.slice(0, 4), mes: hoy.slice(5, 7) })} />
          <Selector value={p.mes} onChange={(e) => setP({ ...p, mes: e.target.value })} className="w-40"><option value="">Todo el año</option>{mesesDisp.map((m) => <option key={m} value={m}>{NOMBRE_MES[Number(m) - 1]}</option>)}</Selector>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {cumple && <Kpi etiqueta={`Cumplimiento de mi meta · ${cumple.etiqueta}`} valor={pct(cumple.logro / Math.max(1, cumple.meta))} tono={cumple.logro >= cumple.meta ? 'verde' : cumple.logro / Math.max(1, cumple.meta) >= 0.7 ? 'ambar' : 'rojo'} icono="flag" sub={`${cumple.logro} de ${cumple.meta} ${cumple.unidad}`} />}
        <Kpi etiqueta="Mis casos activos (hoy)" valor={num(activos.length)} icono="layers" sub={susp ? `${susp} suspendidos` : 'en trámite'} />
        <Kpi etiqueta="Al día (hoy)" valor={num(alDia)} tono="verde" icono="check" sub={activos.length ? `${pct(alDia / activos.length)} · ${n('hoy') + n('pronto')} vencen en ≤ 3 días` : undefined} />
        <Kpi etiqueta="Vencidos (hoy)" valor={num(venc)} tono="rojo" icono="alert" sub="seguimiento atrasado" />
        <Kpi etiqueta="Gestiones en el periodo" valor={num(gPer)} tono="azul" icono="chart" sub="seguimientos y cambios" />
      </div>
      <ComoMeMiden u={u} />
      <Meta key={`m${p.anio}${p.mes}`} u={u} p={p} />
      {u.grupo === 'CONTACTO' && <Contacto u={u} p={p} />}
      {u.grupo === 'CATASTRO' && <Catastro key={`c${p.anio}${p.mes}`} u={u} p={p} />}
      <LoQueHice key={`l${p.anio}${p.mes}`} u={u} p={p} />
      {u.grupo !== 'CONTACTO' && u.grupo !== 'CATASTRO' && <MisActividadesTiempo u={u} />}
    </div>
  );
}

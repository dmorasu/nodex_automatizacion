import { ACTIVIDADES, ACT, ETAPAS } from './actividades';
import { aDia, deDia, hoy } from './calendario';
import type { Caso } from './tipos';

/** Actividad en la que estaba el caso en una fecha, reconstruida desde el historial. null = no estaba activo. */
export const actividadEnFecha = (c: Caso, fecha: string): string | null => {
  const f = aDia(fecha);
  if (aDia(c.fechaAsignacion) > f) return null;
  if (c.estado === 'DESISTIDO' && c.fechaCierre && aDia(c.fechaCierre) <= f) return null;
  for (let i = c.historial.length - 1; i >= 0; i--) {
    const t = c.historial[i];
    if (aDia(t.entrada) <= f && (!t.salida || aDia(t.salida) > f)) return t.actividadId;
  }
  const ult = c.historial[c.historial.length - 1];
  return ult && aDia(ult.entrada) <= f ? ult.actividadId : null;
};

/** Fechas de corte semanales (jueves), de la más antigua a la más reciente. */
export const cortesSemanales = (n = 8, hasta = hoy()): string[] => {
  let d = aDia(hasta);
  while (new Date(d * 86400000).getUTCDay() !== 4) d--;
  return Array.from({ length: n }, (_, i) => deDia(d - 7 * (n - 1 - i)));
};

export interface FilaEvolucion {
  clave: string; // id de actividad o etapa
  nombre: string;
  esEtapa: boolean;
  conteos: number[]; // uno por corte
  variacion: number; // último − penúltimo
  variacionPct: number | null;
  entraron: number; // entre los dos últimos cortes
  salieron: number;
  estacionados: number; // misma actividad en los dos últimos cortes
}

/** Evolución semanal por etapa y actividad (casos en trámite y suspendidos; excluye mutación finalizada). */
export const evolucionSemanal = (casos: Caso[], cortes: string[]): FilaEvolucion[] => {
  const n = cortes.length;
  const act: Record<string, number[]> = {};
  const enCorte: (string | null)[][] = casos.map((c) => cortes.map((f) => actividadEnFecha(c, f)));
  for (const a of ACTIVIDADES) act[a.id] = Array(n).fill(0);
  enCorte.forEach((fila) => fila.forEach((a, i) => { if (a && a !== 'mutacion-finalizada') act[a][i]++; }));
  const filas: FilaEvolucion[] = [];
  const mk = (clave: string, nombre: string, esEtapa: boolean, conteos: number[], ids: string[]): FilaEvolucion => {
    let entraron = 0, salieron = 0, estacionados = 0;
    for (const fila of enCorte) {
      const a = fila[n - 2], b = fila[n - 1];
      const inA = !!a && ids.includes(a), inB = !!b && ids.includes(b);
      if (inB && !inA) entraron++;
      if (inA && !inB) salieron++;
      if (inA && inB && a === b) estacionados++;
    }
    const v = conteos[n - 1] - conteos[n - 2];
    return { clave, nombre, esEtapa, conteos, variacion: v, variacionPct: conteos[n - 2] ? v / conteos[n - 2] : null, entraron, salieron, estacionados };
  };
  for (const e of ETAPAS) {
    const ids = ACTIVIDADES.filter((a) => a.etapa === e && a.id !== 'mutacion-finalizada').map((a) => a.id);
    const tot = Array(n).fill(0).map((_, i) => ids.reduce((s, id) => s + act[id][i], 0));
    filas.push(mk(e, e, true, tot, ids));
    for (const id of ids) filas.push(mk(id, ACT[id].nombre, false, act[id], [id]));
  }
  const todos = ACTIVIDADES.filter((a) => a.id !== 'mutacion-finalizada').map((a) => a.id);
  filas.push(mk('TOTAL', 'TOTAL', true, Array(n).fill(0).map((_, i) => todos.reduce((s, id) => s + act[id][i], 0)), todos));
  return filas;
};

/* ------------------------------------------------------------------------------------------------
 * Evolución para el banco (decisión 28-oct): cortes de LUNES A LUNES (semana o quincena) o por mes; por defecto
 * se comparan los 2 últimos periodos. Universo: casos activos (en trámite y suspendidos) y finalizados que siguen
 * en mutación catastral (pendiente de radicación o radicada).
 * ------------------------------------------------------------------------------------------------ */
export type Escala = 'semana' | 'quincena' | 'mes';
export type EstadoEnFecha = 'EN TRÁMITE' | 'SUSPENDIDO' | 'FINALIZADO';

/** Cortes de fin de periodo, del más antiguo al más reciente (n + 1 cortes = n periodos). Semana/quincena: lunes. Mes: día 1. */
export const cortesPeriodo = (escala: Escala, n: number, hasta = hoy()): string[] => {
  if (escala === 'mes') {
    const [y, m] = hasta.split('-').map(Number);
    return Array.from({ length: n + 1 }, (_, i) => { const d = new Date(Date.UTC(y, m - 1 - (n - i), 1)); return d.toISOString().slice(0, 10); });
  }
  let d = aDia(hasta);
  while (new Date(d * 86400000).getUTCDay() !== 1) d--; // último lunes (hoy si es lunes)
  const paso = escala === 'quincena' ? 14 : 7;
  return Array.from({ length: n + 1 }, (_, i) => deDia(d - paso * (n - i)));
};

/** Cortes dentro de un rango elegido: lunes (semana, quincena) o primero de mes, desde la fecha inicial hasta la final. */
export const cortesRango = (escala: Escala, ini: string, fin: string): string[] => {
  const out: string[] = [];
  if (escala === 'mes') {
    const [y, m] = fin.split('-').map(Number);
    for (let i = 0; i < 120; i++) { const d = new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 10); out.unshift(d); if (d <= ini) break; }
  } else {
    let d = aDia(fin);
    while (new Date(d * 86400000).getUTCDay() !== 1) d--;
    const paso = escala === 'quincena' ? 14 : 7;
    for (; ; d -= paso) { out.unshift(deDia(d)); if (deDia(d) <= ini || out.length > 200) break; }
  }
  if (out.length < 2) out.unshift(escala === 'mes' ? new Date(Date.UTC(Number(out[0].slice(0, 4)), Number(out[0].slice(5, 7)) - 2, 1)).toISOString().slice(0, 10) : deDia(aDia(out[0]) - (escala === 'quincena' ? 14 : 7)));
  return out;
};

/** Estado del caso en una fecha (desde su recorrido y los periodos de suspensión). null = fuera del universo. */
export const estadoEnFecha = (c: Caso, fecha: string): EstadoEnFecha | null => {
  const a = actividadEnFecha(c, fecha);
  if (!a || a === 'mutacion-finalizada') return null;
  if (a === 'mutacion-radicada') return 'FINALIZADO';
  let susp = false;
  for (const g of c.gestiones) { if (!g.estadoNuevo) continue; const f = (g.fechaReal ?? g.fecha).slice(0, 10); if (f > fecha) break; susp = g.estadoNuevo === 'SUSPENDIDO'; }
  return susp ? 'SUSPENDIDO' : 'EN TRÁMITE';
};

export interface Movimiento { caso: Caso; de: string | null; a: string; fecha: string }
/** Casos que cambiaron de actividad entre dos cortes (incluye los que entraron nuevos). */
export const movimientosEntre = (casos: Caso[], ini: string, fin: string): Movimiento[] => {
  const out: Movimiento[] = [];
  for (const c of casos) c.historial.forEach((t, i) => { if (t.entrada > ini && t.entrada <= fin) out.push({ caso: c, de: i ? c.historial[i - 1].actividadId : null, a: t.actividadId, fecha: t.entrada }); });
  return out.sort((x, y) => y.fecha.localeCompare(x.fecha));
};

/** Días calendario que el caso lleva en la actividad que tenía en la fecha. */
export const diasEnActividad = (c: Caso, fecha: string): number => {
  const f = aDia(fecha);
  for (let i = c.historial.length - 1; i >= 0; i--) { const t = c.historial[i]; if (aDia(t.entrada) <= f) return f - aDia(t.entrada); }
  return 0;
};

/** Casos estacionados hoy: llevan más de N días hábiles en la misma actividad. */
export const fechaFinalizacion = (c: Caso) => c.hitos.solicitudMutacion ?? null;

/** Nuevos vs finalizados por mes y tasa de rotación (finalizados / nuevos). */
export const rotacionMensual = (casos: Caso[], meses: string[]) =>
  meses.map((m) => {
    const nuevos = casos.filter((c) => c.fechaAsignacion.startsWith(m)).length;
    const finalizados = casos.filter((c) => fechaFinalizacion(c)?.startsWith(m)).length;
    return { mes: m, nuevos, finalizados, rotacion: nuevos ? finalizados / nuevos : null };
  });

/**
 * Motor predictivo (sin servicios externos, explicable): aprende de los tramos ya cerrados de todos los casos
 * cuánto dura cada actividad y qué actividades recorre normalmente un caso, y con eso pronostica para cada caso
 * abierto cuándo radicaría la mutación catastral (cierre del ANS de 90 días) y la fecha de facturación
 * (llegada a «Seguimiento registro EP»).
 *
 *  - Escenario probable = mediana histórica de cada actividad; pesimista = percentil 75.
 *  - Una actividad futura pesa según la proporción de casos que históricamente pasaron por ella
 *    (p. ej. «Novedades de registro» solo la recorre una parte de los casos).
 *  - La actividad actual descuenta lo que el caso ya lleva en ella.
 *  - Casos al día: mientras ninguna actividad recorrida se haya pasado de su tiempo (ANS o, si no tiene, el percentil 75
 *    de la operación), la proyección es el PLAN A 90 DÍAS: debe radicar a más tardar el día 90 desde la asignación. Todo
 *    caso nuevo arranca así. Cuando el caso se estaciona en una actividad, pasa al modelo histórico.
 *  - Es un estimado: se recalcula cada día con los datos nuevos. En producción se puede reemplazar por un modelo
 *    entrenado (mismas entradas y salidas).
 */
import { ACT, ACTIVIDADES } from './actividades';
import { aDia, deDia, diasCalendario, diasHabiles, hoy as hoyFn, sumarHabiles } from './calendario';
import { META_CONTRACTUAL, requiereSeguimiento } from './indicadores';
import type { Caso } from './tipos';

export interface ModeloTiempos {
  /** Días hábiles por actividad: mediana y percentil 75 de los tramos cerrados. */
  dur: Record<string, { p50: number; p75: number; n: number }>;
  /** Proporción de casos (que ya pasaron esa altura del proceso) que visitaron la actividad. */
  visita: Record<string, number>;
  /** Casos usados para aprender. */
  muestra: number;
}

const FIN_ANS = 'mutacion-radicada';
const FACTURA = 'registro-ep';
const ORDEN_FIN = ACT[FIN_ANS].orden;
const MIN_MUESTRA = 5;

export const entrenarModelo = (casos: Caso[]): ModeloTiempos => {
  const dur: Record<string, number[]> = {};
  const visitas: Record<string, number> = {};
  let muestra = 0;
  for (const c of casos) {
    for (const t of c.historial) if (t.salida) (dur[t.actividadId] ??= []).push(diasHabiles(t.entrada, t.salida));
    // Para la probabilidad de visita solo cuentan casos que ya llegaron a la radicación (recorrido completo).
    if (c.historial.some((t) => t.actividadId === FIN_ANS)) {
      muestra++;
      for (const id of new Set(c.historial.map((t) => t.actividadId))) visitas[id] = (visitas[id] ?? 0) + 1;
    }
  }
  const out: ModeloTiempos['dur'] = {};
  for (const [k, v] of Object.entries(dur)) {
    v.sort((a, b) => a - b);
    const q = (p: number) => v[Math.min(v.length - 1, Math.floor(p * v.length))];
    out[k] = { p50: q(0.5), p75: Math.max(q(0.5), q(0.75)), n: v.length };
  }
  const visita: Record<string, number> = {};
  for (const a of ACTIVIDADES) visita[a.id] = muestra >= MIN_MUESTRA ? (visitas[a.id] ?? 0) / muestra : 1;
  return { dur: out, visita, muestra };
};

export type Riesgo = 'alto' | 'medio' | 'bajo';
export interface Pronostico {
  /** Fecha probable de radicación de la mutación (cierre del ANS). */
  radicacionProbable: string;
  radicacionPesimista: string;
  /** Días calendario del ANS a la fecha probable y a la pesimista. */
  ansProbable: number;
  ansPesimista: number;
  /** alto: el escenario probable pasa los 90 días; medio: solo el pesimista; bajo: ninguno. */
  riesgo: Riesgo;
  /** Fecha probable de llegada a «Seguimiento registro EP» (cuando se factura), si aún no llega. */
  facturacionProbable: string | null;
  /** Días hábiles que faltan (probable) y actividades que se esperan. */
  faltanHabiles: number;
  pasos: number;
  /** PLAN_90: caso al día, proyectado al cierre de los 90 días; MODELO: se estacionó y se proyecta con el histórico. */
  base: 'PLAN_90' | 'MODELO';
  /** Fecha límite del ANS (día 90 desde la asignación). */
  fechaMeta: string;
  /** Si pasó al modelo: la actividad donde se estacionó y cuántos días hábiles de más lleva o llevó. */
  estacionado?: { actividad: string; exceso: number };
}

/** Primera actividad recorrida que se pasó de su tiempo (ANS o percentil 75), si hay. */
export const estacionamiento = (c: Caso, m: ModeloTiempos, hoyIso = hoyFn()): { actividad: string; exceso: number } | null => {
  for (const t of c.historial) {
    const d = m.dur[t.actividadId];
    const lim = ACT[t.actividadId].ansDias ?? (d && d.n >= MIN_MUESTRA ? d.p75 : null);
    if (lim == null) continue;
    const dias = diasHabiles(t.entrada, t.salida ?? hoyIso);
    if (dias > lim) return { actividad: ACT[t.actividadId].nombre, exceso: dias - lim };
  }
  return null;
};

/** Días hábiles esperados desde hoy hasta ENTRAR a la actividad destino (escenario p50 o p75). */
const restante = (c: Caso, m: ModeloTiempos, hasta: number, esc: 'p50' | 'p75', hoyIso: string) => {
  const actual = ACT[c.actividadId];
  const enActual = diasHabiles(c.historial[c.historial.length - 1]?.entrada ?? c.fechaAsignacion, hoyIso);
  const d = m.dur[c.actividadId];
  let total = d && d.n >= MIN_MUESTRA ? Math.max(0, d[esc] - enActual) : 0;
  let pasos = 0;
  for (const a of ACTIVIDADES) {
    if (a.orden <= actual.orden || a.orden >= hasta) continue;
    const da = m.dur[a.id];
    if (!da || da.n < MIN_MUESTRA) continue;
    const p = m.visita[a.id] ?? 1;
    total += p * da[esc];
    if (p >= 0.5) pasos++;
  }
  return { dias: Math.round(total), pasos };
};

/** Pronóstico de un caso abierto (null si ya radicó la mutación o no requiere seguimiento). */
export const pronosticar = (c: Caso, m: ModeloTiempos, hoyIso = hoyFn()): Pronostico | null => {
  if (!requiereSeguimiento(c) || c.hitos.solicitudMutacion || ACT[c.actividadId].orden >= ORDEN_FIN) return null;
  const p50 = restante(c, m, ORDEN_FIN, 'p50', hoyIso);
  const p75 = restante(c, m, ORDEN_FIN, 'p75', hoyIso);
  // Un caso suspendido no avanza: se suma lo que lleva suspendido como mínimo de espera adicional no es estimable;
  // se pronostica igual (el riesgo real lo marca la alerta de suspendido).
  const radicacionProbable = sumarHabiles(hoyIso, Math.max(1, p50.dias));
  const radicacionPesimista = sumarHabiles(hoyIso, Math.max(1, p75.dias));
  const ansProbable = diasCalendario(c.fechaAsignacion, radicacionProbable) + 1;
  const ansPesimista = diasCalendario(c.fechaAsignacion, radicacionPesimista) + 1;
  const llegoFactura = c.historial.some((t) => t.actividadId === FACTURA) || !!c.hitos.ingresoRegistro;
  const diasFactura = llegoFactura ? 0 : Math.max(1, restante(c, m, ACT[FACTURA].orden, 'p50', hoyIso).dias);
  const facturacionProbable = llegoFactura ? null : sumarHabiles(hoyIso, diasFactura);
  const fechaMeta = deDia(aDia(c.fechaAsignacion) + META_CONTRACTUAL - 1);
  const est = estacionamiento(c, m, hoyIso);
  if (!est && aDia(fechaMeta) >= aDia(hoyIso)) {
    // Plan a 90 días: cierra a más tardar el día 90 (antes, si el histórico dice que llega antes). La facturación se
    // ubica en la misma proporción del camino que le falta.
    const rad = m.muestra >= MIN_MUESTRA && p50.dias > 0 && aDia(radicacionProbable) < aDia(fechaMeta) ? radicacionProbable : fechaMeta;
    const frac = p50.dias > 0 ? Math.min(1, diasFactura / p50.dias) : 1;
    const fac = llegoFactura ? null : deDia(aDia(hoyIso) + Math.max(1, Math.round(frac * (aDia(rad) - aDia(hoyIso)))));
    const ans = diasCalendario(c.fechaAsignacion, rad) + 1;
    return { radicacionProbable: rad, radicacionPesimista: rad, ansProbable: ans, ansPesimista: ans, riesgo: 'bajo', facturacionProbable: fac, faltanHabiles: diasHabiles(hoyIso, rad), pasos: p50.pasos, base: 'PLAN_90', fechaMeta };
  }
  return {
    radicacionProbable, radicacionPesimista, ansProbable, ansPesimista,
    riesgo: ansProbable > META_CONTRACTUAL ? 'alto' : ansPesimista > META_CONTRACTUAL ? 'medio' : 'bajo',
    facturacionProbable, faltanHabiles: p50.dias, pasos: p50.pasos, base: 'MODELO', fechaMeta, estacionado: est ?? undefined,
  };
};

/** Proyección mensual: radicaciones y facturación esperadas (escenario probable) para los próximos meses. */
export const proyeccionMensual = (casos: Caso[], m: ModeloTiempos, meses = 3, hoyIso = hoyFn()) => {
  const claves = Array.from({ length: meses }, (_, i) => { const [y, mm] = hoyIso.split('-').map(Number); const d = new Date(y, mm - 1 + i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  const rad: Record<string, number> = {}, fac: Record<string, number> = {};
  for (const c of casos) {
    const p = pronosticar(c, m, hoyIso);
    if (!p) continue;
    const kr = p.radicacionProbable.slice(0, 7); if (claves.includes(kr)) rad[kr] = (rad[kr] ?? 0) + 1;
    if (p.facturacionProbable) { const kf = p.facturacionProbable.slice(0, 7); if (claves.includes(kf)) fac[kf] = (fac[kf] ?? 0) + 1; }
  }
  return claves.map((k) => ({ mes: k, radicaciones: rad[k] ?? 0, facturables: fac[k] ?? 0 }));
};

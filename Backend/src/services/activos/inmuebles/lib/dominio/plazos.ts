/**
 * Plazo de cada etapa según el Anexo Operativo (sección 6, días hábiles) y cuándo se considera estacionado un caso.
 * Contacto: contacto inicial 2 · gestión espera de documentos 5 · validación 1 · transferencia a tercero 1.
 * Escrituración: minuta 2 · envío a notaría y coordinación de firmas 1 · firmas locatario 5 · apoderado 3 · notaría 3.
 * Registro: seguimiento registro 3 · notificación EP registrada 1. Calificación CTL 1. Radicación de mutación 5.
 * La respuesta del banco a las listas de control no tiene plazo en el Anexo: se muestra aparte, sin sumarla.
 * Los tiempos se editan en Configuración → Parámetros (parametros.ts). Estos contadores no reemplazan el ANS contractual de todo el proceso.
 *
 * Estacionado (Torre de Control, 3-nov): el caso superó el tiempo de la etapa. Registro no lo fija el Anexo: el promedio
 * general puede llegar a 15 días hábiles, así que se estaciona desde ahí; los 3 + 1 son las tareas de GPA.
 * La media real de la etapa se conserva solo como referencia.
 */
import { PASOS_ETAPA, TIEMPOS } from './parametros';
import { ACT, ETAPAS } from './actividades';
import { diasHabiles, sumarHabiles } from './calendario';
import type { Caso, Etapa } from './tipos';

export const ETAPA_CONTACTO: Etapa = 'CONTACTO CON EL LOCATARIO';
const ETAPA_MUTACION: Etapa = 'MUTACIÓN CATASTRAL';

const PASOS = PASOS_ETAPA;
const MIN_MUESTRA = 5;

const pasosDe = (c: Caso, etapa: Etapa) => etapa === ETAPA_CONTACTO && c.transferenciaTercero ? [...PASOS[etapa], { t: 'Solicitud de listas de control al banco', dias: 1 }] : PASOS[etapa];

/** Desde cuándo y hasta cuándo estuvo el caso en la etapa. En mutación, el plazo termina al radicar. */
const rangoEtapa = (c: Caso, etapa: Etapa): { desde: string; hasta: string | null } | null => {
  const tramos = c.historial.filter((t) => ACT[t.actividadId].etapa === etapa);
  if (!tramos.length) return null;
  const desde = etapa === ETAPA_CONTACTO ? c.fechaAsignacion : tramos[0].entrada;
  return { desde, hasta: etapa === ETAPA_MUTACION ? c.hitos.solicitudMutacion ?? null : tramos[tramos.length - 1].salida ?? null };
};

export interface PlanEtapa {
  etapa: Etapa;
  pasos: { t: string; dias: number }[];
  total: number;
  lleva: number;
  /** Días que quedan (negativo = excedido). */
  quedan: number;
  /** Ya salió de la etapa. */
  cerrada: boolean;
  esperaBanco: boolean;
}

export const planEtapa = (c: Caso, hoyIso: string, etapa: Etapa = ACT[c.actividadId].etapa): PlanEtapa => {
  const pasos = pasosDe(c, etapa);
  const total = pasos.reduce((s, p) => s + p.dias, 0);
  const r = rangoEtapa(c, etapa);
  const lleva = r ? diasHabiles(r.desde, r.hasta ?? hoyIso) : 0;
  return { etapa, pasos, total, lleva, quedan: total - lleva, cerrada: !!r?.hasta, esperaBanco: c.actividadId === 'listas-control' };
};

export const planContacto = (c: Caso, hoyIso: string) => planEtapa(c, hoyIso, ETAPA_CONTACTO);

export interface NormaEtapa {
  /** Media de días hábiles en la etapa, con las etapas ya cerradas. */
  media: number | null;
  n: number;
  /** Media de días hábiles desde la asignación hasta terminar esta etapa. */
  mediaTotal: number | null;
}

export const normasPorEtapa = (casos: Caso[]): Record<Etapa, NormaEtapa> => {
  const prom = (v: number[]) => (v.length >= MIN_MUESTRA ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : null);
  const out = {} as Record<Etapa, NormaEtapa>;
  for (const e of ETAPAS) {
    const dias: number[] = [], totales: number[] = [];
    for (const c of casos) {
      const r = rangoEtapa(c, e);
      if (!r?.hasta) continue;
      dias.push(diasHabiles(r.desde, r.hasta));
      totales.push(diasHabiles(c.fechaAsignacion, r.hasta));
    }
    out[e] = { media: prom(dias), n: dias.length, mediaTotal: prom(totales) };
  }
  return out;
};

/** Gestiones de contacto (llamadas o recordatorios) registradas mientras no se han recibido los documentos. */
export const gestionesSinDocumentos = (c: Caso) => (c.hitos.finEntregaDocs ? 0 : c.gestiones.filter((g) => g.origen !== 'MIGRACION' && (g.contacto || g.notificacion?.plantilla === 'P2')).length);

export type NivelEtapa = 'EN_PLAZO' | 'EXCEDIDO' | 'ESTACIONADO';
export const NIVEL_ETAPA: Record<NivelEtapa, string> = { EN_PLAZO: 'En plazo', EXCEDIDO: 'Excedido', ESTACIONADO: 'Estacionado' };

export interface EstadoEtapa extends PlanEtapa {
  media: number | null;
  n: number;
  /** Día desde el que el caso queda estacionado en esta etapa. */
  umbral: number;
  nivel: NivelEtapa;
  gestiones: number;
  diasTotales: number;
  mediaTotal: number | null;
  /** Va por encima de la media acumulada hasta terminar esta etapa. */
  totalEstacionado: boolean;
  /** Fecha en que debería terminar la etapa; null si ya pasó el tiempo de la etapa. */
  finProyectado: string | null;
}

export const estadoEtapa = (c: Caso, hoyIso: string, normas: Record<Etapa, NormaEtapa>): EstadoEtapa => {
  const p = planEtapa(c, hoyIso);
  const nm = normas[p.etapa];
  const umbral = p.etapa === 'REGISTRO ESCRITURA' ? TIEMPOS.estacionadoRegistro : p.total;
  const gestiones = p.etapa === ETAPA_CONTACTO ? gestionesSinDocumentos(c) : 0;
  const nivel: NivelEtapa = p.lleva > umbral ? 'ESTACIONADO' : p.lleva > p.total ? 'EXCEDIDO' : 'EN_PLAZO';
  const diasTotales = diasHabiles(c.fechaAsignacion, hoyIso);
  const margen = p.quedan > 0 ? p.quedan : umbral - p.lleva;
  return { ...p, media: nm?.media ?? null, n: nm?.n ?? 0, umbral, nivel, gestiones, diasTotales, mediaTotal: nm?.mediaTotal ?? null, totalEstacionado: nm?.mediaTotal != null && diasTotales > nm.mediaTotal, finProyectado: margen > 0 ? sumarHabiles(hoyIso, margen) : null };
};

/**
 * Calendario hábil de Colombia.
 * Todas las fechas viajan como texto 'AAAA-MM-DD' y se operan como números de día (UTC),
 * para que una fecha nunca se corra un día por zona horaria (error visto en la versión de pruebas anterior).
 */

const MS = 86400000;

export const aDia = (iso: string): number => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / MS);
};

export const deDia = (n: number): string => new Date(n * MS).toISOString().slice(0, 10);

/** Hoy en Bogotá (UTC-5), como 'AAAA-MM-DD'. */
export const hoy = (): string => {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' });
  return f.format(new Date());
};

/** Fecha y hora actual en Bogotá, ISO sin zona ('AAAA-MM-DDTHH:mm'). */
export const ahora = (): string => {
  const f = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  return f.format(new Date()).replace(' ', 'T');
};

export const sumarDias = (iso: string, n: number) => deDia(aDia(iso) + n);

const domingoPascua = (y: number): number => {
  // Algoritmo anónimo gregoriano
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return Math.round(Date.UTC(y, mes - 1, dia) / MS);
};

const dow = (n: number) => new Date(n * MS).getUTCDay(); // 0 domingo
const alLunes = (n: number) => { const w = dow(n); return w === 1 ? n : n + ((8 - w) % 7); };

const cache = new Map<number, Set<number>>();

/** Festivos de Colombia (Ley 51 de 1983 — Ley Emiliani). */
export const festivos = (y: number): Set<number> => {
  const hit = cache.get(y);
  if (hit) return hit;
  const D = (m: number, d: number) => Math.round(Date.UTC(y, m - 1, d) / MS);
  const p = domingoPascua(y);
  const s = new Set<number>([
    D(1, 1), alLunes(D(1, 6)), alLunes(D(3, 19)), p - 3, p - 2, D(5, 1), alLunes(p + 39), alLunes(p + 60), alLunes(p + 68),
    alLunes(D(6, 29)), D(7, 20), D(8, 7), alLunes(D(8, 15)), alLunes(D(10, 12)), alLunes(D(11, 1)), alLunes(D(11, 11)), D(12, 8), D(12, 25),
  ]);
  cache.set(y, s);
  return s;
};

export const esHabilN = (n: number) => {
  const w = dow(n);
  if (w === 0 || w === 6) return false;
  return !festivos(new Date(n * MS).getUTCFullYear()).has(n);
};
export const esHabil = (iso: string) => esHabilN(aDia(iso));

/** Día posible para firmar: algunas notarías atienden sábados; domingos y festivos no. */
export const esDiaDeFirma = (iso: string) => { const n = aDia(iso); return dow(n) !== 0 && !festivos(new Date(n * MS).getUTCFullYear()).has(n); };
export const esSabado = (iso: string) => dow(aDia(iso)) === 6;

/** Días hábiles transcurridos entre a y b: cuenta los días hábiles en (a, b]. Equivale a DIAS.LAB(a,b)-1 de la base. */
export const diasHabiles = (a: string, b: string): number => {
  let x = aDia(a), y = aDia(b);
  if (y <= x) return 0;
  let n = 0;
  for (let d = x + 1; d <= y; d++) if (esHabilN(d)) n++;
  return n;
};

export const diasCalendario = (a: string, b: string) => aDia(b) - aDia(a);

/** DIA.LAB: suma n días hábiles a una fecha. */
export const sumarHabiles = (iso: string, n: number): string => {
  let d = aDia(iso), k = 0;
  while (k < n) { d++; if (esHabilN(d)) k++; }
  return deDia(d);
};

/** Primer día hábil igual o posterior. */
export const habilDesde = (iso: string): string => { let d = aDia(iso); while (!esHabilN(d)) d++; return deDia(d); };

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const NOMBRE_MES = MESES_L;
export const MES_CORTO = MESES;

/** 'dd-mm-aaaa' */
export const fmt = (iso?: string | null) => (iso ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}` : '—');
/** '12 oct 2026' */
export const fmtCorto = (iso?: string | null) => (iso ? `${Number(iso.slice(8, 10))} ${MESES[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}` : '—');
export const fmtLargo = (iso?: string | null) => (iso ? `${Number(iso.slice(8, 10))} de ${MESES_L[Number(iso.slice(5, 7)) - 1]} de ${iso.slice(0, 4)}` : '—');
export const fmtHora = (isoHora?: string | null) => {
  if (!isoHora) return '—';
  const h = isoHora.slice(11, 16);
  if (!h) return fmt(isoHora);
  let [hh, mm] = h.split(':').map(Number);
  const ap = hh >= 12 ? 'p. m.' : 'a. m.';
  hh = hh % 12 || 12;
  return `${fmt(isoHora)} ${hh}:${String(mm).padStart(2, '0')} ${ap}`;
};

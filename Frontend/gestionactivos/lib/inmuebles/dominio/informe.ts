/**
 * Informe al banco: une el informe manual (BD Asignación diaria cancelados) con el de la plataforma, y resume en una
 * hoja con gráficos lo que hoy está en la hoja TD Asig diaria cancelados (Torre de Control, 3-nov-2026).
 */
import { ACT, ACTIVIDADES, ETAPAS, ETAPA_CORTA, RESPONSABLE_NOMBRE, RESPONSABLES } from './actividades';
import { aDia, deDia, diasHabiles, fmt } from './calendario';
import { actividadEnFecha, evolucionSemanal } from './evolucion';
import { estadoEtapa, NIVEL_ETAPA, type NormaEtapa } from './plazos';
import type { Caso, Etapa } from './tipos';

export const TIPO_CONTRATO_NOMBRE: Record<Caso['tipoContrato'], string> = { LF: 'Leasing financiero', AO: 'Arrendamiento operativo' };

/** Hasta cuándo se cuentan los días del caso: radicación de la mutación, o cierre si desistió. */
const finDelCaso = (c: Caso, hoyIso: string) => c.hitos.solicitudMutacion ?? (c.estado === 'DESISTIDO' ? c.fechaCierre : undefined) ?? hoyIso;

/** Días hábiles en gestión, contando el día de asignación (igual que la fórmula del informe manual). */
export const diasEnGestion = (c: Caso, hoyIso: string) => diasHabiles(c.fechaAsignacion, finDelCaso(c, hoyIso)) + 1;

/** Alerta del informe manual: días en gestión ÷ 30, hacia arriba. Coincide con todas las filas con etiqueta y días del informe del 28-05-2026. */
export const alertaGestion = (c: Caso, hoyIso: string) => {
  if (c.estado === 'DESISTIDO') return '';
  const meses = Math.ceil(diasEnGestion(c, hoyIso) / 30);
  const estado = c.estado === 'FINALIZADO' ? 'FINALIZADO' : 'EN TRÁMITE';
  return meses <= 3 ? `${estado} =< 3 Meses` : `${estado} > ${meses} Meses`;
};

const enCurso = (c: Caso) => c.estado === 'EN TRÁMITE' || c.estado === 'SUSPENDIDO';

export const textoEstacionamiento = (c: Caso, hoyIso: string, normas: Record<Etapa, NormaEtapa>) => {
  if (!enCurso(c)) return '';
  const e = estadoEtapa(c, hoyIso, normas);
  return `${NIVEL_ETAPA[e.nivel]} · ${e.lleva} de ${e.umbral} días hábiles en ${ETAPA_CORTA[e.etapa]}`;
};

/** Cortes para comparar: lunes, cada 15 días, de los más antiguos a los más recientes. Fijos: no se corren con el paso de los días. */
const LUNES_BASE = aDia('2026-01-05');
export const cortesQuincenales = (n: number, hoyIso: string) => {
  const ultimo = LUNES_BASE + Math.floor((aDia(hoyIso) - 1 - LUNES_BASE) / 14) * 14;
  return Array.from({ length: n }, (_, i) => deDia(ultimo - 14 * (n - 1 - i)));
};

/** Comparativo contra un corte: el caso cambió de actividad o sigue igual. */
export const cambioDeActividad = (c: Caso, corte: string) => {
  const antes = actividadEnFecha(c, corte);
  if (!antes) return aDia(c.fechaAsignacion) > aDia(corte) ? 'Caso nuevo después del corte' : '';
  return antes === c.actividadId ? 'Sin cambio' : `Cambio de actividad: ${ACT[antes].nombre} → ${ACT[c.actividadId].nombre}`;
};

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MAX_MESES = 24;
const CORTES_EVOLUCION = 6;

interface Grafico { titulo: string; tipo: 'linea' | 'barras'; filaIni: number; filaFin: number; colCategoria: number; series: { nombre: string; col: number }[]; ancla: { col: number; fila: number } }

/** Hoja de resumen: cruce etapa y actividad contra responsable, movimiento mensual, evolución quincenal y estacionamiento. */
export const hojaGraficos = (lista: Caso[], hoyIso: string, normas: Record<Etapa, NormaEtapa>) => {
  const filas: (string | number)[][] = [];
  const encabezados: number[] = []; const titulos: number[] = [];
  const titulo = (t: string) => { filas.push([]); titulos.push(filas.length); filas.push([t]); };
  const encabezado = (f: string[]) => { encabezados.push(filas.length); filas.push(f); };
  titulos.push(0);
  filas.push([`RESUMEN DE CASOS · corte ${fmt(hoyIso)} · ${lista.length.toLocaleString('es-CO')} casos`]);

  // 1. Cruce, como la tabla dinámica del informe manual.
  titulo('1. Casos por etapa, actividad y responsable');
  const resp = RESPONSABLES.filter((r) => lista.some((c) => ACT[c.actividadId].responsable === r));
  encabezado(['ETAPA / ACTIVIDAD', ...resp.map((r) => RESPONSABLE_NOMBRE[r]), 'TOTAL']);
  const fila = (nombre: string, casos: Caso[]) => [nombre, ...resp.map((r) => casos.filter((c) => ACT[c.actividadId].responsable === r).length), casos.length];
  for (const e of ETAPAS) {
    const deEtapa = lista.filter((c) => ACT[c.actividadId].etapa === e);
    if (!deEtapa.length) continue;
    filas.push(fila(e, deEtapa));
    for (const a of ACTIVIDADES.filter((x) => x.etapa === e)) {
      const deAct = deEtapa.filter((c) => c.actividadId === a.id);
      if (deAct.length) filas.push(fila(`    ${a.nombre}`, deAct));
    }
  }
  filas.push(fila('TOTAL', lista));

  // 2. Movimiento por mes.
  titulo('2. Movimiento por mes');
  encabezado(['MES', 'Asignaciones', 'Fin entrega de documentos', 'Ingreso de escritura a registro', 'Mutaciones catastrales radicadas']);
  const fechas: ((c: Caso) => string | undefined)[] = [(c) => c.fechaAsignacion, (c) => c.hitos.finEntregaDocs, (c) => c.hitos.ingresoRegistro, (c) => c.hitos.solicitudMutacion];
  const meses = [...new Set(lista.flatMap((c) => fechas.map((f) => f(c)?.slice(0, 7)).filter((m): m is string => !!m)))].sort().slice(-MAX_MESES);
  const iniMes = filas.length;
  for (const m of meses) filas.push([`${MESES_CORTOS[Number(m.slice(5, 7)) - 1]}-${m.slice(0, 4)}`, ...fechas.map((f) => lista.filter((c) => f(c)?.startsWith(m)).length)]);
  const finMes = filas.length - 1;

  // 3. Evolución quincenal por etapa.
  titulo('3. Evolución de casos activos por etapa (cortes de lunes, cada 15 días)');
  const cortes = cortesQuincenales(CORTES_EVOLUCION, hoyIso);
  encabezado(['CORTE', ...ETAPAS.map((e) => ETAPA_CORTA[e])]);
  const evol = evolucionSemanal(lista, cortes).filter((x) => x.esEtapa);
  const iniEv = filas.length;
  cortes.forEach((c, i) => filas.push([fmt(c), ...ETAPAS.map((e) => evol.find((x) => x.clave === e)?.conteos[i] ?? 0)]));
  const finEv = filas.length - 1;

  // 4. Estacionamiento actual.
  titulo('4. Estacionamiento actual por etapa (casos en trámite y suspendidos)');
  encabezado(['ETAPA', NIVEL_ETAPA.EN_PLAZO, NIVEL_ETAPA.EXCEDIDO, NIVEL_ETAPA.ESTACIONADO]);
  const activos = lista.filter(enCurso).map((c) => ({ c, e: estadoEtapa(c, hoyIso, normas) }));
  const iniEst = filas.length;
  for (const e of ETAPAS) filas.push([ETAPA_CORTA[e], ...(['EN_PLAZO', 'EXCEDIDO', 'ESTACIONADO'] as const).map((n) => activos.filter((x) => x.e.etapa === e && x.e.nivel === n).length)]);
  const finEst = filas.length - 1;

  const COL = resp.length + 3;
  const ALTO = 16, ANCHO = 8;
  const pos = (i: number) => ({ col: COL + (i % 2) * (ANCHO + 1), fila: 1 + Math.floor(i / 2) * (ALTO + 1) });
  const linea = (t: string, col: number, i: number): Grafico => ({ titulo: t, tipo: 'linea', filaIni: iniMes, filaFin: finMes, colCategoria: 0, series: [{ nombre: t, col }], ancla: pos(i) });
  const graficos: Grafico[] = meses.length ? [linea('Asignaciones', 1, 0), linea('Fin entrega de documentos', 2, 1), linea('Ingreso de escritura a registro', 3, 2), linea('Mutaciones catastrales radicadas', 4, 3)] : [];
  graficos.push({ titulo: 'Evolución de casos activos por etapa', tipo: 'linea', filaIni: iniEv, filaFin: finEv, colCategoria: 0, series: ETAPAS.map((e, i) => ({ nombre: ETAPA_CORTA[e], col: i + 1 })), ancla: pos(graficos.length) });
  graficos.push({ titulo: 'Estacionamiento por etapa', tipo: 'barras', filaIni: iniEst, filaFin: finEst, colCategoria: 0, series: [{ nombre: NIVEL_ETAPA.EN_PLAZO, col: 1 }, { nombre: NIVEL_ETAPA.EXCEDIDO, col: 2 }, { nombre: NIVEL_ETAPA.ESTACIONADO, col: 3 }], ancla: pos(graficos.length) });
  return { nombre: 'Gráficos', libre: true, filas, encabezados, titulos, graficos, anchos: [46, ...Array(Math.max(resp.length + 1, 5)).fill(16)] };
};

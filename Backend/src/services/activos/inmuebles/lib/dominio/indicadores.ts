import { TIEMPOS } from './parametros';
import { ACT } from './actividades';
import { aDia, diasCalendario, diasHabiles, hoy, sumarHabiles } from './calendario';
import type { AlertaActualizacion, Caso, Hito, Responsable } from './tipos';

export interface TiemposActor {
  LOCATARIO: number; BANCO: number; NOTARIA: number; REGISTRO: number; GPA: number; CATASTRO: number;
  total: number; // asignación → radicación de la mutación catastral (o hoy)
}

const ACTIVOS_ALERTA = new Set(['pendiente-radicacion', 'mutacion-radicada']);

/** Última gestión hecha por GPA (lo que llega desde el portal no cuenta como seguimiento). */
export const fechaUltimaGestion = (c: Caso): string => {
  const g = [...c.gestiones].reverse().find((x) => x.origen !== 'PORTAL' && !x.automatica);
  return g ? g.fecha.slice(0, 10) : c.fechaAsignacion;
};

/** ¿El caso sigue requiriendo seguimiento? (en trámite, o finalizado esperando la mutación) */
export const requiereSeguimiento = (c: Caso) =>
  c.estado === 'EN TRÁMITE' || c.estado === 'SUSPENDIDO' || (c.estado === 'FINALIZADO' && ACTIVOS_ALERTA.has(c.actividadId));

/** Próxima gestión GPA = última gestión + días hábiles de seguimiento de la actividad (columna AR). */
export const proximaGestion = (c: Caso): string | null => {
  if (!requiereSeguimiento(c)) return null;
  // Llamada agendada a pedido del locatario: manda sobre el seguimiento automático (aunque sea más tarde).
  if (c.llamadaAgendada) return c.llamadaAgendada.fecha;
  if (c.plazoAmpliado) return c.plazoAmpliado;
  const n = ACT[c.actividadId]?.seguimiento;
  if (n == null) return null;
  const calc = sumarHabiles(fechaUltimaGestion(c), n);
  if (c.proximaGestionManual && aDia(c.proximaGestionManual) < aDia(calc)) return c.proximaGestionManual;
  return calc;
};

/** Alerta de actualización (columna AP): vencido, vence hoy, próximo a vencer (≤3 días), al día. */
export const alertaActualizacion = (c: Caso, hoyIso = hoy()): AlertaActualizacion => {
  // Decisión 28-oct: un caso SUSPENDIDO sigue generando alertas (está quieto y hay que verlo).
  const p = proximaGestion(c);
  if (!p) return 'Sin alerta';
  const d = aDia(p) - aDia(hoyIso);
  if (d < 0) return 'Seguimiento Vencido';
  if (d === 0) return 'Seguimiento Vence Hoy';
  if (d <= 3) return 'Seguimiento Próximo a vencer';
  return 'Seguimiento al día';
};

/** Alerta de seguimiento de contacto (columna AW, corregida para contar desde la fecha de asignación). */
export const alertaContacto = (c: Caso, hoyIso = hoy()): string => {
  if (c.estado !== 'EN TRÁMITE') return '';
  if (c.hitos.contactoEfectivo) return 'Gestionado';
  if (!c.hitos.notificacionInicial) {
    const n = diasHabiles(c.fechaAsignacion, hoyIso);
    if (n > TIEMPOS.primerContacto) return 'Primer contacto vencido';
    if (n === TIEMPOS.primerContacto) return 'Hacer primer contacto';
    return 'En tiempo';
  }
  const n = diasHabiles(c.hitos.notificacionInicial, hoyIso);
  const semanas = Math.floor(n / 5);
  // Anexo Operativo: si el contacto no es efectivo se piden datos actualizados al banco. Desde la primera semana sin
  // contacto efectivo, mientras no se haya escalado, la alerta sigue diciendo «Escalar al banco» (antes solo la semana 1).
  const sinEscalar = !c.hitos.notifBancoContactabilidad;
  if (semanas >= 3) return sinEscalar ? 'Caso crítico sin escalar' : 'Caso crítico';
  if (semanas >= 1 && sinEscalar) return 'Escalar al banco';
  if (semanas === 0) return 'En seguimiento';
  return n % 5 === 0 ? `Seguimiento ${semanas}` : `En seguimiento ${semanas}`;
};

export const diasSinGestion = (c: Caso, hoyIso = hoy()) => (requiereSeguimiento(c) ? Math.max(0, diasHabiles(fechaUltimaGestion(c), hoyIso)) : 0);

export const diasEstacionado = (c: Caso, hoyIso = hoy()) => {
  const t = c.historial[c.historial.length - 1];
  return t ? diasHabiles(t.entrada, t.salida ?? hoyIso) : 0;
};

/**
 * Fin del conteo del ANS del banco: radicación de la mutación catastral (decisión 28-oct, igual que el tablero
 * del banco "Días calendario desde asignación a radicación mutación catastral").
 */
export const finAns = (c: Caso, hoyIso = hoy()) => c.hitos.solicitudMutacion ?? (c.estado === 'DESISTIDO' ? c.fechaCierre ?? hoyIso : hoyIso);

/** Periodos en que el caso estuvo SUSPENDIDO (desde el historial de cambios de estado) y días calendario acumulados. */
export const periodosSuspension = (c: Caso, hoyIso = hoy()): { desde: string; hasta: string | null; dias: number }[] => {
  const out: { desde: string; hasta: string | null; dias: number }[] = [];
  let abierto: string | null = null;
  for (const g of c.gestiones) {
    if (!g.estadoNuevo) continue;
    const f = g.fecha.slice(0, 10);
    if (g.estadoNuevo === 'SUSPENDIDO' && !abierto) abierto = f;
    else if (g.estadoNuevo !== 'SUSPENDIDO' && abierto) { out.push({ desde: abierto, hasta: f, dias: diasCalendario(abierto, f) }); abierto = null; }
  }
  if (abierto) out.push({ desde: abierto, hasta: null, dias: diasCalendario(abierto, hoyIso) });
  return out;
};
export const diasSuspendido = (c: Caso, hoyIso = hoy()) => periodosSuspension(c, hoyIso).reduce((s, p) => s + p.dias, 0);

/**
 * Tiempo por actor en días hábiles: cada día del caso se atribuye al responsable de la actividad en que estaba.
 * GPA (interno) = total − locatario − banco − notaría − registro, como en la base.
 */
export const tiemposActor = (c: Caso, hoyIso = hoy()): TiemposActor => {
  const t: TiemposActor = { LOCATARIO: 0, BANCO: 0, NOTARIA: 0, REGISTRO: 0, GPA: 0, CATASTRO: 0, total: 0 };
  if (c.estado === 'DESISTIDO') return t;
  const fin = finAns(c, hoyIso);
  for (const tr of c.historial) {
    const ini = tr.entrada;
    const sal = tr.salida ?? hoyIso;
    if (tr.actividadId === 'mutacion-radicada') { t.CATASTRO += diasHabiles(ini, sal); continue; }
    const hasta = aDia(sal) < aDia(fin) ? sal : fin;
    if (aDia(hasta) <= aDia(ini)) continue;
    const d = diasHabiles(ini, hasta);
    if (tr.responsable !== 'GPA' && tr.responsable !== 'CATASTRO') t[tr.responsable] += d;
  }
  t.total = diasHabiles(c.fechaAsignacion, fin);
  t.GPA = Math.max(0, t.total - t.LOCATARIO - t.BANCO - t.NOTARIA - t.REGISTRO);
  return t;
};

export const diasCalendarioANS = (c: Caso, hoyIso = hoy()) => diasCalendario(c.fechaAsignacion, finAns(c, hoyIso)) + 1;

export interface ResumenANS {
  diasCalendario: number;
  cumpleContractual: boolean; // ≤ 90 días calendario
  interno: number;
  cumpleGPA: boolean; // ≤ 30 días hábiles internos
  cerradoANS: boolean; // ya se radicó la mutación catastral
  concentracion: { actor: Responsable; dias: number };
}

// Editables desde Configuración → Parámetros.
/** Contrato del caso: es la unidad de trabajo de la analista (un locatario, una gestión), sin importar cuántos PRG tenga. */
export const contratoDe = (c: Pick<Caso, 'contratos' | 'codigo'>) => c.contratos[0] || c.codigo;
export const numContratos = (casos: Pick<Caso, 'contratos' | 'codigo'>[]) => new Set(casos.map(contratoDe)).size;
/** Gestiones sin repetir: la misma gestión sobre varios PRG de un contrato (gestión masiva) cuenta una sola vez. */
export const gestionesUnicas = (casos: Caso[]) => {
  const vistas = new Set<string>();
  const out: Caso['gestiones'] = [];
  for (const c of casos) for (const g of c.gestiones) { const k = `${contratoDe(c)}|${g.usuarioId}|${g.fecha}`; if (!vistas.has(k)) { vistas.add(k); out.push(g); } }
  return out;
};

export let META_CONTRACTUAL = 90;
export let META_GPA = 30;
export const fijarMetasANS = (m: { contractual?: number; gpa?: number }) => { if (m.contractual != null) META_CONTRACTUAL = m.contractual; if (m.gpa != null) META_GPA = m.gpa; };

export const resumenANS = (c: Caso, hoyIso = hoy()): ResumenANS => {
  const t = tiemposActor(c, hoyIso);
  const dc = c.estado === 'DESISTIDO' ? 0 : diasCalendarioANS(c, hoyIso);
  const actores: Responsable[] = ['LOCATARIO', 'BANCO', 'NOTARIA', 'REGISTRO', 'GPA'];
  const top = actores.reduce((a, b) => (t[b] > t[a] ? b : a), 'GPA' as Responsable);
  return {
    diasCalendario: dc,
    cumpleContractual: dc <= META_CONTRACTUAL,
    interno: t.GPA,
    cumpleGPA: t.GPA <= META_GPA,
    cerradoANS: !!c.hitos.solicitudMutacion,
    concentracion: { actor: top, dias: t[top] },
  };
};

/** Los 17 tiempos de la base actual, por parejas de fechas (para el informe descargable y el banco). */
export const TIEMPOS_BASE: { col: string; desde: Hito | 'asignacion'; hasta: Hito; alt?: Hito }[] = [
  { col: 'Tiempo de Primer Contacto', desde: 'asignacion', hasta: 'notificacionInicial' },
  { col: 'Tiempo de Contactabilidad General', desde: 'notificacionInicial', hasta: 'contactoEfectivo' },
  { col: 'Tiempo Entrega Documentos', desde: 'contactoEfectivo', hasta: 'finEntregaDocs' },
  { col: 'Tiempo Validación Docs Abogado', desde: 'finEntregaDocs', hasta: 'finValidacionDocs' },
  { col: 'Tiempo Banco Listas', desde: 'notifBancoTransferencia', hasta: 'entregaListas' },
  { col: 'Tiempo Elaboración Minuta Abogado', desde: 'finValidacionDocs', hasta: 'finElaboracionMinuta' },
  { col: 'Tiempo Envío minuta a notaría', desde: 'finElaboracionMinuta', hasta: 'envioMinutaNotaria' },
  { col: 'Tiempo Gestión Firma Cliente', desde: 'finVoboMinuta', hasta: 'finFirmaLocatario' },
  { col: 'Tiempo Firma Banco', desde: 'finFirmaLocatario', hasta: 'finFirmaBanco' },
  { col: 'Tiempo Registro EP', desde: 'ingresoRegistro', hasta: 'finRegistro' },
  { col: 'Tiempo Buen Registro abogado', desde: 'finRegistro', hasta: 'envioBuenRegistro' },
  { col: 'Tiempo Notificación Cliente Finalización', desde: 'finRegistro', hasta: 'notifClienteRegistro' },
  { col: 'Tiempo Radicación Mutación - Analista', desde: 'envioBuenRegistro', hasta: 'solicitudMutacion' },
  { col: 'Tiempo Mutación - Catastro', desde: 'solicitudMutacion', hasta: 'finMutacion' },
];

export const tiemposBase = (c: Caso, hoyIso = hoy()): Record<string, number | ''> => {
  const out: Record<string, number | ''> = {};
  for (const t of TIEMPOS_BASE) {
    const a = t.desde === 'asignacion' ? c.fechaAsignacion : c.hitos[t.desde];
    if (!a || c.estado === 'DESISTIDO') { out[t.col] = c.estado === 'DESISTIDO' ? 0 : ''; continue; }
    out[t.col] = diasHabiles(a, c.hitos[t.hasta] ?? hoyIso);
  }
  return out;
};

/** Porcentaje de avance para el portal y la barra de la ficha. */
export const avance = (c: Caso) => {
  if (c.actividadId === 'mutacion-finalizada') return 100;
  return Math.round(((ACT[c.actividadId]?.orden ?? 1) - 1) / 29 * 95);
};

/** Casos de un mismo contrato o matrícula. */
export const relacionados = (c: Caso, todos: Caso[]) =>
  todos.filter((x) => x.codigo !== c.codigo && (x.contratos.some((k) => c.contratos.includes(k)) || x.matricula === c.matricula || x.documento === c.documento));

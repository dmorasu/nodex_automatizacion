/**
 * Pronóstico por persona (ajustes 29-oct): con el volumen de casos activos de su etapa y su ritmo real, ¿cumplirá el
 * indicador (ANS de cada actividad) y la meta del mes? Y si no, ¿por qué?
 *  - SOBRECARGA → «Requiere apoyo»: tiene más casos de los que su jornada permite frente al equipo, aunque gestione bien.
 *  - FALTA DE GESTIÓN → «Contratos requieren atención prioritaria por falta de gestión»: su carga es normal (o baja)
 *    pero registra menos gestión que el equipo y los contratos se están atrasando.
 * Así la coordinación no confunde a quien está desbordado con quien está gestionando poco.
 *
 * Modelo (simple y explicable):
 *  - Ritmo = actividades de su etapa que cerró en los últimos 28 días calendario (≈ 20 hábiles) / 20.
 *  - Gestión = seguimientos registrados por día hábil en esas 4 semanas.
 *  - Ambos se comparan con la mediana del equipo de su etapa, ajustando por jornada (medio tiempo = 0,5).
 *  - Cola: sus casos se atienden en orden de vencimiento del ANS; el caso i sale en ⌈(i+1) / ritmo⌉ días hábiles.
 *    De los que hoy están en plazo, los que a ese día ya pasarían el ANS «incumplirían». Los vencidos se informan aparte.
 *  - Meta del mes: lo logrado + (logros de los últimos 28 días / 20) × días hábiles que quedan.
 *  - Se alerta si cumpliría < 80 % del ANS, llegaría a < 90 % de la meta o no ha cerrado nada en 4 semanas.
 */
import { ACT } from './actividades';
import { aDia, deDia, diasHabiles, esHabilN } from './calendario';
import { requiereSeguimiento } from './indicadores';
import { logroDe, metaDe, sugerirMeta } from './metas';
import type { Caso, MetaMensual, Usuario } from './tipos';

export type NivelApoyo = 'apoyo' | 'gestion' | 'atencion' | 'ok';
export const NIVEL_APOYO: Record<NivelApoyo, string> = {
  apoyo: 'Requiere apoyo (sobrecarga)',
  gestion: 'Atención prioritaria por falta de gestión',
  atencion: 'Atención',
  ok: 'Va bien',
};

/** Contrato atrasado frente al ANS de su actividad actual. */
export interface Atrasado { codigo: string; contrato: string; actividad: string; debia: number; lleva: number; desfase: number }

export interface PronosticoApoyo {
  usuarioId: string;
  activos: number;
  /** Jornada (1 = tiempo completo). */
  jornada: number;
  /** Actividades que cierra por día hábil (últimos ~20 días hábiles). */
  ritmo: number;
  /** Seguimientos registrados por día hábil (últimos ~20 días hábiles). */
  gestionDia: number;
  /** Carga frente a la mediana del equipo, ajustada por jornada (1 = igual al equipo). */
  cargaRelativa: number;
  /** Gestión frente a la mediana del equipo, ajustada por jornada (1 = igual al equipo). */
  gestionRelativa: number;
  diasParaEvacuar: number | null;
  /** Casos que hoy aún están dentro del ANS de su actividad. */
  conAns: number;
  incumpliria: number;
  yaVencidos: number;
  cumplimientoAns: number | null;
  meta: number;
  logro: number;
  metaProyectada: number;
  /** Contratos fuera del ANS de su actividad, del más desfasado al menos. */
  atrasados: Atrasado[];
  nivel: NivelApoyo;
  motivos: string[];
}

const VENTANA = 28;
const HABILES_VENTANA = 20;

const habilesRestantesMes = (hoyIso: string) => {
  const [y, m] = hoyIso.split('-').map(Number);
  const fin = aDia(`${y}-${String(m).padStart(2, '0')}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`);
  let n = 0;
  for (let d = aDia(hoyIso) + 1; d <= fin; d++) if (esHabilN(d)) n++;
  return n;
};
const mediana = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0; };

/** Datos base de una persona (sin comparar con el equipo). */
const base = (casos: Caso[], u: Usuario, hoyIso: string) => {
  const desde = aDia(hoyIso) - VENTANA;
  const deSuEtapa = (actividadId: string) => ACT[actividadId].grupo === u.grupo;
  let cerradas = 0, logros28 = 0, gestiones = 0;
  for (const c of casos) {
    for (const t of c.historial) if (t.analistaId === u.id && t.salida && aDia(t.salida) > desde && deSuEtapa(t.actividadId)) cerradas++;
    for (const g of c.gestiones) if (g.usuarioId === u.id && g.origen !== 'PORTAL' && !g.notificacion && aDia((g.fechaReal ?? g.fecha).slice(0, 10)) > desde) gestiones++;
    const f = logroDe(c, u);
    if (f && aDia(f) > desde) logros28++;
  }
  const jornada = u.horario?.fraccion ?? 1;
  const activos = casos.filter((c) => c.analistaId === u.id && requiereSeguimiento(c) && c.estado !== 'SUSPENDIDO' && deSuEtapa(c.actividadId));
  return { jornada, activos, ritmo: cerradas / HABILES_VENTANA, gestionDia: gestiones / HABILES_VENTANA, logros28 };
};

export const pronosticoApoyo = (casos: Caso[], u: Usuario, equipo: Usuario[], metas: MetaMensual[], hoyIso: string): PronosticoApoyo | null => {
  if (!u.grupo) return null;
  const b = base(casos, u, hoyIso);
  // Referencia del equipo de su etapa (por jornada completa).
  const pares = equipo.filter((x) => x.activo && x.grupo === u.grupo).map((x) => base(casos, x, hoyIso));
  const medCarga = mediana(pares.map((p) => p.activos.length / p.jornada)) || 1;
  const medGestion = mediana(pares.map((p) => p.gestionDia / p.jornada)) || 1;
  const cargaRelativa = b.activos.length / b.jornada / medCarga;
  const gestionRelativa = b.gestionDia / b.jornada / medGestion;
  const { ritmo, activos } = b;
  const tramoActual = (c: Caso) => c.historial[c.historial.length - 1]?.entrada ?? c.fechaAsignacion;
  const atrasados: Atrasado[] = [];
  const holguras = activos.flatMap((c) => {
    const ans = ACT[c.actividadId].ansDias;
    if (ans == null) return [];
    const lleva = diasHabiles(tramoActual(c), hoyIso);
    if (lleva > ans) atrasados.push({ codigo: c.codigo, contrato: c.contratos[0] ?? c.codigo, actividad: ACT[c.actividadId].nombre, debia: ans, lleva, desfase: lleva - ans });
    return [ans - lleva];
  }).sort((x, y) => x - y);
  atrasados.sort((x, y) => y.desfase - x.desfase);
  const r = Math.max(ritmo, 0.05);
  const yaVencidos = holguras.filter((h) => h < 0).length;
  const enPlazo = holguras.length - yaVencidos;
  const incumpliria = holguras.filter((h, i) => h >= 0 && Math.ceil((i + 1) / r) > h).length;
  const cumplimientoAns = enPlazo ? 1 - incumpliria / enPlazo : null;
  const mes = hoyIso.slice(0, 7);
  const meta = Math.round((metaDe(metas, u.id, mes)?.valor ?? sugerirMeta(casos, u, equipo, mes).sugerida));
  const logro = casos.filter((c) => logroDe(c, u)?.startsWith(mes)).length;
  const metaProyectada = Math.round(logro + (b.logros28 / HABILES_VENTANA) * habilesRestantesMes(hoyIso));
  const motivos: string[] = [];
  if (cumplimientoAns != null && cumplimientoAns < 0.9) motivos.push(`Al ritmo actual (${ritmo.toFixed(1)} por día) incumpliría el ANS en ${incumpliria} de los ${enPlazo} casos que hoy están en plazo${yaVencidos ? ` (y ya tiene ${yaVencidos} fuera del ANS)` : ''}.`);
  if (metaProyectada < meta) motivos.push(`Cerraría el mes con ${metaProyectada} de ${meta} de la meta.`);
  if (activos.length && ritmo === 0) motivos.push(`No ha cerrado actividades en las últimas 4 semanas y tiene ${activos.length} casos activos.`);
  const enRiesgo = (cumplimientoAns != null && cumplimientoAns < 0.8) || metaProyectada < meta * 0.9 || (activos.length > 0 && ritmo === 0) || atrasados.length >= Math.max(3, activos.length * 0.3);
  // ¿Por qué? Falta de gestión: registra menos de 80 % de la gestión del equipo (por jornada) sin tener más carga.
  // Si gestiona como el equipo (o tiene más carga) y aun así no alcanza, el problema es el volumen: requiere apoyo.
  const faltaGestion = gestionRelativa < 0.8 && cargaRelativa < 1.2;
  const sobrecarga = !faltaGestion;
  if (enRiesgo) motivos.unshift(faltaGestion
    ? `Su carga es ${cargaRelativa < 0.9 ? 'menor que' : 'similar a'} la del equipo, pero registra ${Math.round((1 - gestionRelativa) * 100)} % menos gestión: los contratos se atrasan por falta de gestión.`
    : cargaRelativa >= 1.2
      ? `Tiene ${Math.round((cargaRelativa - 1) * 100)} % más casos que el equipo para su jornada y gestiona al ritmo del equipo: necesita apoyo o redistribuir.`
      : `Gestiona al ritmo del equipo, pero con ${activos.length} casos activos y ${atrasados.length} fuera del ANS no alcanza a ponerse al día: el volumen requiere apoyo.`);
  const atencion = !enRiesgo && ((cumplimientoAns != null && cumplimientoAns < 0.9) || metaProyectada < meta);
  return {
    usuarioId: u.id, activos: activos.length, jornada: b.jornada, ritmo, gestionDia: b.gestionDia, cargaRelativa, gestionRelativa,
    diasParaEvacuar: ritmo > 0 ? Math.ceil(activos.length / ritmo) : null,
    conAns: enPlazo, incumpliria, yaVencidos, cumplimientoAns, meta, logro, metaProyectada, atrasados,
    nivel: enRiesgo ? (sobrecarga ? 'apoyo' : 'gestion') : atencion ? 'atencion' : 'ok', motivos,
  };
};

/** Fecha aproximada en que sacaría todo lo que tiene hoy (para mostrarla en la vista de la persona). */
export const fechaEvacuacion = (p: PronosticoApoyo, hoyIso: string): string | null => {
  if (p.diasParaEvacuar == null) return null;
  let d = aDia(hoyIso), n = 0;
  while (n < p.diasParaEvacuar) { d++; if (esHabilN(d)) n++; }
  return deDia(d);
};

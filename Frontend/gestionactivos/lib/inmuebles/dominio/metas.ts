/**
 * Metas mensuales por persona (decisión 28-oct): las fija la coordinación, pero la plataforma SUGIERE una
 * meta realista con lo que la persona tiene en fábrica (casos en su etapa que pueden llegar al resultado
 * este mes) y con lo que ha logrado en los últimos 3 meses.
 *
 * Resultado que mide cada equipo (el foco de su etapa):
 *  - Contacto: casos con documentos recibidos del locatario (hito finEntregaDocs).
 *  - Escrituración y registro: escrituras ingresadas a registro (ingresoRegistro).
 *  - Jurídico: minutas elaboradas (finElaboracionMinuta).
 *  - Catastro: mutaciones radicadas (solicitudMutacion).
 */
import { ACT } from './actividades';
import { requiereSeguimiento } from './indicadores';
import type { Caso, Grupo, Hito, MetaMensual, Usuario } from './tipos';

export interface MetricaEquipo { hito: Hito; nombre: string; unidad: string; fabrica: string[]; descFabrica: string }

export const METRICA: Record<Grupo, MetricaEquipo> = {
  CONTACTO: { hito: 'finEntregaDocs', nombre: 'Documentos recibidos', unidad: 'casos con documentos', fabrica: ['contacto-inicial', 'segundo-contacto', 'contacto-no-efectivo', 'ilocalizado', 'contacto-ok', 'escalado-banco', 'docs-incompletos'], descFabrica: 'casos en contacto que aún no entregan documentos' },
  ESCRITURACION: { hito: 'ingresoRegistro', nombre: 'Escrituras ingresadas a registro', unidad: 'escrituras', fabrica: ['seguimiento-entrega-minuta', 'actualizacion-docs', 'coordinacion-firmas', 'firma-locatario', 'firma-apoderado', 'legalizacion-notaria', 'pago-rentas'], descFabrica: 'casos en escrituración antes del registro' },
  JURIDICO: { hito: 'finElaboracionMinuta', nombre: 'Minutas elaboradas', unidad: 'minutas', fabrica: ['validacion-documentos', 'listas-control', 'elaboracion-minuta'], descFabrica: 'casos en validación de documentos o minuta' },
  CATASTRO: { hito: 'solicitudMutacion', nombre: 'Mutaciones radicadas', unidad: 'radicaciones', fabrica: ['recuperacion-ep', 'buen-registro', 'pendiente-radicacion'], descFabrica: 'casos desde la EP registrada hasta pendiente de radicar' },
};

/** ¿El resultado de este caso (su hito) se le atribuye a la persona? (estaba a su cargo cuando ocurrió) */
export const logroDe = (c: Caso, u: Pick<Usuario, 'id' | 'grupo'>): string | null => {
  if (!u.grupo) return null;
  const m = METRICA[u.grupo];
  const f = c.hitos[m.hito];
  if (!f) return null;
  const tramo = c.historial.find((t) => t.analistaId === u.id && ACT[t.actividadId].grupo === u.grupo && (t.salida === f || t.entrada === f));
  if (tramo) return f;
  // Catastro: la radicación la hace el equipo de catastro aunque el tramo anterior fuera jurídico.
  if (u.grupo === 'CATASTRO' && c.historial.some((t) => t.actividadId === 'pendiente-radicacion' && t.analistaId === u.id)) return f;
  return null;
};

export const logrosPorMes = (casos: Caso[], u: Pick<Usuario, 'id' | 'grupo'>) => {
  const m = new Map<string, number>();
  for (const c of casos) { const f = logroDe(c, u); if (f) m.set(f.slice(0, 7), (m.get(f.slice(0, 7)) ?? 0) + 1); }
  return m;
};

/** Casos en fábrica de la persona: activos, en actividades que todavía pueden llegar al resultado. */
export const enFabrica = (casos: Caso[], u: Usuario, equipo: Usuario[]): Caso[] => {
  if (!u.grupo) return [];
  const acts = new Set(METRICA[u.grupo].fabrica);
  const activos = casos.filter((c) => requiereSeguimiento(c) && c.estado !== 'SUSPENDIDO' && acts.has(c.actividadId));
  const mios = activos.filter((c) => c.analistaId === u.id);
  if (u.grupo !== 'CATASTRO') return mios;
  // Lo que viene en camino a catastro (aún con jurídico/escrituración) se reparte entre el equipo de catastro.
  const enCamino = activos.filter((c) => ACT[c.actividadId].grupo !== 'CATASTRO');
  const n = Math.max(1, equipo.filter((x) => x.activo && x.grupo === 'CATASTRO').length);
  return [...mios, ...enCamino.slice(0, Math.ceil(enCamino.length / n))];
};

const mesAnterior = (mes: string, k: number) => { const [y, m] = mes.split('-').map(Number); const d = new Date(y, m - 1 - k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

export interface Sugerencia { sugerida: number; promedio: number; fabrica: number; explicacion: string }

/**
 * Meta sugerida = lo que ha logrado en promedio (últimos 3 meses) con un 10 % de mejora, sin pasar de lo que
 * tiene en fábrica (no se le puede pedir más de lo que tiene para gestionar). Mínimo 1.
 */
export const sugerirMeta = (casos: Caso[], u: Usuario, equipo: Usuario[], mes: string): Sugerencia => {
  const porMes = logrosPorMes(casos, u);
  const ult = [1, 2, 3].map((k) => porMes.get(mesAnterior(mes, k)) ?? 0);
  const promedio = ult.reduce((a, b) => a + b, 0) / 3;
  const fabrica = enFabrica(casos, u, equipo).length;
  // Tope realista: lo que ya logró este mes + lo que aún tiene en fábrica.
  const tope = fabrica + (porMes.get(mes) ?? 0);
  const meta = Math.max(1, Math.min(tope || Math.round(promedio * 1.1), Math.round(promedio * 1.1)));
  return { sugerida: meta, promedio: Math.round(promedio * 10) / 10, fabrica, explicacion: `Promedio de los últimos 3 meses: ${Math.round(promedio * 10) / 10}; en fábrica: ${fabrica} ${METRICA[u.grupo!].descFabrica}.` };
};

export const metaDe = (metas: MetaMensual[], usuarioId: string, mes: string) => [...metas].reverse().find((m) => m.usuarioId === usuarioId && m.mes === mes) ?? null;

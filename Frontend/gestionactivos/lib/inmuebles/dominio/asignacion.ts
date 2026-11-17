/**
 * Asignación automática de analistas por CONTRATO (especificación funcional de Torre de Control, 28-oct-2026).
 * Reemplaza la fórmula de Excel de la columna ANALISTA para la etapa de contacto:
 *
 *  Regla 1. Si el contrato ya tiene analista (distribución anterior con corte 22/07/2026, asignación automática
 *           previa o ajuste manual), se conserva. Nunca se recalcula masivamente.
 *  Regla 2. Un contrato nuevo recibe la siguiente posición dentro de la lista estable de contratos únicos
 *           (orden de llegada, guardado) y se reparte por alternancia: posición impar → Sarita Vásquez,
 *           posición par → Valentina Querubín (el orden del equipo de contacto define quién es impar/par).
 *
 * Alcance (configurable, no disperso en la interfaz):
 *  - Estados: EN TRÁMITE, SUSPENDIDO, FINALIZADO.
 *  - Actividades de CONTACTO CON EL LOCATARIO: Contacto inicial, Segundo contacto, Seguimiento contacto no efectivo,
 *    Contacto OK pte envío docs, Documentos incompletos, Locatario ilocalizado, Validación listas de control,
 *    Escalado a banco - etapa docs.
 *  - Regla especial: ESCRITURACIÓN · Seguimiento entrega minuta - Actualización docs y/o paz y salvos.
 *  - Sin actividad o Mutación catastral finalizada: sin asignación por esta regla.
 *
 * Diferencias con lo que había en la versión de pruebas (documentadas antes del cambio):
 *  - Antes el reparto era por un hash del número de contrato; no garantizaba equilibrio ni conservaba el
 *    histórico si cambiaba el equipo. Ahora es por posición estable y la asignación queda guardada.
 *  - Antes la reasignación manual era por caso; ahora, dentro de este alcance, se reasigna el CONTRATO
 *    (todos sus PRG en actividades de la regla pasan a la misma analista), con quién, cuándo y motivo.
 */
import { ACT } from './actividades';
import type { Estado, Etapa, Usuario } from './tipos';

export const REGLA_REPARTO = {
  estados: ['EN TRÁMITE', 'SUSPENDIDO', 'FINALIZADO'] as Estado[],
  actividades: ['contacto-inicial', 'segundo-contacto', 'contacto-no-efectivo', 'contacto-ok', 'docs-incompletos', 'ilocalizado', 'listas-control', 'escalado-banco'],
  /** Actividades de otra etapa que también participan (etapa + actividad, como la fórmula). */
  especiales: [{ etapa: 'ESCRITURACIÓN' as Etapa, actividad: 'actualizacion-docs' }],
  excluidas: ['mutacion-finalizada'],
  /** Fecha de corte de la hoja DISTRIBUCIÓN ANTERIOR. */
  corteHistorico: '2026-07-22',
};

export type OrigenAsignacion = 'HISTORICO' | 'AUTOMATICA' | 'MANUAL';

export interface RegistroAsignacion {
  contrato: string;
  analistaId: string;
  origen: OrigenAsignacion;
  /** Regla aplicada, en texto (queda en la auditoría). */
  regla: string;
  fecha: string; // ISO día
  usuarioId: string; // usuario o 'sistema'
  motivo?: string;
  posicion?: number;
}

/** Asignación vigente de cada contrato + historial completo de cambios + posición estable de llegada. */
export interface TablaAsignaciones {
  actual: Map<string, RegistroAsignacion>;
  historial: RegistroAsignacion[];
  /** Posición (1, 2, 3…) de cada contrato en la lista estable de contratos únicos. */
  posiciones: Map<string, number>;
}

export const tablaVacia = (): TablaAsignaciones => ({ actual: new Map(), historial: [], posiciones: new Map() });

/** Turno que le toca al siguiente contrato repartido. Los contratos de un mismo caso comparten turno. */
export const siguientePosicion = (t: TablaAsignaciones) => Math.max(0, ...t.posiciones.values()) + 1;

export const clonarTabla = (t: TablaAsignaciones): TablaAsignaciones => ({ actual: new Map(t.actual), historial: [...t.historial], posiciones: new Map(t.posiciones) });

/** Validador de elegibilidad: ¿el registro participa en la regla de reparto por contrato? */
export const esElegible = (estado: Estado | '' | null | undefined, actividadId: string | null | undefined): boolean => {
  if (!actividadId || !estado) return false;
  if (!REGLA_REPARTO.estados.includes(estado as Estado)) return false;
  if (REGLA_REPARTO.excluidas.includes(actividadId)) return false;
  if (REGLA_REPARTO.actividades.includes(actividadId)) return true;
  const a = ACT[actividadId];
  return !!a && REGLA_REPARTO.especiales.some((e) => e.etapa === a.etapa && e.actividad === actividadId);
};

/** Número de contrato normalizado (solo dígitos). Vacío si no tiene número. */
export const normContrato = (c: string | null | undefined) => (c ?? '').replace(/\D/g, '');

/** Contrato que manda la asignación: el primero que ya tenga analista; si ninguno, el primero con número. */
export const contratoClave = (contratos: string[], tabla: TablaAsignaciones): string => {
  const limpios = contratos.map(normContrato).filter(Boolean);
  return limpios.find((k) => tabla.actual.has(k)) ?? limpios[0] ?? '';
};

/** Equipo que participa en el reparto, en orden (el primero recibe el 1.º, 3.º, 5.º… contrato que llega). */
export const equipoReparto = (usuarios: Usuario[]) =>
  usuarios.filter((u) => u.activo && u.grupo === 'CONTACTO').sort((a, b) => (a.ordenReparto ?? 99) - (b.ordenReparto ?? 99) || a.id.localeCompare(b.id));

/** Servicio de consulta histórica: analista vigente del contrato, o null. */
export const analistaDeContrato = (tabla: TablaAsignaciones, contratos: string[]) => {
  const k = contratoClave(contratos, tabla);
  return k ? tabla.actual.get(k) ?? null : null;
};

/**
 * Motor de distribución. Devuelve la tabla (nueva, sin modificar la original) y el registro aplicado.
 * Si el contrato ya tiene analista, la conserva (no sobrescribe históricas ni manuales).
 * Todos los contratos del caso quedan apuntando a la misma analista (evita que un contrato quede repartido).
 */
export const asignarContrato = (
  tablaIn: TablaAsignaciones, contratos: string[], usuarios: Usuario[], fecha: string, usuarioId = 'sistema',
): { tabla: TablaAsignaciones; registro: RegistroAsignacion | null } => {
  const clave = contratoClave(contratos, tablaIn);
  if (!clave) return { tabla: tablaIn, registro: null }; // contrato sin número: queda para asignación manual
  const previo = tablaIn.actual.get(clave);
  const tabla = clonarTabla(tablaIn);
  let registro = previo ?? null;
  if (!previo) {
    const equipo = equipoReparto(usuarios);
    if (!equipo.length) return { tabla: tablaIn, registro: null };
    const posicion = tabla.posiciones.get(clave) ?? siguientePosicion(tabla);
    tabla.posiciones.set(clave, posicion);
    const analista = equipo[(posicion - 1) % equipo.length];
    registro = { contrato: clave, analistaId: analista.id, origen: 'AUTOMATICA', regla: `Contrato nuevo · turno ${posicion} en orden de llegada · reparto entre ${equipo.length}`, fecha, usuarioId, posicion };
    tabla.actual.set(clave, registro);
    tabla.historial.push(registro);
  }
  // Los demás contratos del mismo caso quedan con la misma analista.
  for (const k of contratos.map(normContrato).filter(Boolean)) {
    if (k === clave || tabla.actual.has(k)) continue;
    if (!tabla.posiciones.has(k)) tabla.posiciones.set(k, tabla.posiciones.get(clave) ?? siguientePosicion(tabla));
    const r: RegistroAsignacion = { contrato: k, analistaId: registro!.analistaId, origen: registro!.origen, regla: `Mismo caso que el contrato ${clave}`, fecha, usuarioId };
    tabla.actual.set(k, r); tabla.historial.push(r);
  }
  return { tabla, registro };
};

/** Ajuste manual autorizado: cambia la analista del contrato y deja quién, cuándo y por qué. */
export const reasignarContrato = (tablaIn: TablaAsignaciones, contrato: string, analistaId: string, usuarioId: string, fecha: string, motivo: string): TablaAsignaciones => {
  const k = normContrato(contrato);
  if (!k) return tablaIn;
  const tabla = clonarTabla(tablaIn);
  const antes = tabla.actual.get(k);
  const r: RegistroAsignacion = { contrato: k, analistaId, origen: 'MANUAL', regla: 'Ajuste manual autorizado', fecha, usuarioId, motivo, posicion: antes?.posicion ?? tabla.posiciones.get(k) };
  tabla.actual.set(k, r); tabla.historial.push(r);
  return tabla;
};

/** Historial de un contrato, del más reciente al más antiguo. */
export const historialContrato = (tabla: TablaAsignaciones, contrato: string) => tabla.historial.filter((r) => r.contrato === normContrato(contrato)).reverse();

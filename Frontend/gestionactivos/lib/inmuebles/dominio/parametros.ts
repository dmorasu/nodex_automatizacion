/**
 * Tiempos que la coordinación edita en Configuración → Parámetros. Todo el sistema los lee de aquí.
 * Son dos relojes distintos (Torre de Control, 3-nov):
 *  - ANS del banco: de la asignación a la RADICACIÓN de la mutación (META_CONTRACTUAL, en indicadores.ts). Ahí se cierra.
 *  - Catastro: de la radicación a la mutación finalizada. No suma al ANS; se mide aparte para saber cuánto lleva cada caso.
 */
import { diasCalendario, diasHabiles } from './calendario';
import type { Caso, Etapa } from './tipos';

/** Tiempo de cada etapa según el Anexo Operativo (sección 6), en días hábiles. */
export const PASOS_ETAPA: Record<Etapa, { t: string; dias: number }[]> = {
  'CONTACTO CON EL LOCATARIO': [{ t: 'Contacto inicial', dias: 2 }, { t: 'Entrega de documentos', dias: 5 }, { t: 'Validación de documentos', dias: 1 }],
  'ESCRITURACIÓN': [{ t: 'Elaboración de minuta', dias: 2 }, { t: 'Envío a notaría y coordinación de firmas', dias: 1 }, { t: 'Firmas del locatario', dias: 5 }, { t: 'Firma del apoderado y envío a protocolo', dias: 3 }, { t: 'Firma y legalización de notaría', dias: 3 }],
  'REGISTRO ESCRITURA': [{ t: 'Seguimiento de registro', dias: 3 }, { t: 'Notificación de escritura registrada', dias: 1 }],
  'CALIFICACIÓN CTL': [{ t: 'Calificación del CTL', dias: 1 }],
  'MUTACIÓN CATASTRAL': [{ t: 'Radicación de la mutación', dias: 5 }],
};

export type UnidadDias = 'calendario' | 'hábiles';

export const TIEMPOS = {
  /** ANS de radicación desde el buen registro: es el paso de la etapa de mutación. */
  get ansRadicacion() { return PASOS_ETAPA['MUTACIÓN CATASTRAL'][0].dias; },
  /** Máximo para el primer contacto desde la asignación: es el primer paso de la etapa de contacto. */
  get primerContacto() { return PASOS_ETAPA['CONTACTO CON EL LOCATARIO'][0].dias; },
  /** Desde este día el ANS contractual queda en riesgo. */
  riesgoAns: 75,
  /** Lo que se espera que catastro tarde en finalizar la mutación. */
  mutacion: 90,
  unidadMutacion: 'calendario' as UnidadDias,
  /** Desde este día radicada, la ficha y la cola dicen cuánto falta. */
  avisoMutacion: 30,
  /** Cuando faltan estos días, la mutación pasa a ámbar. */
  porVencerMutacion: 30,
  /** Hasta estos días hábiles el analista acepta la fecha que da el locatario; más, escala al banco. */
  plazoCompromiso: 5,
  /** Días hábiles desde los que un caso queda estacionado en registro: promedio general, no sale del Anexo. */
  estacionadoRegistro: 15,
  /** Franjas de atraso del orden de gestión, en días hábiles: de 1 a la primera, hasta la segunda y más de la segunda. */
  franjaAtraso1: 5,
  franjaAtraso2: 10,
};

/** Franja del atraso: 0 sin vencer; a mayor número, más vencida. */
export const franjaAtraso = (dias: number) => (dias <= 0 ? 0 : dias <= TIEMPOS.franjaAtraso1 ? 1 : dias <= TIEMPOS.franjaAtraso2 ? 2 : 3);
export const textoFranjas = () => `más de ${TIEMPOS.franjaAtraso2}, de ${TIEMPOS.franjaAtraso1 + 1} a ${TIEMPOS.franjaAtraso2} y de 1 a ${TIEMPOS.franjaAtraso1} días hábiles`;

/** Días que lleva la mutación con catastro, en la unidad parametrizada. */
export const diasMutacion = (desde: string, hasta: string) => (TIEMPOS.unidadMutacion === 'hábiles' ? diasHabiles(desde, hasta) : diasCalendario(desde, hasta));
export const textoPlazoMutacion = () => `${TIEMPOS.mutacion} días ${TIEMPOS.unidadMutacion}`;

/** Cuánto lleva un caso que ya está en mutación: radicada, días con catastro; por radicar, días hábiles desde el buen registro. */
export const tiempoEnMutacion = (c: Pick<Caso, 'hitos' | 'historial'>, hoyIso: string, enMutacion: boolean): { texto: string; dias: number; fuera: boolean } | null => {
  if (c.hitos.solicitudMutacion) {
    const dias = diasMutacion(c.hitos.solicitudMutacion, c.hitos.finMutacion ?? hoyIso);
    return { dias, fuera: dias > TIEMPOS.mutacion, texto: `${dias} de ${TIEMPOS.mutacion}${c.hitos.finMutacion ? ' · finalizada' : ''}` };
  }
  if (!enMutacion) return null;
  const dias = diasHabiles(c.hitos.envioBuenRegistro ?? c.historial[c.historial.length - 1].entrada, hoyIso);
  return { dias, fuera: dias > TIEMPOS.ansRadicacion, texto: `Por radicar · ${dias} de ${TIEMPOS.ansRadicacion} hábiles` };
};

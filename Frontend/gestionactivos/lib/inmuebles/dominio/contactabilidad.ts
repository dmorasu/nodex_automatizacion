import { TIEMPOS } from './parametros';
import type { Caso, Gestion } from './tipos';
import { ACT } from './actividades';

export const RESULTADOS_CONTACTO: { id: import('./tipos').ResultadoContacto; etiqueta: string; grupo: string }[] = [
  { id: 'CONTACTO_EFECTIVO', etiqueta: 'Contacto efectivo · confirmó recepción de la solicitud', grupo: 'Contacto logrado' },
  { id: 'PIDE_RELLAMADA', etiqueta: 'Contacto efectivo · solicita una nueva llamada', grupo: 'Contacto logrado' },
  { id: 'COMPROMISO_DOCUMENTOS', etiqueta: 'Contacto efectivo · acuerda fecha de entrega de documentos', grupo: 'Contacto logrado' },
  { id: 'SOLICITA_PLAZO_MAYOR_5', get etiqueta() { return `Contacto efectivo · solicita más de ${TIEMPOS.plazoCompromiso} días hábiles`; }, grupo: 'Contacto logrado' },
  { id: 'DESISTE_PROCESO', etiqueta: 'Contacto efectivo · locatario desiste del proceso', grupo: 'Contacto logrado' },
  { id: 'NO_CONTESTA', etiqueta: 'No contestó', grupo: 'Sin contacto' },
  { id: 'LINEA_OCUPADA', etiqueta: 'Línea ocupada', grupo: 'Sin contacto' },
  { id: 'LLAMADA_RECHAZADA', etiqueta: 'Llamada rechazada', grupo: 'Sin contacto' },
  { id: 'BUZON_VOZ', etiqueta: 'Buzón de voz', grupo: 'Sin contacto' },
  { id: 'FUERA_COBERTURA', etiqueta: 'Fuera de cobertura', grupo: 'Sin contacto' },
  { id: 'TELEFONO_INVALIDO', etiqueta: 'Teléfono inválido o fuera de servicio', grupo: 'Dato por actualizar' },
  { id: 'TELEFONO_NO_CORRESPONDE', etiqueta: 'Número telefónico no corresponde al locatario', grupo: 'Dato por actualizar' },
  { id: 'REBOTE_CORREO', etiqueta: 'Correo electrónico rebotado', grupo: 'Dato por actualizar' },
];
export const etiquetaResultadoContacto = (id: import('./tipos').ResultadoContacto) => RESULTADOS_CONTACTO.find((r) => r.id === id)?.etiqueta ?? id;
export const requiereAvisoDatosContacto = (id: import('./tipos').ResultadoContacto) => ['TELEFONO_INVALIDO', 'TELEFONO_NO_CORRESPONDE', 'REBOTE_CORREO'].includes(id);
export const esContactoEfectivo = (id: import('./tipos').ResultadoContacto) => ['CONTACTO_EFECTIVO', 'PIDE_RELLAMADA', 'COMPROMISO_DOCUMENTOS', 'SOLICITA_PLAZO_MAYOR_5', 'DESISTE_PROCESO'].includes(id);
export const esSinContacto = (id: import('./tipos').ResultadoContacto) => ['NO_CONTESTA', 'LINEA_OCUPADA', 'LLAMADA_RECHAZADA', 'BUZON_VOZ', 'FUERA_COBERTURA'].includes(id);

const EFECTIVOS = new Set(['CONTACTO_EFECTIVO', 'PIDE_RELLAMADA', 'COMPROMISO_DOCUMENTOS', 'SOLICITA_PLAZO_MAYOR_5', 'DESISTE_PROCESO']);
const SIN_CONTACTO = new Set(['NO_CONTESTA', 'LINEA_OCUPADA', 'LLAMADA_RECHAZADA', 'BUZON_VOZ', 'FUERA_COBERTURA']);
const FALLIDOS = new Set([...SIN_CONTACTO, 'TELEFONO_INVALIDO', 'TELEFONO_NO_CORRESPONDE', 'REBOTE_CORREO']);

/** Eventos de llamada de la actividad vigente; empezar una actividad nueva reinicia la cuenta del ciclo. */
export const llamadasDelTramoActual = (caso: Caso): Gestion[] => {
  const tramo = [...caso.historial].reverse().find((t) => t.actividadId === caso.actividadId && !t.salida);
  const desde = tramo?.entrada ?? caso.fechaCreacion;
  // La gestión que trajo el caso a esta actividad cierra la cuenta anterior, aunque todo pase el mismo día.
  const entrada = caso.gestiones.map((g) => g.actividadNueva).lastIndexOf(caso.actividadId);
  return caso.gestiones.slice(entrada + 1).filter((g) => !!g.contacto && (g.fechaReal ?? g.fecha.slice(0, 10)) >= desde).sort((a, b) => a.fecha.localeCompare(b.fecha));
};

/** Cuenta intentos consecutivos sin contacto, reiniciando el conteo cuando sí se logró hablar. */
export const intentosSinContactoEfectivo = (caso: Caso): number => {
  let n = 0;
  for (const g of llamadasDelTramoActual(caso)) {
    if (EFECTIVOS.has(g.contacto!.resultado)) n = 0;
    else if (FALLIDOS.has(g.contacto!.resultado)) n++;
  }
  return n;
};

/** Alerta automática, visible para coordinación sin mover el caso fuera de la cola de su analista. */
export const requiereEscalamientoContacto = (caso: Caso): boolean => {
  if (caso.estado !== 'EN TRÁMITE' || ACT[caso.actividadId]?.grupo !== 'CONTACTO') return false;
  const eventos = llamadasDelTramoActual(caso);
  const ultimo = eventos.at(-1)?.contacto?.resultado;
  return ultimo === 'TELEFONO_INVALIDO' || ultimo === 'TELEFONO_NO_CORRESPONDE' || ultimo === 'REBOTE_CORREO' || ultimo === 'SOLICITA_PLAZO_MAYOR_5' || (!!ultimo && esSinContacto(ultimo) && intentosSinContactoEfectivo(caso) >= 3);
};

/* ------------------------------ Validación de datos de contacto (formulario, cargue y creación) ------------------------------ */
export const celularValido = (v?: string) => /^\d{10}$/.test((v ?? '').replace(/\s/g, ''));
export const fijoValido = (v?: string) => { const n = (v ?? '').replace(/\D/g, ''); return n.length >= 7 && n.length <= 12 && /^[\d\s+()-]+$/.test(v ?? ''); };
export const correoValido = (v?: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((v ?? '').trim());
export const tieneTelefonoValido = (c?: Pick<import('./tipos').Contacto, 'telefono' | 'telefonoFijo'>) => !!c && (celularValido(c.telefono) || fijoValido(c.telefonoFijo));

/** Problema del celular o fijo de un contacto, para mostrarlo de una vez mientras se digita. */
export const errorCelular = (v?: string) => (v && !celularValido(v) ? `El celular debe tener 10 dígitos; lleva ${(v ?? '').replace(/\D/g, '').length}.` : undefined);
export const errorFijo = (v?: string) => (v && !fijoValido(v) ? 'El fijo debe tener entre 7 y 12 dígitos, con indicativo (ej. 604 604 1990).' : undefined);
export const errorCorreo = (v?: string) => (v && !correoValido(v) ? 'El correo no tiene un formato válido.' : undefined);

/**
 * ¿Qué pasa con el contacto del caso? El teléfono malo del principal NO va al banco de una vez si hay otro número
 * para llamar: la analista llama a ese y queda una alerta para actualizar. Si no hay ningún número válido, sí se
 * le pide al banco, igual que cuando falta el correo principal o el nombre.
 */
export const diagnosticoContacto = (contactos: import('./tipos').Contacto[]) => {
  const p = contactos[0];
  const telPrincipalOk = tieneTelefonoValido(p);
  const otroTelefono = contactos.slice(1).find((c) => tieneTelefonoValido(c));
  const correoOk = correoValido(p?.correo);
  const nombreOk = !!p?.nombre?.trim();
  return {
    telPrincipalOk, correoOk, nombreOk, otroTelefono,
    /** Hay algo por corregir en el contacto principal. */
    incompleto: !telPrincipalOk || !correoOk || !nombreOk,
    /** Va aviso a Marbel y Michael: falta nombre o correo, o no hay ningún teléfono válido en todo el caso. */
    requiereBanco: !nombreOk || !correoOk || (!telPrincipalOk && !otroTelefono),
  };
};
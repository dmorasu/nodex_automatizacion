/**
 * Clasificación automática (Torre de Control, 3-nov-2026): lo que es obvio según lo que pasó no lo mueve el analista.
 * La llamada, la carga de un documento, la revisión de la abogada y la cita de firma ya dicen a qué actividad pasa el caso.
 * Cada movimiento queda en la trazabilidad; la marcación manual queda como opción, con las actividades que corresponden.
 * Siguen manuales: desistir o suspender, las decisiones jurídicas (visto bueno, validación jurídica),
 * programar al corresponsal y Locatario ilocalizado, que es por razones reales con su tipificación, no por reintentos.
 */
import { TIEMPOS } from './parametros';
import { ACT, actividadesPermitidas, escaladoDeEtapa, esEscalado, SIGUIENTES } from './actividades';
import { diasHabiles, fmt, habilDesde, sumarHabiles } from './calendario';
import { diagnosticoContacto, esSinContacto, intentosSinContactoEfectivo, requiereAvisoDatosContacto } from './contactabilidad';
import { TIPO_DOC, ultimoDoc } from './documentos';
import { documentosPendientes } from './notificaciones';
import { docsFaltantesSugeridos, documentosDelLocatario, type Escalamiento } from './tipificacion';
import type { Caso, ResultadoContacto } from './tipos';

export interface ClasificacionLlamada {
  actividad: string | null;
  /** Fecha del siguiente seguimiento, cuando no es la automática de la actividad. */
  proxima?: string;
  escalamiento?: Escalamiento;
  /** Lo que va a pasar, dicho para el analista antes de guardar. */
  texto: string;
}

const ANTES_DEL_CONTACTO = ['contacto-inicial', 'segundo-contacto', 'contacto-no-efectivo', 'ilocalizado'];
const TRAS_TRES_INTENTOS: Record<string, string> = { 'contacto-inicial': 'segundo-contacto', 'segundo-contacto': 'contacto-no-efectivo' };
/** Documentos entregados: de estas actividades pasa solo a validación. */
const ESPERANDO_DOCUMENTOS = [...ANTES_DEL_CONTACTO, 'contacto-ok', 'docs-incompletos'];

/** A qué actividad pasa el caso según el resultado de la llamada y su número de intento. */
export const clasificarLlamada = (c: Caso, resultado: ResultadoContacto, fecha: string | undefined, hoyIso: string): ClasificacionLlamada => {
  const a = c.actividadId;
  const haciaOk = ANTES_DEL_CONTACTO.includes(a) ? 'contacto-ok' : null;
  const destino = haciaOk ? `Pasa a ${ACT[haciaOk].nombre}. ` : '';
  const plazoMayor = resultado === 'SOLICITA_PLAZO_MAYOR_5' || (resultado === 'COMPROMISO_DOCUMENTOS' && !!fecha && diasHabiles(hoyIso, fecha) > TIEMPOS.plazoCompromiso);
  if (resultado === 'DESISTE_PROCESO') {
    const ya = esEscalado(a);
    return { actividad: ya ? null : escaladoDeEtapa(a), escalamiento: { motivo: 'DESISTE_PROCESO' }, texto: `${ya ? 'Sigue en' : 'Pasa a'} Escalado al banco, con aviso a Marbel y Michael para que validen el desistimiento. El caso no se cierra hasta su respuesta.` };
  }
  if (plazoMayor) {
    const ya = esEscalado(a);
    return { actividad: ya ? null : escaladoDeEtapa(a), proxima: fecha, escalamiento: { motivo: 'AMPLIAR_PLAZO', fechaPlazo: fecha || undefined }, texto: `Supera los ${TIEMPOS.plazoCompromiso} días hábiles: ${ya ? 'sigue escalado' : 'pasa a Escalado al banco'} con motivo ampliar plazo y aviso al banco.${fecha ? ` Seguimiento: ${fmt(fecha)}.` : ''}` };
  }
  if (resultado === 'COMPROMISO_DOCUMENTOS') { const seg = fecha ? habilDesde(fecha) : undefined; return { actividad: haciaOk, proxima: seg, texto: `${destino}${fecha ? (seg === fecha ? `Seguimiento el ${fmt(fecha)}, la fecha que dijo.` : `El locatario entrega el ${fmt(fecha)}, que no es día hábil: el seguimiento queda para el ${fmt(seg)}.`) : 'Elige la fecha que dijo.'}` }; }
  if (resultado === 'PIDE_RELLAMADA') return { actividad: haciaOk, texto: `${destino}${fecha ? `La llamada queda agendada para el ${fmt(fecha)}.` : 'Elige la fecha que pidió.'}` };
  if (resultado === 'CONTACTO_EFECTIVO') return { actividad: haciaOk, texto: `${destino}Seguimiento normal a los ${ACT['contacto-ok'].seguimiento ?? 5} días hábiles.` };
  if (esSinContacto(resultado)) {
    const intento = intentosSinContactoEfectivo(c) + 1;
    if (intento < 3) return { actividad: null, texto: `Intento ${intento} de 3. Sigue en ${ACT[a].nombre} y queda agendado el reintento.` };
    const sig = TRAS_TRES_INTENTOS[a];
    if (!sig) return { actividad: null, texto: `Tercer intento sin contacto: sigue en ${ACT[a].nombre} y coordinación recibe la alerta.` };
    return { actividad: sig, texto: `Tercer intento sin contacto: pasa a ${ACT[sig].nombre}.` };
  }
  if (requiereAvisoDatosContacto(resultado)) {
    const telefono = resultado !== 'REBOTE_CORREO';
    const otro = telefono ? diagnosticoContacto(c.contactos).otroTelefono : undefined;
    if (otro) return { actividad: null, texto: `No se avisa al banco porque hay otro número: llamar a ${otro.nombre || 'otro contacto'}. Queda la alerta para actualizar el dato.` };
    const ya = esEscalado(a);
    return { actividad: ya ? null : escaladoDeEtapa(a), escalamiento: { motivo: telefono ? 'ACTUALIZAR_TELEFONO' : 'ACTUALIZAR_CORREO' }, texto: `${ya ? 'Sigue escalado' : 'Pasa a Escalado al banco'}, con aviso a Marbel y Michael para actualizar el ${telefono ? 'teléfono' : 'correo'}.` };
  }
  return { actividad: null, texto: '' };
};

/** La llamada que queda agendada sola con esta gestión: el reintento, o la que pidió el locatario. */
export const agendaDeLlamada = (c: Caso, resultado: ResultadoContacto, fecha: string | undefined, hoyIso: string) => {
  const intento = intentosSinContactoEfectivo(c) + 1;
  if (esSinContacto(resultado) && intento < 3) return { fecha: sumarHabiles(hoyIso, intento === 1 ? 1 : 2), franja: intento === 1 ? 'Tarde' : 'Mañana', tipo: 'REINTENTO' };
  if (resultado === 'PIDE_RELLAMADA' && fecha) return { fecha, franja: 'Cualquier hora' };
  return null;
};

export interface ClasificacionEvento {
  actividad: string;
  texto: string;
  docsFaltantes?: string[];
  datos?: Partial<Caso['escritura']>;
}

const POR_DOCUMENTO: Record<string, { desde: string[]; a: string }> = {
  'minuta-notaria': { desde: ['seguimiento-entrega-minuta', 'actualizacion-docs'], a: 'primer-vobo' },
  'escritura-firmada': { desde: ['firma-locatario'], a: 'segundo-vobo' },
  'boleta-registro': { desde: ['pago-rentas', 'programacion-funcionario'], a: 'registro-ep' },
  'nota-devolutiva': { desde: ['registro-ep'], a: 'novedades-registro' },
  'escritura-registrada': { desde: ['registro-ep', 'novedades-registro'], a: 'recuperacion-ep' },
};

/** Se acaba de cargar un documento: ¿eso mueve el caso? */
export const clasificarPorDocumento = (c: Caso, tipo: string, hoyIso?: string): ClasificacionEvento | null => {
  const nombre = (TIPO_DOC[tipo]?.nombre ?? tipo).split(' (')[0];
  const regla = POR_DOCUMENTO[tipo];
  if (regla?.desde.includes(c.actividadId)) return { actividad: regla.a, texto: `${nombre} cargado: pasa a ${ACT[regla.a].nombre}.` };
  if (tipo === 'soporte-mutacion' && c.actividadId === 'pendiente-radicacion' && c.escritura.numeroRadicadoMutacion?.trim()) return { actividad: 'mutacion-radicada', datos: { soporteMutacion: true }, texto: `Soporte del radicado cargado: pasa a ${ACT['mutacion-radicada'].nombre}.` };
  if (ESPERANDO_DOCUMENTOS.includes(c.actividadId) && documentosDelLocatario(c).some((t) => t.id === tipo) && !documentosPendientes(c).length) return { actividad: 'validacion-documentos', texto: `Documentos recibidos: pasan a validación.${hoyIso ? ` La abogada debe revisarlos a más tardar el ${fmt(sumarHabiles(hoyIso, ACT['validacion-documentos'].ansDias ?? 1))}.` : ''}` };
  return null;
};

/** La abogada terminó de revisar los documentos: aprobados avanza; si algo falta, vuelve al locatario con un solo correo. */
export const clasificarPorRevision = (c: Caso): ClasificacionEvento | null => {
  if (c.actividadId !== 'validacion-documentos') return null;
  if (documentosDelLocatario(c).some((t) => ultimoDoc(c, t.id)?.estado === 'POR REVISAR')) return null;
  const faltan = docsFaltantesSugeridos(c);
  if (faltan.length) return { actividad: 'docs-incompletos', docsFaltantes: faltan, texto: `Revisión terminada con novedades: pasa a ${ACT['docs-incompletos'].nombre}.` };
  const sig = c.transferenciaTercero ? 'listas-control' : 'elaboracion-minuta';
  return { actividad: sig, texto: `Documentos aprobados: pasa a ${ACT[sig].nombre}.` };
};

/** El locatario informó la fecha en que irá a firmar. */
export const clasificarPorCitaFirma = (c: Caso, fecha: string): ClasificacionEvento | null => (c.actividadId === 'coordinacion-firmas' ? { actividad: 'firma-locatario', datos: { fechaFirmaAcordada: fecha }, texto: `El locatario agendó por el portal la firma para el ${fmt(fecha)}: pasa a ${ACT['firma-locatario'].nombre}.` } : null);

/**
 * Marcación manual: las actividades que corresponden, con la que sigue como sugerencia. Si la plataforma acaba de mover
 * el caso, también ofrece volver a la actividad anterior para corregir.
 */
export const opcionesManuales = (c: Pick<Caso, 'actividadId' | 'gestiones'>) => {
  const p = actividadesPermitidas(c.actividadId);
  const permitidas = [...p.etapa, ...p.siguienteEtapa];
  const sugeridas = (SIGUIENTES[c.actividadId] ?? []).filter((id) => permitidas.includes(id));
  const ultimo = [...c.gestiones].reverse().find((g) => g.actividadNueva);
  const anterior = ultimo?.clasificadaSola && ultimo.actividadAnterior && !permitidas.includes(ultimo.actividadAnterior) ? ultimo.actividadAnterior : null;
  return { sugeridas, otras: permitidas.filter((id) => !sugeridas.includes(id)), anterior };
};

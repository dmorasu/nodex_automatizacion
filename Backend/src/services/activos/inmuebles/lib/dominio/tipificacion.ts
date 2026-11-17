/**
 * Tipificaciones de la gestión y observación automática (ajuste de Torre de Control, 2-nov-2026).
 * El analista elige lo que hizo y la plataforma redacta la observación: solo escribe si quiere agregar algo.
 * Aplica igual en la gestión individual, por contrato y masiva.
 */
import { TIEMPOS } from './parametros';
import { ACT, esEscalado } from './actividades';
import { esHabil, fmt } from './calendario';
import { esContactoEfectivo, esSinContacto, etiquetaResultadoContacto, RESULTADOS_CONTACTO } from './contactabilidad';
import { DOCS_DIFERIBLES, TIPO_DOC, tiposDelCaso, ultimoDoc } from './documentos';
import type { Caso, Gestion, ResultadoContacto } from './tipos';

/* ------------------------------- Documentos incompletos ------------------------------- */
/** Documentos que aporta el locatario: de estos se elige el que hace falta. */
export const documentosDelLocatario = (c: Caso) => tiposDelCaso(c).filter((t) => t.etapa === 'CONTACTO CON EL LOCATARIO' && t.carga.includes('LOCATARIO') && t.id !== 'otro');

/** Los que ya se sabe que faltan: quedan marcados de una vez para no tener que elegirlos. */
export const docsFaltantesSugeridos = (c: Caso) => documentosDelLocatario(c).filter((t) => {
  const d = ultimoDoc(c, t.id);
  if (DOCS_DIFERIBLES.includes(t.id) && !d) return false;
  return (t.obligatorio || (t.soloTercero && !!c.transferenciaTercero)) && (!d || d.estado === 'FALTA' || d.estado === 'RECHAZADO');
}).map((t) => t.id);

/** Listado común cuando se gestionan varios casos a la vez. */
export const documentosDeVarios = (casos: Caso[]) => [...new Map(casos.flatMap(documentosDelLocatario).map((t) => [t.id, t])).values()];
export const faltantesDeVarios = (casos: Caso[]) => [...new Set(casos.flatMap(docsFaltantesSugeridos))];

export const nombreDocumento = (id: string) => (TIPO_DOC[id]?.nombre ?? id).split(' (')[0];

/* ---------------------------------- Escalado al banco --------------------------------- */
export type MotivoEscalado = 'AMPLIAR_PLAZO' | 'ACTUALIZAR_CORREO' | 'ACTUALIZAR_TELEFONO' | 'ACTUALIZAR_AMBOS' | 'DESISTE_PROCESO' | 'NO_EN_MERCURIO' | 'OTRO';
export interface Escalamiento { motivo: MotivoEscalado; fechaPlazo?: string; documentosBanco?: string[]; otroMotivo?: string }

export const MOTIVOS_ESCALADO: { id: MotivoEscalado; etiqueta: string; grupo: string }[] = [
  { id: 'AMPLIAR_PLAZO', etiqueta: 'Locatario solicita ampliar plazo', grupo: 'Locatario' },
  { id: 'DESISTE_PROCESO', etiqueta: 'Locatario desiste del proceso', grupo: 'Locatario' },
  { id: 'ACTUALIZAR_CORREO', etiqueta: 'Actualización datos Locatario – Correo', grupo: 'Datos de contacto' },
  { id: 'ACTUALIZAR_TELEFONO', etiqueta: 'Actualización datos Locatario – Teléfono', grupo: 'Datos de contacto' },
  { id: 'ACTUALIZAR_AMBOS', etiqueta: 'Actualización datos Locatario – Correo y Teléfono', grupo: 'Datos de contacto' },
  { id: 'NO_EN_MERCURIO', etiqueta: 'No encontrado en Mercurio', grupo: 'Documentos del banco' },
  { id: 'OTRO', etiqueta: 'Otro motivo', grupo: 'Otros' },
];
/** Solo estos motivos generan aviso automático a Marbel y Michael (confirmado 3-nov-2026). El desistimiento va para que el banco lo valide. */
export const avisaAlBanco = (m: MotivoEscalado) => m === 'NO_EN_MERCURIO' || m === 'AMPLIAR_PLAZO' || m === 'DESISTE_PROCESO' || esMotivoDatos(m);
export const DOCS_BANCO = ['Contrato', 'Escritura', 'Anexo de iniciación', 'Cesión del contrato'];
/** Mercurio solo aplica en contacto: es la revisión inicial de los documentos que aporta el banco. */
export const motivosDeEtapa = (enContacto: boolean) => MOTIVOS_ESCALADO.filter((m) => enContacto || m.id !== 'NO_EN_MERCURIO');
/** Falta correo, teléfono o los dos: el motivo que corresponde. */
export const motivoPorDatos = (sinCorreo: boolean, sinTelefono: boolean): MotivoEscalado => (sinCorreo && sinTelefono ? 'ACTUALIZAR_AMBOS' : sinCorreo ? 'ACTUALIZAR_CORREO' : 'ACTUALIZAR_TELEFONO');
export const esMotivoDatos = (m: MotivoEscalado) => m === 'ACTUALIZAR_TELEFONO' || m === 'ACTUALIZAR_CORREO' || m === 'ACTUALIZAR_AMBOS';

/** Frase del motivo, para la trazabilidad y el aviso al banco. */
export const textoEscalamiento = (e: Escalamiento) => {
  const base = MOTIVOS_ESCALADO.find((m) => m.id === e.motivo)?.etiqueta ?? e.motivo;
  if (e.motivo === 'AMPLIAR_PLAZO' && e.fechaPlazo) return `${base}, hasta el ${fmt(e.fechaPlazo)}`;
  if (e.motivo === 'NO_EN_MERCURIO' && e.documentosBanco?.length) return `${base}: ${e.documentosBanco.join(', ')}`;
  if (e.motivo === 'OTRO' && e.otroMotivo?.trim()) return `${base}: ${e.otroMotivo.trim()}`;
  return base;
};

/** Error del motivo o null. La misma regla para individual y masiva. */
export const errorEscalamiento = (e: Escalamiento | null | undefined, hoyIso: string): string | null => {
  if (!e?.motivo) return 'Selecciona por qué se escala al banco.';
  if (e.motivo === 'AMPLIAR_PLAZO' && !e.fechaPlazo) return 'Elige en el calendario la fecha para la que pidió plazo el locatario.';
  if (e.motivo === 'AMPLIAR_PLAZO' && e.fechaPlazo! < hoyIso) return 'La fecha del plazo no puede quedar en el pasado.';
  if (e.motivo === 'AMPLIAR_PLAZO' && !esHabil(e.fechaPlazo!)) return 'Elige un día hábil para el seguimiento del plazo.';
  if (e.motivo === 'NO_EN_MERCURIO' && !e.documentosBanco?.length) return 'Marca qué documentos no se encontraron en Mercurio.';
  if (e.motivo === 'OTRO' && !e.otroMotivo?.trim()) return 'Escribe cuál es el motivo.';
  return null;
};

/** Sale de lo que ya se registró en la última llamada, para que el analista no lo repita (mantiene la lógica del plazo). */
export const escalamientoSugerido = (c: Caso): Escalamiento | null => {
  const u = [...c.gestiones].sort((a, b) => a.fecha.localeCompare(b.fecha)).filter((g) => g.contacto).at(-1)?.contacto;
  if (!u) return null;
  if (u.resultado === 'SOLICITA_PLAZO_MAYOR_5') return { motivo: 'AMPLIAR_PLAZO', fechaPlazo: u.fechaCompromiso };
  if (u.resultado === 'TELEFONO_INVALIDO' || u.resultado === 'TELEFONO_NO_CORRESPONDE') return { motivo: 'ACTUALIZAR_TELEFONO' };
  if (u.resultado === 'REBOTE_CORREO') return { motivo: 'ACTUALIZAR_CORREO' };
  if (u.resultado === 'DESISTE_PROCESO') return { motivo: 'DESISTE_PROCESO' };
  return null;
};

/* ---------------------------------- Locatario ilocalizado ------------------------------- */
/** Por qué se clasifica ilocalizado: la misma lista de resultados de contacto, sin los que sí lograron contacto. */
export const TIPIFICACION_ILOCALIZADO = RESULTADOS_CONTACTO.filter((r) => r.grupo !== 'Contacto logrado');
/** Si la última llamada ya lo dice, llega seleccionado. */
export const ilocalizadoSugerido = (c: Caso): ResultadoContacto | '' => {
  const u = [...c.gestiones].sort((a, b) => a.fecha.localeCompare(b.fecha)).filter((g) => g.contacto).at(-1)?.contacto?.resultado;
  return u && TIPIFICACION_ILOCALIZADO.some((r) => r.id === u) ? u : '';
};

/* -------------------------------- Observación automática ------------------------------- */
const AL_ENTRAR: Record<string, string> = {
  'contacto-inicial': 'Regresa a Contacto inicial.',
  'segundo-contacto': 'Sin entrega de documentos: pasa a Segundo contacto.',
  'contacto-no-efectivo': 'Sin contacto efectivo: pasa a Seguimiento de contacto no efectivo.',
  ilocalizado: 'Pasa a Locatario ilocalizado.',
  'contacto-ok': 'Contacto efectivo: queda pendiente la entrega de documentos.',
  'validacion-documentos': 'Documentos recibidos: pasan a validación.',
  'listas-control': 'Transferencia a tercero: se solicita validación en listas de control.',
  'autorizacion-propietario': 'Pasa a Entrega de autorización de cambio de propietario.',
  'programacion-funcionario': 'Notaría no pudo ingresar la escritura: se programa al corresponsal.',
  'elaboracion-minuta': 'Documentos en orden: pasa a elaboración de minuta.',
  'validacion-juridica': 'Minuta enviada a validación jurídica del banco.',
  'seguimiento-entrega-minuta': 'Minuta enviada a la notaría: queda en seguimiento de entrega.',
  'actualizacion-docs': 'La notaría pide actualizar documentos o paz y salvos.',
  'primer-vobo': 'La notaría entregó la minuta: pasa a primer visto bueno.',
  'coordinacion-firmas': 'Minuta con visto bueno: pasa a coordinación de firmas.',
  'firma-locatario': 'Queda en seguimiento de la firma del locatario.',
  'segundo-vobo': 'El locatario firmó: pasa a segundo visto bueno.',
  'firma-apoderado': 'Escritura con visto bueno: pasa a firma del apoderado y protocolo.',
  'legalizacion-notaria': 'Pasa a firma y legalización en notaría.',
  'pago-rentas': 'Escritura legalizada: queda en seguimiento de pago de rentas y registro.',
  'registro-ep': 'Escritura radicada en registro: queda en seguimiento.',
  'novedades-registro': 'Registro presentó novedad: se atiende la corrección.',
  'recuperacion-ep': 'Escritura registrada: pasa a recuperación.',
  'compra-ctl': 'Se gestiona la compra del CTL para buen registro.',
  'buen-registro': 'Pasa a elaboración de buen registro.',
  'doc-mutacion': 'Buen registro enviado: se elaboran los documentos de la mutación.',
  'pendiente-radicacion': 'Queda pendiente la radicación de la mutación catastral.',
  'mutacion-radicada': 'Mutación catastral radicada.',
  'mutacion-finalizada': 'Mutación catastral finalizada.',
};

export interface DatosObservacion {
  actividad?: string | null;
  docsFaltantes?: string[];
  escalamiento?: Escalamiento | null;
  ilocalizado?: ResultadoContacto | '' | null;
  llamada?: { resultado: ResultadoContacto; intento: number; fechaCompromiso?: string } | null;
  llamadaRealizada?: boolean;
  agenda?: { fecha: string; franja: string; tipo?: string } | null;
  cancelarAgenda?: boolean;
  estado?: string | null;
  motivo?: string;
  plantilla?: string | null;
  notaria?: string;
  protocolista?: string;
  fechaFirma?: string;
  radicado?: string;
  proximaBizagi?: string;
  /** Fecha en que queda el siguiente seguimiento: se dice siempre, para que se lea qué sigue. */
  seguimiento?: string | null;
  /** Texto que agrega la persona; va al final. */
  adicional?: string;
}

/** Lo que pasó en la llamada, dicho como lo escribiría la analista (Torre de Control, 3-nov). */
const fraseLlamada = (l: NonNullable<DatosObservacion['llamada']>) => {
  const f = l.fechaCompromiso ? fmt(l.fechaCompromiso) : '';
  switch (l.resultado) {
    case 'CONTACTO_EFECTIVO': return 'Se llamó al locatario: confirmó que recibió la solicitud de documentos.';
    case 'COMPROMISO_DOCUMENTOS': return `Se llamó al locatario: se compromete a entregar los documentos${f ? ` el ${f}` : ''}.`;
    case 'PIDE_RELLAMADA': return `Se llamó al locatario: pide que lo llamen de nuevo${f ? ` el ${f}` : ''}.`;
    case 'SOLICITA_PLAZO_MAYOR_5': return `Se llamó al locatario: solicita plazo${f ? ` hasta el ${f}` : ''}, más de ${TIEMPOS.plazoCompromiso} días hábiles.`;
    case 'DESISTE_PROCESO': return 'Se llamó al locatario: informa que desiste del proceso.';
    case 'NO_CONTESTA': return `Se llamó al locatario y no contestó (intento ${l.intento}).`;
    case 'LINEA_OCUPADA': return `Se llamó al locatario y la línea estaba ocupada (intento ${l.intento}).`;
    case 'LLAMADA_RECHAZADA': return `Se llamó al locatario y rechazó la llamada (intento ${l.intento}).`;
    case 'BUZON_VOZ': return `Se llamó al locatario y entró a buzón de voz (intento ${l.intento}).`;
    case 'FUERA_COBERTURA': return `Se llamó al locatario y estaba fuera de cobertura (intento ${l.intento}).`;
    case 'TELEFONO_INVALIDO': return 'Se llamó al locatario: el teléfono es inválido o está fuera de servicio.';
    case 'TELEFONO_NO_CORRESPONDE': return 'Se llamó al locatario: el número no le corresponde.';
    case 'REBOTE_CORREO': return 'El correo electrónico del locatario rebotó.';
    default: return `Llamada: ${etiquetaResultadoContacto(l.resultado)}.`;
  }
};

/** El correo que sale con la gestión, por lo que es para el locatario. */
const fraseCorreo = (plantilla: string) => {
  const id = plantilla.replace('Plantilla ', '');
  if (id === 'P2') return 'Se reenvía correo de reiteración de solicitud de documentos.';
  if (id === 'P4') return 'Se envía correo con los documentos que faltan.';
  return `Se envía ${plantilla}.`;
};

/** Redacta la observación de la gestión con lo que se eligió. Vacía si no hay nada que contar. */
export const observacionAutomatica = (d: DatosObservacion): string => {
  const p: string[] = [];
  if (d.llamada) p.push(fraseLlamada(d.llamada));
  else if (d.llamadaRealizada) p.push('Se realizó la llamada agendada.');
  if (d.actividad === 'docs-incompletos') p.push('Documentos incompletos.');
  else if (esEscalado(d.actividad)) p.push('Escalado al banco.');
  else if (d.actividad === 'ilocalizado') p.push(`Pasa a Locatario ilocalizado${d.ilocalizado ? `: ${etiquetaResultadoContacto(d.ilocalizado)}` : ''}.`);
  else if (d.actividad) p.push(AL_ENTRAR[d.actividad] ?? `Pasa a ${ACT[d.actividad]?.nombre ?? d.actividad}.`);
  if (d.docsFaltantes?.length) p.push(`Faltan: ${d.docsFaltantes.map(nombreDocumento).join(', ')}.`);
  if (d.escalamiento) p.push(`${esEscalado(d.actividad) ? 'Motivo' : 'Se escala al banco'}: ${textoEscalamiento(d.escalamiento)}.`);
  if (d.notaria) p.push(`Notaría: ${d.notaria}${d.protocolista ? `, protocolista ${d.protocolista}` : ''}.`);
  if (d.fechaFirma) p.push(`Firma acordada para el ${fmt(d.fechaFirma)}.`);
  if (d.radicado) p.push(`Radicado ${d.radicado}.`);
  if (d.cancelarAgenda) p.push('Se cancela la llamada agendada.');
  if (d.estado === 'SUSPENDIDO') p.push(`Caso suspendido${d.motivo ? `: ${d.motivo}` : ''}.`);
  else if (d.estado === 'DESISTIDO') p.push(`Caso desistido${d.motivo ? `: ${d.motivo}` : ''}.`);
  else if (d.estado === 'EN TRÁMITE') p.push('Caso reactivado.');
  if (d.plantilla) p.push(fraseCorreo(d.plantilla));
  if (d.agenda) p.push(`${d.agenda.tipo === 'REINTENTO' ? 'Se reagenda el seguimiento: nuevo intento de llamada' : 'Se agenda llamada'} el ${fmt(d.agenda.fecha)}, ${d.agenda.franja.split(' (')[0].toLowerCase()}.`);
  else if (d.seguimiento) p.push(d.llamada && esContactoEfectivo(d.llamada.resultado) ? `Se hará seguimiento el ${fmt(d.seguimiento)}.` : `Se reagenda el seguimiento para el ${fmt(d.seguimiento)}.`);
  if (d.proximaBizagi) p.push(`Próxima gestión en Bizagi: ${fmt(d.proximaBizagi)}.`);
  if (d.adicional?.trim()) p.push(d.adicional.trim());
  return p.join(' ');
};

/** Suma un documento al comentario del día de esa persona: varios documentos, un solo comentario. */
export const unirDocumento = (c: Caso, g: Omit<Gestion, 'comentario' | 'docsLinea'>, prefijo: string, item: string) => {
  const u = [...c.gestiones].reverse().find((x) => x.docsLinea?.prefijo === prefijo && x.usuarioId === g.usuarioId && x.fecha.slice(0, 10) === g.fecha.slice(0, 10));
  const items = [...(u?.docsLinea?.items ?? []), item];
  const comentario = `${prefijo}: ${items.join('; ')}.`;
  if (u) Object.assign(u, { comentario, fecha: g.fecha, docsLinea: { prefijo, items } });
  else c.gestiones.push({ ...g, comentario, docsLinea: { prefijo, items } });
};

/* ------------------------------- Comentarios en tablas e informes ------------------------------- */
const visibles = (c: Pick<Caso, 'gestiones'>, internos: boolean) => [...c.gestiones].filter((g) => internos || !g.interno).sort((a, b) => b.fecha.localeCompare(a.fecha));

/** Último comentario del caso, el que se muestra en el último campo de las tablas. */
export const ultimoComentario = (c: Pick<Caso, 'gestiones'>, internos = true) => visibles(c, internos)[0] ?? null;

/** Límite de caracteres de una celda de Excel: si se supera, se conservan los más recientes. */
const MAX_CELDA_EXCEL = 32767;
const AVISO_CORTE = '\n(Trazabilidad más antigua disponible en la plataforma.)';

/** Día-mes-año y hora de 12 horas, como se presenta en los informes al banco (Torre de Control, 3-nov). */
export const fechaHora12 = (f: string) => {
  const dia = f.slice(0, 10).split('-').reverse().join('-');
  const m = /T(\d{2}):(\d{2})/.exec(f);
  if (!m) return dia;
  const h = Number(m[1]);
  return `${dia} ${h % 12 || 12}:${m[2]} ${h < 12 ? 'a. m.' : 'p. m.'}`;
};

/** Toda la trazabilidad en una casilla para los informes, de la más reciente a la más antigua. */
export const trazabilidadCompleta = (c: Pick<Caso, 'gestiones'>, internos: boolean, nombre: (id: string) => string) => {
  const lineas = visibles(c, internos).map((g) => `${fechaHora12(g.fecha)} · ${nombre(g.usuarioId)}: ${g.comentario.replace(/\s*\n\s*/g, ' ')}`);
  const todo = lineas.join('\n');
  if (todo.length <= MAX_CELDA_EXCEL) return todo;
  const out: string[] = []; let n = AVISO_CORTE.length;
  for (const l of lineas) { if (n + l.length + 1 > MAX_CELDA_EXCEL) break; out.push(l); n += l.length + 1; }
  return out.join('\n') + AVISO_CORTE;
};

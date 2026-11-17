import { ACT, esEscalado } from './actividades';
import { ultimoDoc } from './documentos';
import { avisaAlBanco, errorEscalamiento, esMotivoDatos, nombreDocumento, textoEscalamiento, type Escalamiento } from './tipificacion';
import { analistaDeContrato, asignarContrato, equipoReparto, esElegible, tablaVacia, type TablaAsignaciones } from './asignacion';
import { aDia, ahora, esDiaDeFirma, esHabil, habilDesde, hoy, sumarHabiles } from './calendario';
import type { Caso, Estado, Gestion, Hito, ResultadoContacto, Usuario } from './tipos';
import { diagnosticoContacto, esContactoEfectivo, etiquetaResultadoContacto, requiereAvisoDatosContacto } from './contactabilidad';

/**
 * Analista asignado según la actividad (fórmula de la columna ANALISTA, ajustada con Torre de Control):
 * 1) actividades de la regla de reparto por contrato (contacto + actualización docs): la analista guardada
 *    para el contrato en la tabla de asignaciones (histórica, automática o manual). Ver asignacion.ts;
 * 2) responsable manual, si pertenece al grupo de la actividad (reasignación del coordinador);
 * 3) quien ya lleva el contrato en ese grupo (mismo abogado de principio a fin, todos sus PRG);
 * 4) la primera vez: quien tenga menos casos activos en ese grupo (reparto por ocupación).
 */
/** Quien lleva el contrato en un grupo: el responsable más reciente de ese grupo en cualquiera de sus PRG. */
export const responsableDelContrato = (casos: Caso[], contratos: string[], grupo: string): string | null => {
  const k = new Set(contratos.filter(Boolean));
  let mejor: { id: string; f: string } | null = null;
  for (const c of casos) {
    if (!c.contratos.some((x) => k.has(x))) continue;
    for (const t of c.historial) if (t.analistaId && ACT[t.actividadId]?.grupo === grupo && (!mejor || t.entrada >= mejor.f)) mejor = { id: t.analistaId, f: t.entrada };
  }
  return mejor?.id ?? null;
};

export const analistaPara = (
  caso: Pick<Caso, 'contratos' | 'responsableManualId'> & { estado?: Estado },
  actividadId: string,
  usuarios: Usuario[],
  carga?: Record<string, number>,
  tabla?: TablaAsignaciones,
  casos?: Caso[],
): string | null => {
  const act = ACT[actividadId];
  if (!act?.grupo) return null;
  const pool = usuarios.filter((u) => u.activo && u.grupo === act.grupo).sort((a, b) => a.id.localeCompare(b.id));
  if (esElegible(caso.estado ?? 'EN TRÁMITE', actividadId)) {
    const r = analistaDeContrato(tabla ?? tablaVacia(), caso.contratos);
    if (r) return r.analistaId;
    // Sin tabla (vista previa): lo que asignaría la regla a un contrato nuevo.
    const sim = asignarContrato(tabla ?? tablaVacia(), caso.contratos, usuarios, hoy()).registro;
    return sim?.analistaId ?? equipoReparto(usuarios)[0]?.id ?? null;
  }
  if (!pool.length) return null;
  if (caso.responsableManualId && pool.some((u) => u.id === caso.responsableManualId)) return caso.responsableManualId;
  const fijo = casos ? responsableDelContrato(casos, caso.contratos, act.grupo) : null;
  if (fijo && pool.some((u) => u.id === fijo)) return fijo;
  if (!carga) return pool[0].id;
  return pool.reduce((a, b) => ((carga[b.id] ?? 0) < (carga[a.id] ?? 0) ? b : a)).id;
};

/** Persistencia de la asignación: si el caso entra a una actividad de la regla y su contrato no tiene analista, se la asigna (una sola vez). */
export const asegurarAsignacion = (tabla: TablaAsignaciones, caso: Pick<Caso, 'contratos'> & { estado?: Estado }, actividadId: string, usuarios: Usuario[], fecha: string, usuarioId = 'sistema'): TablaAsignaciones =>
  esElegible(caso.estado ?? 'EN TRÁMITE', actividadId) ? asignarContrato(tabla, caso.contratos, usuarios, fecha, usuarioId).tabla : tabla;

/** Fecha (día) del último hecho registrado en el caso: ninguna gestión nueva puede quedar antes (secuencia). */
export const ultimaFechaCaso = (c: Caso): string => {
  let f = c.historial[c.historial.length - 1]?.entrada ?? c.fechaAsignacion;
  for (const g of c.gestiones) {
    if (g.origen === 'PORTAL') continue;
    const d = g.fechaReal ?? g.fecha.slice(0, 10);
    if (d > f) f = d;
  }
  return f;
};

/** Última fecha Bizagi registrada (para exigir secuencia también en el sistema del banco). */
export const ultimaFechaBizagi = (c: Caso): string => {
  let f = c.fechaAsignacion;
  for (const t of c.historial) if (t.fechaBizagi && t.fechaBizagi > f) f = t.fechaBizagi;
  return f;
};

/** Casos activos por usuario en las actividades de su grupo (ocupación para el reparto). */
export const cargaPorUsuario = (casos: Caso[]): Record<string, number> => {
  const m: Record<string, number> = {};
  for (const c of casos) if ((c.estado === 'EN TRÁMITE' || c.estado === 'SUSPENDIDO') && c.analistaId) m[c.analistaId] = (m[c.analistaId] ?? 0) + 1;
  return m;
};

export interface EntradaGestion {
  comentario: string;
  nuevaActividadId?: string | null;
  nuevoEstado?: Estado | null;
  motivo?: string;
  gestionARealizar?: string;
  /** Fecha real del hecho si no fue hoy. Nunca futura ni anterior al último hecho registrado en el caso. */
  fechaReal?: string | null;
  /** Fecha del movimiento en Bizagi (sistema del banco). Misma regla de secuencia. */
  fechaBizagi?: string | null;
  proximaGestion?: string | null;
  interno?: boolean;
  lote?: string;
  origen?: Gestion['origen'];
  /** Notificación al locatario enviada con la gestión (plantilla automática). */
  notificacion?: Gestion['notificacion'];
  /** Datos que se registran con la gestión (p. ej. el número de radicado de la mutación). */
  datos?: Partial<Caso['escritura']>;
  /** El locatario pidió que lo llamen en una fecha: queda agendada y pasa a ser la próxima gestión. */
  agendarLlamada?: { fecha: string; franja: string; nota?: string; tipo?: 'PRIMER_CONTACTO' | 'REINTENTO' | 'CLIENTE_SOLICITO' | 'DOCUMENTOS' | 'NOTARIA' | 'FIRMA' | 'VERIFICAR_FIRMA' } | null;
  /** Listas de control: lo que registra la analista (la abogada la deja por cargar al pasar a la actividad). */
  listas?: 'CARGADO' | 'RECHAZADO' | 'RECHAZO_DEFINITIVO' | 'APROBADO';
  /** Cancela la llamada agendada (el locatario ya no la necesita). */
  cancelarLlamada?: boolean;
  /** La analista o abogada marca que hizo la llamada agendada (solo así queda cumplida). */
  llamadaRealizada?: boolean;
  /** Resultado estructurado de la llamada, requerido para cerrarla desde Contacto. */
  contacto?: { resultado: ResultadoContacto; intento: number; franja: string; fechaCompromiso?: string };
  /** Se escaló al banco (finainmu@) pidiendo datos actualizados del cliente: registra la notificación al banco (columna AX). */
  escaladoBanco?: boolean;
  /** Próxima gestión que indica Bizagi al registrar el comentario allá (columna AQ). */
  proximaBizagi?: string | null;
  /** Documentos del locatario que faltan: obligatorio al clasificar Documentos incompletos. */
  docsFaltantes?: string[];
  /** Por qué se escala al banco: obligatorio al clasificar Escalado al banco. */
  escalamiento?: Escalamiento | null;
  /** Por qué queda ilocalizado: obligatorio al clasificar Locatario ilocalizado. */
  tipificacionIlocalizado?: ResultadoContacto | '' | null;
  /** El cambio de actividad lo decidió la plataforma según lo registrado. */
  clasificacionAuto?: boolean;
}

/** Plazo máximo para agendar una llamada (días calendario): los documentos del banco vencen a los 30 días (confirmado 28-oct). */
export const MAX_DIAS_AGENDA = 30;

export class ErrorGestion extends Error {}

let secuencia = 0;
export const nuevoId = (p: string) => `${p}-${Date.now().toString(36)}-${(secuencia++).toString(36)}`;

const ponerHitos = (hitos: Caso['hitos'], lista: Hito[], fecha: string) => {
  for (const h of lista) if (!hitos[h]) hitos[h] = fecha;
};

/** Valida una gestión antes de aplicarla. Devuelve el texto del error o null. */
export const validarGestion = (caso: Caso, e: EntradaGestion, hoyIso = hoy()): string | null => {
  if (!e.comentario?.trim()) return 'Escribe el comentario de la gestión.';
  if (caso.estado === 'DESISTIDO' && e.nuevoEstado !== 'EN TRÁMITE') return 'El caso está desistido; reactívalo primero.';
  // Secuencia: ninguna fecha puede quedar antes de la anterior (decisión 28-oct).
  if (e.fechaReal && e.origen !== 'PORTAL') {
    if (aDia(e.fechaReal) > aDia(hoyIso)) return 'La fecha de la gestión no puede ser futura.';
    if (aDia(e.fechaReal) < aDia(caso.fechaAsignacion)) return `La fecha no puede ser anterior a la asignación (${fmtIso(caso.fechaAsignacion)}).`;
    const ult = ultimaFechaCaso(caso);
    if (aDia(e.fechaReal) < aDia(ult)) return `La fecha no puede ser anterior a la última gestión registrada (${fmtIso(ult)}).`;
  }
  if (e.fechaBizagi) {
    if (aDia(e.fechaBizagi) > aDia(hoyIso)) return 'La fecha de Bizagi no puede ser futura.';
    if (aDia(e.fechaBizagi) < aDia(caso.fechaAsignacion)) return `La fecha de Bizagi no puede ser anterior a la asignación (${fmtIso(caso.fechaAsignacion)}).`;
    const ub = ultimaFechaBizagi(caso);
    if (aDia(e.fechaBizagi) < aDia(ub)) return `La fecha de Bizagi no puede ser anterior a la del movimiento anterior (${fmtIso(ub)}).`;
  }
  if (e.proximaGestion && aDia(e.proximaGestion) < aDia(hoyIso)) return 'La próxima gestión no puede ser anterior a hoy.';
  if (e.proximaBizagi && aDia(e.proximaBizagi) < aDia(hoyIso)) return 'La próxima gestión de Bizagi no puede ser anterior a hoy.';
  if (e.contacto?.fechaCompromiso && aDia(e.contacto.fechaCompromiso) < aDia(hoyIso)) return 'La fecha prometida no puede quedar en el pasado.';
  if (e.agendarLlamada) {
    const f = e.agendarLlamada.fecha;
    if (!f) return 'Elige el día de la llamada.';
    if (aDia(f) < aDia(hoyIso)) return 'La llamada no se puede agendar en una fecha pasada.';
    if (aDia(f) - aDia(hoyIso) > MAX_DIAS_AGENDA) return `La llamada se puede agendar máximo a ${MAX_DIAS_AGENDA} días (vigencia de los documentos).`;
    if (!esHabil(f)) return 'Elige un día hábil (lunes a viernes, sin festivos).';
  }
  if (e.nuevaActividadId === 'docs-incompletos' && caso.actividadId !== 'docs-incompletos' && !e.docsFaltantes?.length) return 'Selecciona cuál documento hace falta.';
  if (esEscalado(e.nuevaActividadId) && !esEscalado(caso.actividadId) && errorEscalamiento(e.escalamiento, hoyIso)) return errorEscalamiento(e.escalamiento, hoyIso);
  if (e.nuevaActividadId === 'ilocalizado' && caso.actividadId !== 'ilocalizado' && !e.tipificacionIlocalizado) return 'Selecciona por qué queda ilocalizado.';
  if (e.escalamiento && errorEscalamiento(e.escalamiento, hoyIso)) return errorEscalamiento(e.escalamiento, hoyIso);
  if ((e.nuevoEstado === 'DESISTIDO' || e.nuevoEstado === 'SUSPENDIDO') && !e.motivo?.trim()) return 'Indica el motivo del cambio de estado.';
  if (caso.actividadId === 'elaboracion-minuta' && e.nuevaActividadId && e.nuevaActividadId !== caso.actividadId && !esEscalado(e.nuevaActividadId)) {
    const escritura = { ...caso.escritura, ...e.datos };
    if (!escritura.notariaId) return 'Selecciona la notaría antes de terminar la elaboración de la minuta.';
    if (!escritura.protocolista?.trim()) return 'Registra el protocolista antes de terminar la elaboración de la minuta.';
  }
  const esc = { ...caso.escritura, ...e.datos };
  if (e.nuevaActividadId === 'firma-locatario' && caso.actividadId === 'coordinacion-firmas' && !esc.fechaFirmaAcordada) return 'Registra la fecha que confirmó el locatario para la firma.';
  if (e.datos?.fechaFirmaLocatario && aDia(e.datos.fechaFirmaLocatario) > aDia(hoyIso)) return 'La fecha en que firmó el locatario no puede ser futura.';
  if (e.nuevaActividadId === 'legalizacion-notaria' && caso.actividadId === 'firma-apoderado') {
    if (!esc.firmanteTipo) return 'Indica quién firma: Apoderado Banco, Corresponsal o Abogado GPA.';
    if (!esc.fechaFirmaApoderado) return 'Registra la fecha en que firmó.';
    if (aDia(esc.fechaFirmaApoderado) > aDia(hoyIso)) return 'La fecha de firma no puede ser futura.';
  }
  if (e.nuevaActividadId === 'programacion-funcionario' && !esc.corresponsal?.trim()) return 'Indica el corresponsal que ingresará la escritura a registro.';
  if (e.nuevaActividadId === 'registro-ep' && ['pago-rentas', 'programacion-funcionario'].includes(caso.actividadId) && !esc.turno?.trim()) return 'Registra el número de turno de registro: con él se hace el seguimiento y se le informa al locatario.';
  if (caso.actividadId === 'listas-control' && caso.escritura.listasEstado === 'POR_CARGAR' && e.nuevaActividadId && !esEscalado(e.nuevaActividadId)) return 'Primero marca «Cargado a Bizagi».';
  if (e.datos?.fechaFirmaAcordada && e.datos.fechaFirmaAcordada !== caso.escritura.fechaFirmaAcordada) {
    if (aDia(e.datos.fechaFirmaAcordada) < aDia(hoyIso)) return 'La fecha acordada de firma no puede estar en el pasado.';
    if (!esDiaDeFirma(e.datos.fechaFirmaAcordada)) return 'La firma no puede quedar en domingo ni festivo.';
  }
  if (e.nuevaActividadId === 'mutacion-radicada' && caso.actividadId !== 'mutacion-radicada' && !(e.datos?.numeroRadicadoMutacion ?? caso.escritura.numeroRadicadoMutacion)?.trim()) return 'Registra el número del radicado de la mutación catastral.';
  if (e.nuevaActividadId === 'mutacion-radicada' && caso.actividadId !== 'mutacion-radicada' && !(e.datos?.soporteMutacion ?? caso.escritura.soporteMutacion)) return 'Adjunta el soporte del radicado de la mutación catastral (obligatorio).';
  return null;
};

/**
 * Motivos para pedir una llamada desde el portal. Las dudas jurídicas (minuta, escritura, cláusulas) las atiende
 * la abogada; lo operativo, la analista del caso.
 */
export const MOTIVOS_LLAMADA: Record<'JURIDICA' | 'ANALISTA', string[]> = {
  JURIDICA: ['Tengo dudas sobre la minuta', 'Tengo dudas sobre la escritura', 'Tengo dudas sobre las cláusulas de la escritura'],
  ANALISTA: ['Formulario 490', 'Actualización de datos', 'Documentos del trámite', 'Actualizar documentos en la notaría', 'Paz y salvos', 'Coordinar la firma de la escritura'],
};
export const tipoMotivo = (motivo: string): 'JURIDICA' | 'ANALISTA' => (MOTIVOS_LLAMADA.JURIDICA.includes(motivo) ? 'JURIDICA' : 'ANALISTA');
/** Quien atiende las solicitudes jurídicas del portal: abogados y el equipo jurídico. */
export const esJuridico = (u?: Pick<Usuario, 'rol' | 'grupo'> | null) => !!u && (u.rol === 'ABOGADO' || u.grupo === 'JURIDICO');

/** Aplica una gestión (individual o de un lote masivo). Devuelve un caso nuevo; no modifica el original. */
export const registrarGestion = (casoIn: Caso, e: EntradaGestion, usuarioId: string, usuarios: Usuario[], opts: { fechaHora?: string; hoyIso?: string; tarifa?: number; carga?: Record<string, number>; tabla?: TablaAsignaciones; casos?: Caso[] } = {}): Caso => {
  const hoyIso = opts.hoyIso ?? hoy();
  const err = validarGestion(casoIn, e, hoyIso);
  if (err) throw new ErrorGestion(err);
  // Solo el banco confirma el desistimiento: lo registra la coordinación con esa confirmación; el analista escala.
  const quienCambia = usuarios.find((u) => u.id === usuarioId);
  if (e.nuevoEstado === 'DESISTIDO' && casoIn.estado !== 'DESISTIDO' && quienCambia && quienCambia.rol !== 'COORDINADOR' && quienCambia.rol !== 'BANCO') throw new ErrorGestion('Solo el banco puede confirmar un desistimiento. Escala el caso con la tipificación «Locatario desiste del proceso».');
  const caso: Caso = structuredClone(casoIn);
  const fecha = e.fechaReal || hoyIso;
  const anterior = caso.actividadId;
  // Una gestión de GPA atiende la solicitud del locatario; la jurídica solo la cierra el equipo jurídico (o la coordinación).
  const quien = usuarios.find((u) => u.id === usuarioId);
  if (e.origen !== 'PORTAL' && e.origen !== 'SISTEMA' && (caso.solicitudPortal?.tipo !== 'JURIDICA' || esJuridico(quien) || quien?.rol === 'COORDINADOR')) caso.solicitudPortal = null;
  // Llamada agendada: la cumple la primera gestión de GPA hecha ese día o después; también se cierra al cambiar de actividad.
  // Llamada agendada: se cumple SOLO cuando la persona marca que llamó; se cancela a pedido o al cambiar de actividad.
  // Si pasa el día sin marcarla, queda como «no realizada» (alerta crítica y visible para la coordinación).
  const cerrarAgenda = (estado: 'REALIZADA' | 'CANCELADA' | 'REPROGRAMADA') => {
    const ag = caso.llamadaAgendada; if (!ag) return;
    caso.agenda = [...(caso.agenda ?? [])];
    const i = caso.agenda.findIndex((x) => x.estado === 'PENDIENTE' && x.fecha === ag.fecha && x.registrada === ag.registrada);
    const cierre = { estado, cerradaPor: usuarioId, cerradaEl: fecha };
    if (i >= 0) caso.agenda[i] = { ...caso.agenda[i], ...cierre }; else caso.agenda.push({ ...ag, ...cierre });
    caso.llamadaAgendada = null;
  };
  if (caso.llamadaAgendada && e.origen !== 'PORTAL') {
    if (e.llamadaRealizada) cerrarAgenda('REALIZADA');
    else if (e.cancelarLlamada || (e.nuevaActividadId && e.nuevaActividadId !== caso.actividadId)) cerrarAgenda('CANCELADA');
  }
  if (e.agendarLlamada) {
    if (caso.llamadaAgendada) cerrarAgenda('REPROGRAMADA');
    caso.llamadaAgendada = { fecha: e.agendarLlamada.fecha, franja: e.agendarLlamada.franja, nota: (e.agendarLlamada.nota ?? e.comentario).trim(), porId: usuarioId, registrada: fecha, origen: e.origen === 'PORTAL' ? 'PORTAL' : 'GPA', tipo: e.agendarLlamada.tipo };
    caso.agenda = [...(caso.agenda ?? []), { ...caso.llamadaAgendada, estado: 'PENDIENTE' }];
  }
  const firmaAntes = caso.escritura.fechaFirmaAcordada;
  if (e.datos) caso.escritura = { ...caso.escritura, ...e.datos };
  /** Agenda interna (no a pedido): Tras cambiar de actividad, la llamada que corresponde. Antes de las 3:00 p. m. queda para hoy. */
  const agendarInterna = (f: string, franja: string, nota: string, tipo: 'NOTARIA' | 'FIRMA' | 'VERIFICAR_FIRMA') => {
    if (caso.llamadaAgendada) cerrarAgenda('REPROGRAMADA');
    caso.llamadaAgendada = { fecha: f, franja, nota, porId: caso.analistaId ?? usuarioId, registrada: fecha, origen: e.origen === 'PORTAL' ? 'PORTAL' : 'GPA', tipo };
    caso.agenda = [...(caso.agenda ?? []), { ...caso.llamadaAgendada, estado: 'PENDIENTE' }];
    caso.proximaGestionManual = f;
  };
  const hoyAntesDeLasTres = () => (esHabil(hoyIso) && Number((opts.fechaHora ?? ahora()).slice(11, 13)) < 15 ? hoyIso : sumarHabiles(hoyIso, 1));
  // El correo inicial (plantilla 1) es el primer contacto según el Anexo Operativo: registra la notificación inicial.
  if (e.notificacion?.plantilla === 'P1' && !caso.hitos.notificacionInicial) caso.hitos.notificacionInicial = fecha;
  if ((e.escaladoBanco || e.escalamiento) && !caso.hitos.notifBancoContactabilidad) caso.hitos.notifBancoContactabilidad = fecha;
  if (e.escalamiento && esMotivoDatos(e.escalamiento.motivo)) {
    caso.validacionDatosContacto = 'SIN_VALIDACION_DATOS_CONTACTO';
    if (!caso.hitos.avisoDatosContactoBanco) caso.hitos.avisoDatosContactoBanco = fecha;
  }
  if (e.escalamiento) caso.notificarBancoPendiente = undefined;
  // Ampliación de plazo: la fecha que pidió el locatario es la del seguimiento.
  if (e.escalamiento?.motivo === 'AMPLIAR_PLAZO' && e.escalamiento.fechaPlazo) caso.plazoAmpliado = e.escalamiento.fechaPlazo;
  // Los documentos tipificados como faltantes quedan así en el repositorio, en el correo y en el portal.
  if (e.docsFaltantes?.length) {
    caso.docsIncompletos = e.docsFaltantes;
    for (const id of e.docsFaltantes) {
      const d = [...caso.documentos].reverse().find((x) => x.tipo === id);
      if (d && d.estado !== 'FALTA' && d.estado !== 'RECHAZADO') Object.assign(d, { estado: 'FALTA', observacion: d.observacion ?? 'Marcado como faltante al clasificar Documentos incompletos.', revisadoPor: usuarioId, fechaRevision: fecha });
    }
  } else if (e.nuevaActividadId && e.nuevaActividadId !== 'docs-incompletos') caso.docsIncompletos = undefined;
  // Fecha de Bizagi: se reemplaza con la nueva; si ya se cumplió y no se dio otra, queda cumplida.
  if (e.proximaBizagi) caso.proximaGestionBizagi = e.proximaBizagi;
  else if (e.origen !== 'PORTAL' && e.origen !== 'SISTEMA' && caso.proximaGestionBizagi && aDia(caso.proximaGestionBizagi) <= aDia(fecha)) caso.proximaGestionBizagi = null;
  let nueva: string | null = null;

  if (e.nuevaActividadId && e.nuevaActividadId !== caso.actividadId) {
    nueva = e.nuevaActividadId;
    const tramo = caso.historial[caso.historial.length - 1];
    if (tramo && !tramo.salida) tramo.salida = fecha;
    // Escalar no termina la actividad: sus hitos se marcan cuando de verdad se complete.
    if (!esEscalado(nueva)) ponerHitos(caso.hitos, ACT[anterior].hitosAlSalir, fecha);
    const act = ACT[nueva];
    caso.actividadId = nueva;
    caso.analistaId = analistaPara(caso, nueva, usuarios, opts.carga, opts.tabla, opts.casos);
    caso.historial.push({ actividadId: nueva, responsable: act.responsable, analistaId: caso.analistaId, entrada: fecha, salida: null, fechaBizagi: e.fechaBizagi ?? null });
    ponerHitos(caso.hitos, act.hitosAlEntrar, fecha);
    caso.proximaGestionManual = null;
    if (nueva === 'listas-control') {
      // Primero le toca a GPA: la analista lo carga a Bizagi el mismo día. Luego queda en el banco, en esta misma actividad.
      caso.historial[caso.historial.length - 1].responsable = 'GPA';
      caso.escritura.listasEstado = 'POR_CARGAR';
      caso.gestionARealizar = 'Cargar Solicitud de listas a Bizagi';
      caso.proximaGestionManual = fecha;
    }
    if (anterior === 'listas-control') caso.escritura.listasEstado = undefined;
    if (e.datos?.fechaFirmaLocatario) caso.hitos.finFirmaLocatario = e.datos.fechaFirmaLocatario;
    if (nueva === 'legalizacion-notaria' && caso.escritura.fechaFirmaApoderado) caso.hitos.finFirmaBanco = caso.escritura.fechaFirmaApoderado;
    if (nueva === 'seguimiento-entrega-minuta' && !['actualizacion-docs', 'primer-vobo'].includes(anterior)) {
      caso.escritura.recepcionMinutaConfirmada = undefined;
      agendarInterna(hoyAntesDeLasTres(), 'Durante la jornada', 'Confirmar con la notaría que recibió la minuta, quién es el protocolista y que no quedó en no deseados', 'NOTARIA');
    }
    if (nueva === 'coordinacion-firmas') agendarInterna(hoyAntesDeLasTres(), 'Durante la jornada', 'Llamada inicial al locatario para coordinar la fecha de firma', 'FIRMA');
    if (e.escalamiento?.motivo !== 'AMPLIAR_PLAZO') caso.plazoAmpliado = null;
    // Facturación: se causa al llegar a Seguimiento registro EP (una sola vez).
    if (nueva === 'registro-ep') caso.honorarios = caso.honorarios ?? opts.tarifa;
    if (nueva === 'mutacion-radicada') {
      caso.estado = 'FINALIZADO';
      caso.escritura.soporteMutacion = caso.escritura.soporteMutacion ?? false;
    }
    if (nueva === 'mutacion-finalizada') {
      caso.estado = 'FINALIZADO';
      caso.fechaCierre = fecha;
      const t = caso.historial[caso.historial.length - 1];
      t.salida = fecha;
    }
  }

  if (e.nuevoEstado && e.nuevoEstado !== caso.estado) {
    caso.estado = e.nuevoEstado;
    caso.motivoEstado = e.motivo;
    if (e.nuevoEstado === 'DESISTIDO') {
      caso.fechaCierre = fecha;
      const t = caso.historial[caso.historial.length - 1];
      if (t && !t.salida) t.salida = fecha;
    }
    if (e.nuevoEstado === 'EN TRÁMITE') {
      caso.fechaCierre = undefined;
      const t = caso.historial[caso.historial.length - 1];
      if (t && t.salida && casoIn.estado === 'DESISTIDO') caso.historial.push({ ...t, entrada: fecha, salida: null });
    }
  }

  // Fecha de firma confirmada (por Erika o por el portal): se verifica el día hábil siguiente, sin recordatorio previo.
  const firmaNueva = e.datos?.fechaFirmaAcordada;
  if (firmaNueva && firmaNueva !== firmaAntes) {
    if (e.origen !== 'PORTAL' && caso.citaFirma?.fecha !== firmaNueva) {
      const previa = caso.citaFirma;
      caso.citaFirma = { fecha: firmaNueva, registrada: fecha, historial: previa ? [...previa.historial, { fecha: previa.fecha, registrada: previa.registrada }] : [] };
    }
    agendarInterna(habilDesde(sumarHabiles(firmaNueva, 1)), 'Durante la jornada', `Verificar si el locatario firmó el ${fmtIso(firmaNueva)}`, 'VERIFICAR_FIRMA');
  }
  if (e.listas === 'CARGADO') {
    // Misma actividad, ahora responsable el banco. La analista sigue con el seguimiento.
    const t = caso.historial[caso.historial.length - 1];
    if (t && !t.salida) t.salida = fecha;
    caso.historial.push({ actividadId: 'listas-control', responsable: 'BANCO', analistaId: caso.analistaId, entrada: fecha, salida: null, fechaBizagi: e.fechaBizagi ?? null });
    caso.escritura.listasEstado = 'EN_BANCO';
    if (!caso.hitos.notifBancoTransferencia) caso.hitos.notifBancoTransferencia = fecha;
    caso.gestionARealizar = 'Seguimiento a la respuesta del banco';
    caso.proximaGestionManual = sumarHabiles(fecha, 1);
  }
  if (e.listas === 'RECHAZADO') { caso.escritura.listasEstado = 'RECHAZADO'; caso.gestionARealizar = 'El adquiriente gestiona con el banco: seguimiento a la nueva respuesta'; caso.proximaGestionManual = sumarHabiles(fecha, ACT['listas-control'].seguimiento ?? 1); }
  if (e.listas === 'RECHAZO_DEFINITIVO') {
    // Debe cambiar de adquiriente: el anterior queda en la trazabilidad y el formato se pide de nuevo.
    caso.adquiriente = undefined;
    for (const id of ['instruccion-irrevocable', 'respuesta-listas']) { const d = ultimoDoc(caso, id); if (d) Object.assign(d, { estado: 'FALTA', observacion: 'Rechazo definitivo en listas de control: se requiere con el nuevo adquiriente.', revisadoPor: usuarioId, fechaRevision: fecha }); }
    caso.gestionARealizar = 'Pedir nuevo adquiriente, sus documentos y el formato de listas';
  }
  if (e.gestionARealizar !== undefined) caso.gestionARealizar = e.gestionARealizar;
  if (e.proximaGestion) caso.proximaGestionManual = e.proximaGestion;

  // Teléfono malo con otro número válido: se llama a ese; no se le pide nada al banco todavía.
  const avisaDatoContacto = !!e.contacto && requiereAvisoDatosContacto(e.contacto.resultado) && (e.contacto.resultado === 'REBOTE_CORREO' || !diagnosticoContacto(caso.contactos).otroTelefono);
  const g: Gestion = {
    id: nuevoId('g'),
    fecha: e.fechaReal && e.fechaReal !== hoyIso ? `${e.fechaReal}T12:00` : opts.fechaHora ?? ahora(),
    fechaReal: fecha,
    fechaBizagi: e.fechaBizagi ?? null,
    usuarioId,
    comentario: e.comentario.trim(),
    actividadAnterior: nueva ? anterior : null,
    actividadNueva: nueva,
    estadoNuevo: e.nuevoEstado && e.nuevoEstado !== casoIn.estado ? e.nuevoEstado : undefined,
    gestionARealizar: e.gestionARealizar,
    proximaGestion: e.proximaGestion ?? null,
    interno: e.interno,
    lote: e.lote,
    origen: e.origen ?? 'GPA',
    contacto: e.contacto,
    tipificacion: e.docsFaltantes?.length ? { tipo: 'DOCS_INCOMPLETOS', detalle: e.docsFaltantes.map(nombreDocumento).join(', ') } : e.escalamiento ? { tipo: 'ESCALADO', detalle: textoEscalamiento(e.escalamiento) } : e.tipificacionIlocalizado && e.nuevaActividadId === 'ilocalizado' ? { tipo: 'ILOCALIZADO', detalle: etiquetaResultadoContacto(e.tipificacionIlocalizado) } : undefined,
    notificacion: e.notificacion?.plantilla === 'P1' && caso.validacionDatosContacto === 'SIN_VALIDACION_DATOS_CONTACTO' ? undefined : e.notificacion,
    clasificadaSola: e.clasificacionAuto && nueva ? true : undefined,
    avisoBanco: avisaDatoContacto ? (() => {
      const resultado = e.contacto!.resultado;
      const tipificacion = etiquetaResultadoContacto(resultado);
      const detalle = resultado === 'REBOTE_CORREO'
        ? `Actualizar correo electrónico del locatario: el correo rebotó. Tipificación: ${tipificacion}.`
        : `Actualizar teléfono del locatario. Tipificación registrada: ${tipificacion}.`;
      return {
        tipo: 'ACTUALIZACION_CONTACTO' as const, asunto: `ACTUALIZACIÓN DE DATOS DE CONTACTO - CONTRATO ${caso.contratos.join(' / ')}`,
        para: ['finainmu@bancolombia.com.co', 'mcalvo@bancolombia.com.co'], detalle,
        cuerpo: `Buen día, Marbel y Michael:\n\nSolicitamos actualizar los datos de contacto del locatario para el caso ${caso.codigo}, contrato(s) ${caso.contratos.join(' / ')}.\n\nLocatario: ${caso.locatario}\n${detalle}\nTeléfono registrado: ${caso.contactos[0]?.telefono || 'No informado'}\nCorreo registrado: ${caso.contactos[0]?.correo || 'No informado'}\n\nPor favor confirmar los datos actualizados para continuar la gestión.`,
      };
    })() : e.escalamiento?.motivo === 'DESISTE_PROCESO' ? {
      tipo: 'ESCALAMIENTO' as const, asunto: `VALIDACIÓN DE DESISTIMIENTO - CONTRATO ${caso.contratos.join(' / ')}`,
      para: ['finainmu@bancolombia.com.co', 'mcalvo@bancolombia.com.co'], detalle: 'Escalado: Locatario desiste del proceso. Pendiente de validación del banco.',
      cuerpo: `Buen día, Marbel y Michael:\n\nEl locatario nos informó que desiste del proceso de finalización y necesitamos su validación antes de cerrar el caso.\n\nLocatario: ${caso.locatario}\nContrato(s): ${caso.contratos.join(' / ')}\nPRG: ${caso.prgs.at(-1)?.prg ?? 'No informado'}\nFecha en que lo informó: ${fmtIso(fecha)}\n\nPor favor indicarnos si confirman el desistimiento o si debemos continuar con el trámite. Mientras tanto, el caso queda en Escalado al banco.`,
    } : e.escalamiento && avisaAlBanco(e.escalamiento.motivo) ? {
      tipo: 'ESCALAMIENTO' as const, asunto: `ESCALAMIENTO AL BANCO - CONTRATO ${caso.contratos.join(' / ')}`,
      para: ['finainmu@bancolombia.com.co', 'mcalvo@bancolombia.com.co'], detalle: `Escalado: ${textoEscalamiento(e.escalamiento)}.`,
      cuerpo: `Buen día, Marbel y Michael:\n\nEscalamos el caso ${caso.codigo}, contrato(s) ${caso.contratos.join(' / ')}.\n\nLocatario: ${caso.locatario}\nMotivo: ${textoEscalamiento(e.escalamiento)}.${esMotivoDatos(e.escalamiento.motivo) ? `\nCelular registrado: ${caso.contactos[0]?.telefono || 'No informado'}\nTeléfono fijo registrado: ${caso.contactos[0]?.telefonoFijo || 'No informado'}\nCorreo registrado: ${caso.contactos[0]?.correo || 'No informado'}` : ''}\n\nQuedamos atentos a su indicación para continuar.`,
    } : undefined,
  };
  if (e.contacto && esContactoEfectivo(e.contacto.resultado) && !caso.hitos.contactoEfectivo) caso.hitos.contactoEfectivo = fecha;
  if (e.contacto && requiereAvisoDatosContacto(e.contacto.resultado)) caso.validacionDatosContacto = 'SIN_VALIDACION_DATOS_CONTACTO';
  // Este hito es independiente de notifBancoContactabilidad (alerta por falta de contacto); no apaga ese seguimiento.
  if (avisaDatoContacto && !caso.hitos.avisoDatosContactoBanco) caso.hitos.avisoDatosContactoBanco = fecha;
  caso.gestiones.push(g);
  return caso;
};

export interface DatosNuevoCaso {
  /** Cómo se creó: individual (manual) o cargue masivo. */
  creacion?: 'MANUAL' | 'MASIVO';
  /** Documentos de Mercurio descargados (si falta alguno se avisa al banco). */
  mercurio?: Caso['mercurio'];
  fechaAsignacion: string;
  flujoAsignacion?: Caso['flujoAsignacion'] | '';
  prg: string;
  tipoContrato: 'LF' | 'AO';
  contratos: string[];
  locatario: string;
  tipoDocumento: 'NIT' | 'CC';
  documento: string;
  municipioLocatario: string;
  contactos: Caso['contactos'];
  comerciales: string[];
  opcionCompra: number;
  tipoInmueble: string;
  descripcionInmueble: string;
  matricula: string;
  municipio: string;
  regional: string;
  responsableManualId?: string | null;
  proximaGestionBizagi?: string | null;
}

/** Valida los datos de creación. Devuelve una lista de errores por campo. */
export const validarNuevoCaso = (d: Partial<DatosNuevoCaso>, existentes: Caso[], hoyIso = hoy()): Record<string, string> => {
  const e: Record<string, string> = {};
  if (!d.fechaAsignacion) e.fechaAsignacion = 'Obligatoria (fecha de Bizagi).';
  else if (aDia(d.fechaAsignacion) > aDia(hoyIso)) e.fechaAsignacion = 'No puede ser futura.';
  if (!d.flujoAsignacion) e.flujoAsignacion = 'Elige el flujo de asignación.';
  if (!d.prg?.trim()) e.prg = 'Obligatorio.';
  else if (existentes.some((c) => c.prgs.some((p) => p.prg.toUpperCase() === d.prg!.trim().toUpperCase()))) e.prg = 'Este PRG ya está registrado en otro caso.';
  if (!d.contratos?.filter(Boolean).length) e.contratos = 'Al menos un contrato.';
  else if (d.contratos.some((c) => c && !/^\d+$/.test(c))) e.contratos = 'Solo números.';
  if (!d.locatario?.trim()) e.locatario = 'Obligatorio.';
  if (!d.documento?.trim()) e.documento = 'Obligatorio.';
  else if (!/^\d+$/.test(d.documento)) e.documento = 'Solo números, sin puntos, comas ni espacios.';
  else if (d.tipoDocumento === 'NIT' && d.documento.length > 10) e.documento = 'El NIT admite máximo 10 dígitos en total, incluido el dígito de verificación.';
  // Los datos son obligatorios en la captura, pero se permite confirmar una creación excepcional con aviso al banco.
  const c0 = d.contactos?.[0];
  const erroresContacto: string[] = [];
  if (!c0?.nombre?.trim()) erroresContacto.push('Falta el nombre del contacto principal.');
  const cel = c0?.telefono?.replace(/\D/g, '') ?? '';
  const fijo = c0?.telefonoFijo?.replace(/\D/g, '') ?? '';
  if (!cel && !fijo) erroresContacto.push('Falta celular o teléfono fijo del contacto principal.');
  if (cel && cel.length !== 10) erroresContacto.push('El celular debe tener exactamente 10 dígitos.');
  if (fijo && (fijo.length < 7 || fijo.length > 12)) erroresContacto.push('El teléfono fijo debe tener entre 7 y 12 dígitos, incluido el indicativo.');
  if (!c0?.correo?.trim()) erroresContacto.push('Falta el correo del contacto principal.');
  if (!d.opcionCompra || d.opcionCompra <= 0) e.opcionCompra = 'Obligatoria.';
  if (!d.comerciales?.filter(Boolean).length) e.comerciales = 'Elige el gerente comercial del banco (o créalo si no está).';
  for (const c of d.contactos ?? []) if (c.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.correo)) erroresContacto.push(`Correo no válido: ${c.correo}.`);
  for (const c of d.contactos ?? []) if (c.telefonoFijo && !/^[\d\s+()-]+$/.test(c.telefonoFijo)) erroresContacto.push(`Teléfono fijo no válido: ${c.telefonoFijo}.`);
  for (const c of (d.contactos ?? []).slice(1)) if (c.telefono && c.telefono.replace(/\D/g, '').length !== 10) erroresContacto.push(`El celular de ${c.nombre || 'otro contacto'} debe tener 10 dígitos: ${c.telefono}.`);
  if (!d.matricula?.trim()) e.matricula = 'Obligatoria.';
  if (!d.municipio) e.municipio = 'Elige el municipio del inmueble.';
  if (d.opcionCompra != null && (isNaN(d.opcionCompra) || d.opcionCompra < 0)) e.opcionCompra = 'Valor no válido.';
  if (erroresContacto.length) e.contactos = [...new Set(erroresContacto)].join(' ');
  return e;
};

const fmtIso = (iso: string) => { const [y, m, d] = iso.split('-'); return `${d}-${m}-${y}`; };

export const crearCaso = (d: DatosNuevoCaso, codigo: string, usuarioId: string, usuarios: Usuario[], fechaHora = ahora(), carga?: Record<string, number>, tabla?: TablaAsignaciones): Caso => {
  const base: Caso = {
    codigo,
    clienteId: 'bancolombia',
    fechaAsignacion: d.fechaAsignacion,
    fechaCreacion: fechaHora.slice(0, 10),
    mercurioRevisionCompleta: false,
    prgs: [{ prg: d.prg.trim().toUpperCase(), fecha: d.fechaAsignacion }],
    flujoAsignacion: d.flujoAsignacion || undefined,
    tipoContrato: d.tipoContrato,
    contratos: d.contratos.filter(Boolean),
    locatario: d.locatario.trim().toUpperCase(),
    tipoDocumento: d.tipoDocumento,
    documento: d.documento,
    municipioLocatario: d.municipioLocatario,
    contactos: d.contactos.filter((c) => c.nombre || c.correo || c.telefono || c.telefonoFijo),
    comerciales: d.comerciales,
    opcionCompra: d.opcionCompra,
    tipoInmueble: d.tipoInmueble,
    descripcionInmueble: d.descripcionInmueble,
    matricula: d.matricula.trim().toUpperCase(),
    municipio: d.municipio,
    regional: d.regional,
    transferenciaTercero: null,
    estado: 'EN TRÁMITE',
    actividadId: 'contacto-inicial',
    analistaId: null,
    responsableManualId: d.responsableManualId ?? null,
    proximaGestionBizagi: d.proximaGestionBizagi ?? null,
    hitos: {},
    historial: [],
    gestiones: [],
    documentos: [],
    escritura: {},
    gestionARealizar: 'Descargar documentos de Mercurio y cargarlos al repositorio',
    mercurio: d.mercurio ?? { contrato: false, escritura: false, anexo: false, cesion: null },
  };
  base.analistaId = analistaPara(base, 'contacto-inicial', usuarios, carga, tabla);
  if (base.contactos.some((c) => c.telefono.trim() || c.telefonoFijo?.trim())) {
    const fechaRegistro = fechaHora.slice(0, 10);
    const horaAlta = Number(fechaHora.slice(11, 13));
    const viernes = new Date(`${fechaRegistro}T12:00:00Z`).getUTCDay() === 5;
    const cierreJornada = viernes ? 16 : 17;
    const llamadaMismoDia = esHabil(fechaRegistro) && horaAlta < cierreJornada;
    base.llamadaAgendada = { fecha: llamadaMismoDia ? fechaRegistro : sumarHabiles(fechaRegistro, 1), franja: llamadaMismoDia ? 'Durante la jornada' : 'Mañana', nota: 'Llamada inicial · confirmar recepción del correo y explicar los documentos', porId: base.analistaId ?? usuarioId, registrada: fechaRegistro, origen: 'GPA', tipo: 'PRIMER_CONTACTO' };
    base.agenda = [{ ...base.llamadaAgendada, estado: 'PENDIENTE' }];
  }
  base.historial.push({ actividadId: 'contacto-inicial', responsable: 'GPA', analistaId: base.analistaId, entrada: d.fechaAsignacion, salida: null, fechaBizagi: d.fechaAsignacion });
  // Primer registro de la trazabilidad: la creación (manual o masiva) con quién la hizo.
  base.gestiones.push({ id: nuevoId('g'), fecha: fechaHora, fechaReal: fechaHora.slice(0, 10), usuarioId, creacion: d.creacion ?? 'MANUAL', comentario: `Caso creado ${d.creacion === 'MASIVO' ? 'por cargue masivo' : 'de forma individual'} (asignado por el banco en Bizagi el ${d.fechaAsignacion.split('-').reverse().join('-')}). Queda en Contacto inicial.`, actividadAnterior: null, actividadNueva: 'contacto-inicial' });
  return base;
};

/** Agrega un PRG nuevo (el último queda como actual y se conserva el histórico). */
export const agregarPrg = (caso: Caso, prg: string, fecha = hoy()): Caso => {
  const c = structuredClone(caso);
  if (c.prgs.length >= 5) throw new ErrorGestion('Un caso admite hasta 5 PRG.');
  c.prgs.push({ prg: prg.trim().toUpperCase(), fecha });
  return c;
};

export const prgActual = (c: Caso) => c.prgs[c.prgs.length - 1]?.prg ?? '';

/** Reasignación manual por el coordinador: fija el responsable del caso y, si es del grupo de la actividad actual, lo asigna ya. */
export const reasignar = (casoIn: Caso, nuevoId: string | null, usuarioId: string, usuarios: Usuario[], motivo: string): Caso => {
  const c = structuredClone(casoIn);
  c.responsableManualId = nuevoId;
  const antes = c.analistaId;
  const sugerido = analistaPara(c, c.actividadId, usuarios);
  c.analistaId = nuevoId && sugerido === nuevoId ? nuevoId : nuevoId ?? sugerido;
  const t = c.historial[c.historial.length - 1];
  if (t && !t.salida) t.analistaId = c.analistaId;
  const nombre = (id: string | null) => usuarios.find((u) => u.id === id)?.nombre ?? 'sin asignar';
  c.gestiones.push({ id: nuevoId_('g'), fecha: ahora(), usuarioId, comentario: `Reasignación: ${nombre(antes)} → ${nombre(c.analistaId)}. ${motivo}`.trim(), actividadAnterior: null, actividadNueva: null, interno: true });
  return c;
};
const nuevoId_ = (p: string) => nuevoId(p);

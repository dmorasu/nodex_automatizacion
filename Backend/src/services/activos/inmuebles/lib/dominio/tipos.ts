// Tipos del dominio: Finalizaciones Leasing Inmuebles (GPA).
// Estos tipos son la referencia para el esquema de base de datos (ver prisma/schema.prisma).

export type Responsable = 'GPA' | 'LOCATARIO' | 'BANCO' | 'NOTARIA' | 'REGISTRO' | 'CATASTRO';
export type Estado = 'EN TRÁMITE' | 'SUSPENDIDO' | 'FINALIZADO' | 'DESISTIDO';
/** Tipo de caso que maneja la plataforma: se elige al crear o cargar. */
export type FlujoAsignacion = 'Cancelados día a día' | 'Casos Especiales';

export type Etapa =
  | 'CONTACTO CON EL LOCATARIO'
  | 'ESCRITURACIÓN'
  | 'REGISTRO ESCRITURA'
  | 'CALIFICACIÓN CTL'
  | 'MUTACIÓN CATASTRAL';
export type Grupo = 'CONTACTO' | 'ESCRITURACION' | 'JURIDICO' | 'CATASTRO';
export type Rol = 'COORDINADOR' | 'ANALISTA' | 'ABOGADO' | 'BANCO';

/** Fechas hito que la base actual tiene como columnas. En la plataforma se capturan solas al cambiar de actividad. */
export type Hito =
  | 'notificacionInicial'
  | 'segundaNotificacion'
  | 'contactoEfectivo'
  | 'notifBancoContactabilidad'
  | 'avisoDatosContactoBanco'
  | 'finEntregaDocs'
  | 'finValidacionDocs'
  | 'notifBancoTransferencia'
  | 'entregaListas'
  | 'finElaboracionMinuta'
  | 'envioMinutaNotaria'
  | 'finEntregaMinutaNotaria'
  | 'finVoboMinuta'
  | 'finFirmaLocatario'
  | 'finFirmaBanco'
  | 'finProtocolizacion'
  | 'ingresoRegistro'
  | 'notifInadmision'
  | 'finSubsanacion'
  | 'finRegistro'
  | 'notifClienteRegistro'
  | 'envioBuenRegistro'
  | 'solicitudMutacion'
  | 'finMutacion';

export interface Actividad {
  id: string;
  orden: number;
  nombre: string;
  etapa: Etapa;
  actividadBanco: string;
  responsable: Responsable;
  grupo: Grupo | null;
  /** Días hábiles hasta la próxima gestión GPA (columna AR de la base). */
  seguimiento: number | null;
  /** ANS del anexo operativo, en días hábiles, cuando aplica a la actividad. */
  ansDias: number | null;
  hitosAlEntrar: Hito[];
  hitosAlSalir: Hito[];
  /** Paso de la línea de tiempo del portal del locatario (1 a 6). */
  pasoPortal: 1 | 2 | 3 | 4 | 5 | 6;
  /** Secciones de datos que se habilitan al llegar a esta actividad. */
  habilita?: ('tercero' | 'escritura' | 'registro' | 'correccion' | 'catastro')[];
}

export interface Usuario {
  id: string;
  nombre: string;
  correo: string;
  rol: Rol;
  grupo?: Grupo;
  cargo: string;
  activo: boolean;
  /** Orden dentro del reparto por contrato del equipo de contacto (1 = recibe el primer contrato que llega). */
  ordenReparto?: number;
  /** Horario de la persona (lo fija la coordinación en Configuración). Sin dato = tiempo completo. */
  horario?: Horario;
}

/** Jornada de trabajo: la fracción ajusta la capacidad esperada en el pronóstico de apoyo (medio tiempo = 0,5). */
export interface Horario {
  /** 1 = tiempo completo; 0,5 = medio tiempo; etc. */
  fraccion: number;
  /** Días que trabaja (0 = domingo … 6 = sábado). */
  dias: number[];
  entrada: string;
  salida: string;
  nota?: string;
}

/** Movimiento del equipo de una etapa (agregar o retirar una persona). Se conserva para no perder la trazabilidad. */
export interface MovimientoEquipo {
  id: string;
  usuarioId: string;
  grupo: Grupo;
  accion: 'AGREGAR' | 'RETIRAR';
  fecha: string; // ISO día
  porId: string;
  motivo?: string;
}

export interface Contacto {
  /** Quién es: sin valor = contacto del locatario. */
  rol?: 'LOCATARIO' | 'ADQUIRIENTE';
  nombre: string;
  correo: string;
  /** Número celular: 10 dígitos. `telefono` se conserva como campo heredado/compatibilidad. */
  telefono: string;
  /** Teléfono fijo independiente, puede incluir indicativo nacional o de ciudad. */
  telefonoFijo?: string;
}

export interface Comercial {
  id: string;
  nombre: string;
  correo: string;
}

export interface Tramo {
  actividadId: string;
  responsable: Responsable;
  analistaId: string | null;
  entrada: string; // ISO yyyy-mm-dd (fecha real del hecho)
  salida: string | null;
  /** Fecha en que el movimiento quedó registrado en Bizagi (sistema del banco), si difiere. */
  fechaBizagi?: string | null;
}

export interface Gestion {
  id: string;
  /** Creación del caso: manual (individual) o por cargue masivo (queda en la trazabilidad con quién lo creó). */
  creacion?: 'MANUAL' | 'MASIVO';
  fecha: string; // ISO con hora
  /** Fecha del hecho (día). La captura el sistema al guardar; solo se cambia si ocurrió otro día. */
  fechaReal?: string;
  /** Fecha del movimiento en Bizagi (sistema del banco). */
  fechaBizagi?: string | null;
  usuarioId: string;
  comentario: string;
  actividadAnterior: string | null;
  actividadNueva: string | null;
  estadoNuevo?: Estado;
  gestionARealizar?: string;
  proximaGestion?: string | null;
  interno?: boolean;
  lote?: string;
  origen?: 'GPA' | 'PORTAL' | 'SISTEMA' | 'MIGRACION';
  /** Tipificación obligatoria de las llamadas de contacto; alimenta agenda y alertas de coordinación. */
  contacto?: { resultado: ResultadoContacto; intento: number; franja: string; fechaCompromiso?: string };
  /** Tipificación de Documentos incompletos o Escalado al banco, con su detalle. */
  tipificacion?: { tipo: 'DOCS_INCOMPLETOS' | 'ESCALADO' | 'ILOCALIZADO'; detalle: string };
  /** Cargas o revisiones de documentos del mismo día y persona: se acumulan en este único comentario. */
  docsLinea?: { prefijo: string; items: string[] };
  /** Línea que escribe la plataforma (revisión o carga de un documento); no reinicia la próxima gestión. */
  automatica?: boolean;
  /** Correo enviado al locatario con esta gestión (plantilla automática). */
  notificacion?: { plantilla: string; asunto: string; para: string[]; cc?: string[]; adjuntos: string[]; /** Texto enviado (queda en el buzón de notificaciones del caso). */ cuerpo?: string; /** Datos con los que se llenó la plantilla HTML (para verla tal cual se envió). */ valores?: Record<string, string | string[]>; /** Enviado solo por la plataforma (plantilla automática) o a mano. */ automatica?: boolean };
  /** Solicitud al banco por datos de contacto faltantes o errados; es un evento separado del correo al locatario. */
  avisoBanco?: { tipo: 'ACTUALIZACION_CONTACTO' | 'ESCALAMIENTO'; asunto: string; para: string[]; cuerpo: string; detalle?: string };
  /** La actividad la cambió la plataforma según lo registrado, no la persona. */
  clasificadaSola?: boolean;
}

export type ResultadoContacto = 'CONTACTO_EFECTIVO' | 'NO_CONTESTA' | 'LINEA_OCUPADA' | 'LLAMADA_RECHAZADA' | 'BUZON_VOZ' | 'FUERA_COBERTURA' | 'TELEFONO_INVALIDO' | 'TELEFONO_NO_CORRESPONDE' | 'REBOTE_CORREO' | 'PIDE_RELLAMADA' | 'COMPROMISO_DOCUMENTOS' | 'SOLICITA_PLAZO_MAYOR_5' | 'DESISTE_PROCESO';

export type EstadoDocumento = 'POR REVISAR' | 'REVISADO' | 'FALTA' | 'RECHAZADO';

export interface Documento {
  id: string;
  tipo: string; // id del checklist
  nombreArchivo: string;
  tamanoKb: number;
  origen: 'GPA' | 'PORTAL';
  cargadoPor: string;
  fechaCarga: string;
  estado: EstadoDocumento;
  observacion?: string;
  revisadoPor?: string;
  fechaRevision?: string;
  /** Resultado del checklist de revisión: criterio → cumple. */
  checklist?: Record<string, boolean>;
  /** Resultado de la pre-revisión automática (lib/dominio/prerevision.ts). */
  prerevision?: import('./prerevision').Prerevision;
  dataUrl?: string; // solo en la versión de pruebas
  archivoKey?: string; // clave del archivo en IndexedDB de la versión de pruebas
}

export interface Escritura {
  notariaId?: string;
  /** Nombre de la notaría tal como viene en la base (columna Y), aunque no esté en el catálogo. */
  notariaNombre?: string;
  notariaCorreo?: string;
  notariaTelefonos?: string;
  /** Dirección de la notaría (no viene en el listado nacional; se escribe al elaborar la minuta). */
  notariaDireccion?: string;
  protocolista?: string;
  apoderadoId?: string;
  numeroEscritura?: string;
  fechaEscritura?: string;
  /** Fecha acordada con el locatario para la firma; también fija la próxima gestión. */
  fechaFirmaAcordada?: string;
  orip?: string;
  turno?: string;
  /** Corresponsal programado para ingresar la escritura a registro y la fecha (cuando notaría no puede). */
  corresponsal?: string;
  fechaProgramacion?: string;
  /** Quién firma por el banco o por GPA; define a quién se hace el seguimiento de la firma. */
  firmanteTipo?: 'APODERADO_BANCO' | 'CORRESPONSAL' | 'ABOGADO_GPA';
  firmanteNombre?: string;
  firmanteTelefono?: string;
  fechaFirmaApoderado?: string;
  fechaFirmaLocatario?: string;
  /** Fecha en que la notaría confirmó que recibió la minuta (primera llamada de Erika). Desde ahí corre el seguimiento cada 3 días hábiles. */
  recepcionMinutaConfirmada?: string;
  /** Tercero que adquiere: valor de la negociación privada que va en el correo a notaría. */
  valorNegociacionPrivada?: number;
  /** Casilla del correo a notaría: se le pide apoyo con los paz y salvos. */
  notariaApoyaPazSalvos?: boolean;
  /** Listas de control: por cargar a Bizagi (GPA, el mismo día), en el banco o con rechazo informado al locatario. */
  listasEstado?: 'POR_CARGAR' | 'EN_BANCO' | 'RECHAZADO';
  tipoCorreccion?: string;
  radicacionCorreccion?: string;
  finCorreccion?: string;
  soporteMutacion?: boolean;
  /** Número del radicado de la mutación catastral (obligatorio al pasar a «Mutación catastral radicada»). */
  numeroRadicadoMutacion?: string;
}

export interface LlamadaAgendada {
  fecha: string;
  /** Franja u hora acordada (p. ej. «Mañana», «Tarde», «10:00 a. m.»). */
  franja: string;
  /** Lo que dijo el locatario (p. ej. «está reuniendo los paz y salvos»). */
  nota: string;
  porId: string;
  /** Día en que se agendó. */
  registrada: string;
  origen: 'GPA' | 'PORTAL';
  tipo?: 'PRIMER_CONTACTO' | 'REINTENTO' | 'CLIENTE_SOLICITO' | 'DOCUMENTOS' | 'NOTARIA' | 'FIRMA' | 'VERIFICAR_FIRMA';
}

/** Historial de llamadas agendadas (la coordinación ve las programadas, las realizadas y las que no se hicieron). */
export interface AgendaLlamada extends LlamadaAgendada {
  estado: 'PENDIENTE' | 'REALIZADA' | 'CANCELADA' | 'REPROGRAMADA';
  /** Quién marcó la llamada como realizada (o cancelada) y cuándo. */
  cerradaPor?: string;
  cerradaEl?: string;
}

/** Meta mensual de una persona, fijada por la coordinación (con la sugerida que se le mostró). */
export interface MetaMensual {
  usuarioId: string;
  mes: string; // yyyy-mm
  valor: number;
  sugerida: number;
  porId: string;
  fecha: string;
}

/** Lo que decidió la coordinación sobre una fecha del cargue inicial. */
export interface ResolucionFecha { accion: 'PROPUESTA' | 'ORIGINAL' | 'MANUAL'; fecha: string; porId: string; cuando: string }
/** Fecha de la base que no cuadra. Se carga como viene y queda por aprobar; el valor original no se pierde. */
export interface DudaFecha {
  id: string;
  tipo: 'ANTES_ASIGNACION' | 'DESORDEN';
  hito: Hito;
  etiqueta: string;
  original: string;
  /** Rango en el que la fecha sería coherente con las demás etapas. */
  desde: string;
  hasta: string;
  propuesta?: string;
  fuente?: 'TRAZABILIDAD' | 'DIA_MES' | 'ANIO';
  evidencia?: string;
  trazabilidadAntes?: boolean;
  resolucion?: ResolucionFecha;
}

export interface Caso {
  codigo: string; // COD1, COD2…
  clienteId: string;
  fechaAsignacion: string;
  fechaCreacion: string;
  prgs: { prg: string; fecha: string }[]; // el último es el actual
  /** Sin valor = casos anteriores al campo: se toman como Cancelados día a día. */
  flujoAsignacion?: FlujoAsignacion;
  tipoContrato: 'LF' | 'AO';
  contratos: string[];
  locatario: string;
  tipoDocumento: 'NIT' | 'CC';
  documento: string;
  municipioLocatario: string;
  contactos: Contacto[];
  /** Estado operativo de validación del contacto; no es una actividad ni una etapa Bizagi. */
  validacionDatosContacto?: 'VALIDADO' | 'SIN_VALIDACION_DATOS_CONTACTO';
  comerciales: string[]; // ids
  opcionCompra: number;
  tipoInmueble: string;
  descripcionInmueble: string;
  matricula: string;
  municipio: string; // "MEDELLÍN, ANT"
  regional: string;
  transferenciaTercero: boolean | null;
  adquiriente?: string;
  estado: Estado;
  motivoEstado?: string;
  actividadId: string;
  analistaId: string | null;
  responsableManualId?: string | null;
  gestionARealizar?: string;
  proximaGestionManual?: string | null;
  /** Fecha hasta la que el locatario pidió plazo: manda sobre el seguimiento automático mientras siga en la actividad. */
  plazoAmpliado?: string | null;
  proximaGestionBizagi?: string | null;
  hitos: Partial<Record<Hito, string>>;
  historial: Tramo[];
  gestiones: Gestion[];
  documentos: Documento[];
  escritura: Escritura;
  honorarios?: number;
  facturado?: boolean;
  fechaFacturacion?: string;
  numeroFactura?: string;
  fechaCierre?: string; // desistido o mutación finalizada
  /** Solicitud de contacto hecha por el locatario desde el portal (queda pendiente hasta la siguiente gestión de GPA). */
  solicitudPortal?: { fecha: string; motivo: string; telefono: string; franja: string; /** JURIDICA: la atiende la abogada (minuta, escritura, cláusulas); ANALISTA: la analista del caso. */ tipo?: 'JURIDICA' | 'ANALISTA'; /** Día que pidió que lo llamen (si no, el siguiente día hábil). */ dia?: string } | null;
  /**
   * Llamada agendada: puede ser inicial automática, reintento o solicitada por el locatario.
   * Mientras exista, la próxima gestión es esa fecha. Se cierra con la primera gestión de GPA hecha ese día o después,
   * al cambiar de actividad o al cancelarla.
   */
  llamadaAgendada?: LlamadaAgendada | null;
  /** Fecha en que el locatario dice que irá a la notaría a firmar (portal), con el historial de cambios. */
  citaFirma?: { fecha: string; registrada: string; historial: { fecha: string; registrada: string }[] } | null;
  /** Todas las llamadas agendadas del caso, con su resultado. */
  agenda?: AgendaLlamada[];
  /** Documentos de Mercurio descargados después de crear el caso (true = cargado al repositorio). cesion: null = no aplica. */
  mercurio?: { contrato: boolean; escritura: boolean; anexo: boolean; cesion: boolean | null };
  /** Revisión inicial registrada: distingue los documentos pendientes de los no encontrados en Mercurio. */
  mercurioRevisionCompleta?: boolean;
  mercurioNoAportado?: string[];
  /** Se creó sin correo o sin teléfono: queda escalado y falta pulsar «Notificar al banco». */
  notificarBancoPendiente?: import('./tipificacion').MotivoEscalado;
  /** Documentos que el analista tipificó como faltantes al clasificar Documentos incompletos. */
  docsIncompletos?: string[];
  cesionAplica?: boolean | null;
  avisoMercurioEnviado?: boolean;
  /** Fechas del cargue inicial que la coordinación debe aprobar. */
  revisionFechas?: DudaFecha[];
  /** Cuántos tramos del recorrido vinieron de la base: lo gestionado después no se recalcula. */
  historialBase?: number;
  /** Autorización del locatario para recibir avisos de avance (Ley 1581). */
  avisosPortal?: { correo: string; fecha: string } | null;
}

export type AlertaActualizacion =
  | 'Seguimiento Vencido'
  | 'Seguimiento Vence Hoy'
  | 'Seguimiento Próximo a vencer'
  | 'Seguimiento al día'
  | 'Suspendido'
  | 'Sin alerta';

/**
 * Ausencia de un analista o abogada (vacaciones, incapacidad, permiso) con la persona que cubre.
 * Mientras está vigente, los casos del ausente aparecen en "Mis casos" de quien cubre, sin cambiar
 * el analista asignado; cada gestión queda a nombre de quien la hizo. Al terminar, vuelven solos.
 */
export interface Ausencia {
  id: string;
  usuarioId: string;
  reemplazoId: string;
  desde: string; // ISO día
  hasta: string; // ISO día (inclusive)
  motivo: string;
  creadaPor: string;
  terminadaEl?: string | null;
}

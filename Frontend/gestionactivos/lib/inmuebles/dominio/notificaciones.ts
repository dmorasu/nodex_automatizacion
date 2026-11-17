/**
 * Notificaciones automáticas al locatario (plantillas de correo de Torre de Control, actualizadas el 28-oct-2026):
 *  - El correo finalizacionesinmuebles@gomezpinedaabogados.com, el celular 300 913 6184 opción 4 y el horario L–J 7:00 a. m.–5:00 p. m. y V 7:00 a. m.–4:00 p. m., según las plantillas vigentes.
 *  - Plantilla 4 con la nota de vigencia de 30 días.
 * Cada plantilla se dispara al llegar a una actividad (o como recordatorio en un seguimiento) y se arma con los
 * datos del caso. En producción se envía desde el buzón vía Microsoft Graph; aquí queda registrada en la trazabilidad.
 */
import { ACT, ETAPAS_BIZAGI, etapaBizagi } from './actividades';
import { DOCS_DIFERIBLES, tiposDelCaso, ultimoDoc } from './documentos';
import type { Caso } from './tipos';

export const CONTACTO_GPA = {
  correo: 'finalizacionesinmuebles@gomezpinedaabogados.com',
  celular: '300 9136184',
  horario: 'Lunes a jueves de 7:30 a. m. a 5:00 p. m. y viernes de 7:30 a. m. a 4:00 p. m.',
};

export const ENCUESTA_CX_URL = 'https://forms.office.com/pages/responsepage.aspx?id=9YSWDdqu5kO_9NNuhGK1ISlez8B5btRDmNsJHcstnfBUNEdFT1RKMEc0ODJVTkg3NjQ5V0E5MTJSQy4u&route=shorturl';

export const NOTA_VIGENCIA = 'Nota: Agradecemos tener en cuenta que los documentos aportados no deben contar con una fecha de expedición superior a treinta (30) días. En caso de exceder dicho término, será necesario remitirlos nuevamente. Asimismo, si los documentos ya fueron aportados dentro del trámite pero pierden su vigencia durante el proceso, deberán ser aportados nuevamente.';

export type IdPlantilla = 'P1' | 'P2' | 'P3' | 'P4' | 'P5' | 'P6' | 'P7' | 'P8' | 'P8.1' | 'P9' | 'PM' | 'PF' | 'PN1' | 'PN2' | 'PNS' | 'PV1' | 'PV2' | 'PAJ' | 'PLR1' | 'PLR2';
/** Correos que van a la notaría, con copia a Finalizaciones. */
export const A_NOTARIA: IdPlantilla[] = ['PF', 'PN1', 'PN2', 'PNS', 'PV1', 'PV2', 'PAJ'];
/** Portal de consulta del locatario. Tecnología reemplaza este enlace por la dirección definitiva al publicar. */
export const PORTAL_URL = '#/consulta';
export const TEXTO_PORTAL_P1 = `Sigue tu trámite en línea, sin llamar ni escribir. En nuestro portal de consulta (ingresas con tu número de contrato y tu documento) puedes:\n  • Ver en qué etapa va tu proceso y qué sigue.\n  • Cargar tus documentos directamente y saber si fueron recibidos.\n  • Pedir que te llamemos y registrar la fecha de firma de tu escritura.\nIngresa aquí: ${PORTAL_URL}`;
export const TEXTO_PORTAL_CORTO = `Recuerda que puedes consultar el estado de tu trámite y cargar documentos en nuestro portal: ${PORTAL_URL}`;

/**
 * Documentos oficiales que el analista descarga de MERCURIO después de crear el caso y archiva en el repositorio.
 * Si falta alguno, se avisa al banco después de registrar la descarga; la solicitud al locatario va por separado.
 */
export const DOCS_MERCURIO = [
  { id: 'contrato', nombre: 'Contrato (puede haber más de uno)' },
  { id: 'escritura', nombre: 'Escritura (puede haber más de una)' },
  { id: 'anexo', nombre: 'Anexo de iniciación' },
  { id: 'cesion', nombre: 'Cesión del contrato (solo cuando aplica)' },
] as const;
export type IdMercurio = (typeof DOCS_MERCURIO)[number]['id'];
/** Destinatarios en el banco para los documentos que faltan en Mercurio. Personas confirmadas por Torre de Control; Tecnología debe validar los correos. */
export const DESTINATARIOS_MERCURIO: { nombre: string; correo: string }[] = [{ nombre: 'Marbel', correo: 'finainmu@bancolombia.com.co' }, { nombre: 'Michael Calvo Osorio', correo: 'mcalvo@bancolombia.com.co' }];

/** Nombres reales de los 3 adjuntos (como en el correo de ejemplo de Torre de Control). */
export const ADJ_DOCUMENTOS = 'Documentos a entregar.pdf';
export const ADJ_INFO_BASICA = 'FORMATO DE INFORMACIÓN BASICA.xlsx';
export const ADJ_TERCERO = 'FORMATO transferencia a tercero.docx';

/** Firma de quien envía (la analista del caso), como en los correos reales. */
export interface FirmaCorreo { nombre: string; cargo?: string; correo?: string }
const SEDES = 'gomezpineda.com';
const AVISO_LEGAL = 'Aviso legal: La información contenida en este mensaje es CONFIDENCIAL y para uso exclusivo de su destinatario intencional, por lo cual no podrá ser utilizada sin autorización.\nProtección de datos personales: Gómez Pineda Abogados S.A.S. informa la existencia de su Política de Tratamiento de la Información Personal disponible en https://gomezpineda.com/.';
/** «¿En qué momento del proceso estás?»: las 5 etapas que ve el banco, con la actual marcada. */
const momento = (etapaActual: string, etapas: readonly string[]) => etapas.map((e) => { const i = etapas.indexOf(etapaActual), j = etapas.indexOf(e); return `${j < i ? '✔' : j === i ? '●' : '○'} ${e}`; }).join('\n');
/** Documentos de Mercurio que faltan en el caso (la cesión solo cuenta si aplica). */
export const faltantesMercurio = (c: Pick<Caso, 'mercurio' | 'mercurioRevisionCompleta' | 'mercurioNoAportado' | 'cesionAplica'>) => {
  if (c.mercurioRevisionCompleta) return DOCS_MERCURIO.filter((d) => (c.mercurioNoAportado ?? []).includes(d.id) && (d.id !== 'cesion' || c.cesionAplica === true));
  // Compatibilidad con los casos de demostración creados antes del checklist explícito.
  return c.mercurio ? DOCS_MERCURIO.filter((d) => d.id === 'cesion' ? c.mercurio!.cesion === false : !c.mercurio![d.id]) : [];
};

export interface DatosNotaria { nombre?: string; telefonos?: string; correo?: string; direccion?: string; protocolista?: string }
export interface CorreoArmado {
  plantilla: IdPlantilla; asunto: string; para: string[]; /** Con copia (siempre el grupo de finalizaciones). */ cc: string[]; cuerpo: string; adjuntos: string[]; faltan: string[];
  /** Datos para llenar la plantilla HTML original (lib/datos/correo-html.ts). Vacío = dato que falta. */
  valores: Record<string, string | string[]>;
}

export const PLANTILLAS: Record<IdPlantilla, { nombre: string; cuando: string }> = {
  P1: { nombre: 'Notificación inicial - Solicitud de documentos', cuando: 'Al crear el caso / contacto inicial' },
  P2: { nombre: 'Recordatorio a la notificación inicial', cuando: 'Seguimientos de segundo contacto y contacto no efectivo' },
  P3: { nombre: 'Notificación documentos completos', cuando: 'Al pasar a elaboración de minuta' },
  P4: { nombre: 'Notificación documentos con novedad', cuando: 'Al pasar a documentos incompletos o al marcar documentos con novedad' },
  P5: { nombre: 'Notificación coordinación de firmas', cuando: 'Al pasar a coordinación para firmas de locatario' },
  P6: { nombre: 'Notificación pendiente de firmas', cuando: 'Seguimientos de firma del locatario' },
  P7: { nombre: 'Validación jurídica (todas las firmas)', cuando: 'Al pasar a firma y legalización de notaría' },
  P8: { nombre: 'Notificación trámite de registro', cuando: 'Al pasar a seguimiento registro EP' },
  'P8.1': { nombre: 'Trámite de registro - novedad en registro', cuando: 'Registro con 20 o más días hábiles' },
  P9: { nombre: 'Escritura lista para ser reclamada', cuando: 'Al pasar a recuperación EP registrada' },
  PF: { nombre: 'Cita de firma del locatario (a la notaría)', cuando: 'Cuando el locatario registra o cambia en el portal la fecha en que irá a firmar' },
  PM: { nombre: 'Documentos pendientes en Mercurio (al banco)', cuando: 'Después de registrar la descarga de Mercurio, si falta algún documento' },
  PN1: { nombre: 'Orden de escrituración a notaría · adquiere locatario', cuando: 'Al finalizar Elaboración minuta y envío a notaría, si adquiere el locatario' },
  PN2: { nombre: 'Orden de escrituración a notaría · adquiere tercero', cuando: 'Al finalizar Elaboración minuta y envío a notaría, si adquiere un tercero' },
  PNS: { nombre: 'Seguimiento de minuta a notaría', cuando: 'Cada 3 días hábiles, después de la primera llamada, hasta que la notaría devuelva la minuta' },
  PV1: { nombre: 'Primer visto bueno (a la notaría)', cuando: 'Al dar el primer visto bueno a la minuta' },
  PV2: { nombre: 'Segundo visto bueno (a la notaría)', cuando: 'Al dar el segundo visto bueno a la escritura' },
  PAJ: { nombre: 'Ajustes solicitados (a la notaría)', cuando: 'Cuando la abogada solicita ajustes en un visto bueno' },
  PLR1: { nombre: 'Listas de control: gestión del adquiriente', cuando: 'Cuando el banco rechaza en listas de control' },
  PLR2: { nombre: 'Listas de control: cambio de adquiriente', cuando: 'Cuando el rechazo del banco en listas de control es definitivo' },
};

/**
 * Plantillas editadas por la coordinación. Cada guardado es una versión: lo ya enviado se sigue viendo con la versión
 * con la que salió. Una versión vacía vuelve a la original.
 */
export interface VersionPlantilla { asunto?: string; /** Correo con formato (imágenes empacadas, ver correo-html.ts). */ html?: string; /** Correos solo de texto (a la notaría y al banco). */ texto?: string }
export const VERSIONES_PLANTILLA: Partial<Record<IdPlantilla, VersionPlantilla[]>> = {};
export const versionPlantilla = (id: IdPlantilla) => { const l = VERSIONES_PLANTILLA[id]; return l?.length ? l[l.length - 1] : undefined; };

/** Campos que la plantilla toma sola del caso. Quien edita los inserta y no los escribe a mano. */
export const CAMPOS_PLANTILLA: { campo: string; nombre: string; origen: string }[] = [
  { campo: 'OP', nombre: 'N.º de operación', origen: 'Base: contrato' },
  { campo: 'LOCATARIO', nombre: 'Locatario', origen: 'Base: columna H' },
  { campo: 'MATRICULA', nombre: 'Matrícula', origen: 'Base: columna S' },
  { campo: 'PRG', nombre: 'PRG', origen: 'Base: columnas D y E' },
  { campo: 'NOTARIA', nombre: 'Notaría', origen: 'Base: columna Y' },
  { campo: 'PROTOCOLISTA', nombre: 'Protocolista', origen: 'Base: columna AD' },
  { campo: 'TEL', nombre: 'Teléfono de la notaría', origen: 'Base: columna AC' },
  { campo: 'CORREO_NOT', nombre: 'Correo de la notaría', origen: 'Base: columna AB' },
  { campo: 'DIR', nombre: 'Dirección de la notaría', origen: 'Catálogo de notarías (la base no la trae)' },
  { campo: 'NUM_ESCRITURA', nombre: 'N.º de escritura', origen: 'Base: columna Z' },
  { campo: 'FECHA_ESCRITURA', nombre: 'Fecha de la escritura', origen: 'Base: columna AA' },
  { campo: 'TURNO', nombre: 'Turno de registro', origen: 'Base: columna BK' },
  { campo: 'ORIP', nombre: 'ORIP', origen: 'Base: columna BL' },
  { campo: 'FECHA_FIRMA', nombre: 'Fecha de firma', origen: 'La registra el locatario en el portal' },
  { campo: 'LISTA', nombre: 'Lista de documentos', origen: 'Documentos pendientes del caso' },
  { campo: 'ANALISTA', nombre: 'Analista', origen: 'Analista del caso' },
  { campo: 'MATRICULAS', nombre: 'Matrículas del contrato', origen: 'Todos los PRG del contrato' },
  { campo: 'VALOR', nombre: 'Opción de compra', origen: 'Datos del caso' },
  { campo: 'NEGOCIACION', nombre: 'Valor de negociación privada', origen: 'Se registra al elaborar la minuta' },
  { campo: 'ADQUIRIENTE', nombre: 'Adquiriente', origen: 'Datos del caso' },
  { campo: 'CONTACTO_CLIENTE', nombre: 'Contactos del cliente', origen: 'Contactos del caso' },
  { campo: 'FECHA_ENVIO', nombre: 'Fecha de envío de la minuta', origen: 'Hito de envío a notaría' },
  { campo: 'OBSERVACION', nombre: 'Observaciones', origen: 'Las escribe la abogada' },
  { campo: 'APOYO_PAZ', nombre: 'Apoyo con paz y salvos', origen: 'Casilla al enviar a notaría' },
];

/** Texto de los correos que no tienen formato, con sus campos. */
export const MOLDE_TEXTO: Partial<Record<IdPlantilla, string>> = {
  PF: 'Buen día, equipo de la {{NOTARIA}}:\n\nEl locatario {{LOCATARIO}} confirmó que irá a la notaría a firmar la escritura de la operación No. {{OP}} (matrícula(s) {{MATRICULAS}}) el {{FECHA_FIRMA}}.\n\nAgradecemos tener en cuenta esta fecha para la toma de firmas.',
  PN1: 'Cordial saludo {{PROTOCOLISTA}} ({{NOTARIA}}):\n\nMe permito enviar documentación del caso en asunto, el cual será objeto de opción de compra entre BANCOLOMBIA y {{LOCATARIO}}. Para este efecto adjunto los siguientes documentos:\n{{LISTA}}\n\nLa opción de compra es por $ {{VALOR}}.\nMatrícula(s) inmobiliaria(s): {{MATRICULAS}}.\nNúmero de contacto de los clientes: {{CONTACTO_CLIENTE}}.{{APOYO_PAZ}}\n\nNota 1: Una vez revisada la minuta, agradecemos su colaboración informándonos si están de acuerdo con el contenido o si consideran pertinente ajustarla.\n\nNota 2: Los gastos generados por concepto de la presente transferencia de dominio serán asumidos en su totalidad por los locatarios y adquirientes.\n\nNota 3: Favor remitir nuevamente la minuta completa y en Word para visto bueno antes de tomar las firmas de los adquirentes.',
  PN2: 'Cordial saludo {{PROTOCOLISTA}} ({{NOTARIA}}):\n\nMe permito enviar documentación del caso en asunto, el cual será objeto de cesión de compra entre BANCOLOMBIA y {{ADQUIRIENTE}}, por instrucción de {{LOCATARIO}}. Para este efecto adjunto los siguientes documentos:\n{{LISTA}}\n\nValor de opción de compra: $ {{VALOR}}.\nValor negociación privada: $ {{NEGOCIACION}}.\nMatrícula(s) inmobiliaria(s): {{MATRICULAS}}.\nContacto del cliente: {{CONTACTO_CLIENTE}}.{{APOYO_PAZ}}\n\nNota 1: Una vez revisada la minuta, agradecemos su colaboración informándonos si están de acuerdo con el contenido o si consideran pertinente ajustarla.\n\nNota 2: Los gastos generados por concepto de la presente transferencia de dominio serán asumidos en su totalidad por los locatarios y adquirientes.\n\nNota 3: Favor remitir nuevamente la minuta completa y en Word para visto bueno antes de tomar las firmas de los adquirentes.',
  PNS: 'Cordial saludo {{PROTOCOLISTA}} ({{NOTARIA}}):\n\nAgradecemos su colaboración informándonos el estado de la revisión de la minuta del siguiente caso, enviada el {{FECHA_ENVIO}}:\n  • Contrato: {{OP}}\n  • Locatario: {{LOCATARIO}}\n  • Matrícula(s) inmobiliaria(s): {{MATRICULAS}}\n\nSi ya fue revisada, por favor remítanos la minuta para continuar con el visto bueno. Si requiere algún ajuste o documento adicional, por favor indíquenoslo respondiendo a este correo.\n\nMuchas gracias.',
  PLR1: 'Te informamos que el banco no aprobó la validación en listas de control del adquiriente de tu operación No. {{OP}}.\n\nPara continuar, es necesario que el adquiriente {{ADQUIRIENTE}} se comunique con el banco y gestione esta validación. Cuando tengamos una nueva respuesta del banco te estaremos informando.',
  PLR2: 'Te informamos que el banco, de manera definitiva, no aprobó la validación en listas de control del adquiriente de tu operación No. {{OP}}.\n\nPara continuar con la transferencia es necesario que nos indiques un nuevo adquiriente y nos envíes sus documentos y el formato diligenciado.',
  PV1: 'Cordial saludo {{PROTOCOLISTA}} ({{NOTARIA}}):\n\nInformamos que la minuta del contrato {{OP}}, matrícula(s) {{MATRICULAS}}, locatario {{LOCATARIO}}, cuenta con primer visto bueno de nuestra parte. Pueden continuar con la toma de firmas.',
  PV2: 'Cordial saludo {{PROTOCOLISTA}} ({{NOTARIA}}):\n\nInformamos que la escritura del contrato {{OP}}, matrícula(s) {{MATRICULAS}}, locatario {{LOCATARIO}}, cuenta con segundo visto bueno de nuestra parte. Continuamos con la firma del apoderado del banco.',
  PAJ: 'Cordial saludo {{PROTOCOLISTA}} ({{NOTARIA}}):\n\nAl revisar el documento del contrato {{OP}}, matrícula(s) {{MATRICULAS}}, locatario {{LOCATARIO}}, solicitamos los siguientes ajustes:\n\n{{OBSERVACION}}\n\nQuedamos atentos a la nueva versión.',
  PM: 'Buen día, Marbel y Michael:\n\nAl revisar en Mercurio la información de la operación No. {{OP}} (locatario {{LOCATARIO}}, PRG {{PRG}}), no se encontraron los siguientes documentos:\n{{LISTA}}\n\nLes agradecemos cargarlos en Mercurio o enviárnoslos a este correo para continuar con el trámite. Mientras tanto seguimos con la solicitud de documentos al cliente.',
};

/** Asunto de cada plantilla con sus campos, como en el hilo real; recordatorios y novedades van como respuesta (RE:) del mismo hilo. */
export const moldeAsunto = (id: IdPlantilla) => {
  const base = 'FELICITACIONES! - FINALIZACIÓN LEASING - SOLICITUD DOCUMENTOS CONTRATO {{OP}} CLIENTE {{LOCATARIO}}';
  if (id === 'P1') return base;
  if (id === 'P2' || id === 'P4') return `RE: ${base}`;
  if (id === 'PM') return 'DOCUMENTOS PENDIENTES EN MERCURIO - CONTRATO {{OP}} CLIENTE {{LOCATARIO}}';
  if (id === 'PF') return 'CITA DE FIRMA - CONTRATO {{OP}} CLIENTE {{LOCATARIO}}';
  if (id === 'PN1' || id === 'PN2') return 'INICIO TRÁMITE ESCRITURACIÓN FINALIZACIÓN LEASING CONTRATO {{OP}} {{LOCATARIO}}';
  if (id === 'PNS') return 'SEGUIMIENTO MINUTA - FINALIZACIÓN LEASING CONTRATO {{OP}} {{LOCATARIO}}';
  if (id === 'PV1') return 'PRIMER VISTO BUENO - FINALIZACIÓN LEASING CONTRATO {{OP}} {{LOCATARIO}}';
  if (id === 'PV2') return 'SEGUNDO VISTO BUENO - FINALIZACIÓN LEASING CONTRATO {{OP}} {{LOCATARIO}}';
  if (id === 'PAJ') return 'AJUSTES SOLICITADOS - FINALIZACIÓN LEASING CONTRATO {{OP}} {{LOCATARIO}}';
  return `FINALIZACIÓN LEASING - ${PLANTILLAS[id].nombre.toUpperCase()} - CONTRATO {{OP}} CLIENTE {{LOCATARIO}}`;
};

/** Contexto breve para que el analista identifique el mensaje que acompaña cada avance. */
export const CONTEXTO_PLANTILLA: Record<IdPlantilla, string> = {
  PF: 'fecha en que el locatario irá a firmar (a la notaría)',
  P1: 'solicitud inicial de documentos y formatos adjuntos',
  P2: 'reiteración de documentos pendientes',
  P3: 'confirmación de documentos completos y avance a minuta',
  P4: 'solicitud de corrección o complemento de documentos',
  P5: 'instrucciones para coordinar la firma de la escritura',
  P6: 'recordatorio de firma pendiente',
  P7: 'aviso de envío de la escritura a revisión de la notaría',
  P8: 'inicio del trámite de registro de la escritura',
  'P8.1': 'actualización por demora en el registro de la escritura',
  P9: 'aviso de escritura registrada y lista para reclamar',
  PM: 'solicitud al Banco de documentos no encontrados en Mercurio',
  PN1: 'orden de escrituración a la notaría, con los documentos anexos',
  PN2: 'orden de escrituración a la notaría, con los documentos anexos',
  PNS: 'seguimiento a la notaría por la minuta',
  PV1: 'aviso a la notaría del primer visto bueno',
  PV2: 'aviso a la notaría del segundo visto bueno',
  PAJ: 'ajustes solicitados a la notaría',
  PLR1: 'informa el rechazo del banco para que el adquiriente gestione',
  PLR2: 'informa que debe cambiar de adquiriente',
};

/** Plantilla que se envía al ENTRAR a cada actividad. */
export const PLANTILLA_AL_ENTRAR: Record<string, IdPlantilla> = {
  'contacto-inicial': 'P1', 'segundo-contacto': 'P2', 'docs-incompletos': 'P4', 'elaboracion-minuta': 'P3', 'coordinacion-firmas': 'P5',
  'legalizacion-notaria': 'P7', 'registro-ep': 'P8', 'recuperacion-ep': 'P9',
};
/** Recordatorio que se ofrece en un SEGUIMIENTO dentro de la actividad. */
export const PLANTILLA_RECORDATORIO: Record<string, IdPlantilla> = {
  'segundo-contacto': 'P2', 'contacto-no-efectivo': 'P2', ilocalizado: 'P2', 'contacto-ok': 'P2', 'docs-incompletos': 'P4', 'firma-locatario': 'P6', 'registro-ep': 'P8.1', 'seguimiento-entrega-minuta': 'PNS',
};

/** Reiteración automática por actividad, en días hábiles (modelo operativo). */
export const DIAS_REITERACION: Record<string, number> = { 'firma-locatario': 5, 'seguimiento-entrega-minuta': 3 };
/** Correo que sale al finalizar la minuta, según quién adquiere. */
export const plantillaANotaria = (c: Pick<Caso, 'transferenciaTercero'>): IdPlantilla => (c.transferenciaTercero ? 'PN2' : 'PN1');

/** Documentos que faltan o tienen novedad (etapa de contacto). */
export const documentosPendientes = (c: Caso) => tiposDelCaso(c).filter((t) => t.etapa === 'CONTACTO CON EL LOCATARIO' && t.carga.includes('LOCATARIO') && t.id !== 'otro').map((t) => ({ t, d: ultimoDoc(c, t.id) }))
  .filter(({ t, d }) => (t.obligatorio || (t.soloTercero && c.transferenciaTercero)) && (!d || d.estado === 'FALTA' || d.estado === 'RECHAZADO') && !(DOCS_DIFERIBLES.includes(t.id) && !d));

const vineta = (s: string) => `  • ${s}`;

/** Arma el correo de una plantilla con los datos del caso. «faltan» = datos que no tiene el caso y conviene completar. */
export const armarCorreo = (id: IdPlantilla, c: Caso, n: DatosNotaria = {}, copias: { comercial?: string[]; firma?: FirmaCorreo; /** Todas las matrículas del contrato. */ matriculas?: string[]; /** Documentos que van anexos a la notaría. */ anexos?: string[]; observacion?: string } = {}): CorreoArmado => {
  const faltan: string[] = [];
  const dato = (v: string | undefined, nombre: string) => { if (!v?.trim()) { faltan.push(nombre); return `[${nombre}]`; } return v.trim(); };
  const op = c.contratos.join(' - ');
  const notaria = () => [vineta(`Nombre del protocolista: ${dato(n.protocolista, 'protocolista')}`), vineta(`Teléfono notaría: ${dato(n.telefonos, 'teléfono de la notaría')}`), vineta(`Dirección: ${dato(n.direccion, 'dirección de la notaría')}`), vineta(`Correo: ${dato(n.correo, 'correo de la notaría')}`)].join('\n');
  const pend = documentosPendientes(c);
  const adjuntos: string[] = [...(copias.anexos ?? [])];
  let cuerpo = '';
  switch (id) {
    case 'P1':
      // Texto y adjuntos del correo real (FELICITACIONES! - FINALIZACIÓN LEASING - SOLICITUD DOCUMENTOS …).
      adjuntos.push(ADJ_DOCUMENTOS, ADJ_INFO_BASICA, ADJ_TERCERO);
      cuerpo = `Haz terminado de pagar tu operación de Leasing No. ${op}, ahora nuestro aliado te guiará en todo el proceso.\n\nPara empezar, adjunto encontrarás los documentos requeridos para iniciar el proceso.\n\n${TEXTO_PORTAL_P1}`;
      break;
    case 'P2':
      adjuntos.push(ADJ_DOCUMENTOS, ADJ_INFO_BASICA, ADJ_TERCERO);
      cuerpo = `Para iniciar tu proceso de transferencia de propiedad del inmueble asociado a tu operación nro. ${op}, es necesario que nos envíes la documentación que te habíamos solicitado anteriormente, los cuales encontrarás en los documentos adjuntos.${pend.length && pend.length < documentosPendientes({ ...c, documentos: [] }).length ? `\n\nAún nos falta:\n${pend.map(({ t }) => vineta(t.nombre)).join('\n')}` : ''}`;
      break;
    case 'P3':
      cuerpo = `Recibimos los documentos que nos enviaste y todo está en orden. Seguimos avanzando para que el inmueble asociado a la operación No. ${op} quede a tu nombre.\n\n¿Qué sigue?\nHaremos la minuta (borrador de la escritura) y en los próximos días te estaremos contactando para que programes en tu notaría de preferencia la fecha y hora de firma de tu escritura pública.`;
      break;
    case 'P4': {
      const nov = pend.filter(({ d }) => d);
      // Si el analista tipificó los documentos que faltan, el correo lista exactamente esos.
      const tipificados = c.docsIncompletos?.length ? tiposDelCaso(c).filter((t) => c.docsIncompletos!.includes(t.id)).map((t) => ({ t, d: ultimoDoc(c, t.id) })) : null;
      const lista = (tipificados ?? (nov.length ? nov : pend)).map(({ t, d }) => vineta(`${t.nombre}${d?.observacion ? ` (${d.observacion})` : d ? '' : ' (no recibido)'}`));
      cuerpo = `Revisamos la documentación que nos enviaste asociada a la operación No. ${op}, y encontramos información incompleta:\n${lista.join('\n')}\n\nAsegúrate de compartirnos toda la información al correo ${CONTACTO_GPA.correo} máximo en 30 días calendario, para que evites el vencimiento de los documentos aportados.\n\n${NOTA_VIGENCIA}`;
      break;
    }
    case 'P5':
      cuerpo = `Te confirmamos que ya podrás firmar tu escritura pública de los inmuebles asociados a tu operación No. ${op}.\n\nComunícate con el protocolista de la ${dato(n.nombre, 'notaría')} para programar la firma.\n${notaria()}`;
      break;
    case 'P6':
      cuerpo = `Para continuar tu proceso de transferencia de propiedad del inmueble asociado a tu operación nro. ${op} es necesario que te acerques a firmar tu escritura pública.\n\nComunícate con el protocolista de la ${dato(n.nombre, 'notaría')} para programar la firma.\n${notaria()}`;
      break;
    case 'P7':
      cuerpo = `Ya tenemos todas las firmas de la escritura pública del inmueble asociado a tu operación nro. ${op}.\n\nPara consultar el estado del trámite del envío de tu escritura pública a la oficina de Registro de Instrumentos Públicos puedes llamar al protocolista y seguir sus recomendaciones. Esta es la información que necesitas para contactarlo:\n${vineta(`Notaría: ${dato(n.nombre, 'notaría')}`)}\n${notaria()}`;
      break;
    case 'P8':
      cuerpo = `La escritura pública del inmueble asociado a tu operación No. ${op} empezará el trámite de registro.\n\nEste es el número de tu turno de registro: ${dato(c.escritura.turno, 'turno de registro')}.\nTiempo estimado del trámite: 15 a 20 días hábiles.\n\nConsulta el estado de tu trámite desde aquí: https://estadotramiteciud.supernotariado.gov.co/Portal/EstadoTramiteCiud/`;
      break;
    case 'P8.1':
      cuerpo = `La escritura pública del inmueble asociado a tu operación No. ${op} continúa en trámite de registro. El proceso ha demorado más del tiempo estimado; sin embargo, continuamos realizando seguimientos constantes. En cuanto tengamos el registro de la escritura te estaremos notificando.\n\nEste es el número de tu turno de registro: ${dato(c.escritura.turno, 'turno de registro')}.\n\nConsulta el estado de tu trámite desde aquí: https://estadotramiteciud.supernotariado.gov.co/Portal/EstadoTramiteCiud/`;
      break;
    case 'PF':
      cuerpo = `Buen día, equipo de la ${n.nombre ?? 'notaría'}:\n\nEl locatario ${c.locatario} informó que irá a la notaría a firmar la escritura de la operación No. ${op} (matrícula ${c.matricula}) el ${c.citaFirma ? c.citaFirma.fecha.split('-').reverse().join('-') : '[fecha]'}.${c.citaFirma?.historial.length ? ' Esta fecha reemplaza la informada antes.' : ''}\n\nAgradecemos tener en cuenta esta fecha para la toma de firmas.`;
      break;
    case 'PM': {
      const f = faltantesMercurio(c);
      cuerpo = `Buen día, Marbel y Michael:\n\nAl revisar en Mercurio la información de la operación No. ${op} (locatario ${c.locatario}, PRG ${c.prgs[c.prgs.length - 1]?.prg ?? ''}), no se encontraron los siguientes documentos:\n${f.map((d) => vineta(`Documento no encontrado en Mercurio: ${d.nombre}`)).join('\n')}\n\nLes agradecemos cargarlos en Mercurio o enviárnoslos a este correo para continuar con el trámite. Mientras tanto seguimos con la solicitud de documentos al cliente.`;
      break;
    }
    case 'P9':
      cuerpo = `Te contamos que la escritura pública registrada de tu operación No. ${op} ya está lista.\n\nPara reclamarla junto con el Certificado de Tradición y Libertad, llama al protocolista ${dato(n.protocolista, 'protocolista')} al número ${dato(n.telefonos, 'teléfono de la notaría')}. Es el encargado por parte de la ${dato(n.nombre, 'notaría')} de darte los pasos a seguir.\n\nAvísanos cuando los tengas en tus manos respondiendo este mensaje.\nNosotros nos encargaremos de notificar a Catastro sobre el cambio de propietario del inmueble.\nAhora que eres el nuevo dueño, tendrás derecho exclusivo de consultar el estado del trámite.`;
      break;
    case 'PLR1':
      cuerpo = `Te informamos que el banco no aprobó la validación en listas de control del adquiriente de tu operación No. ${op}.\n\nPara continuar, es necesario que el adquiriente ${c.adquiriente ?? ''} se comunique con el banco y gestione esta validación. Cuando tengamos una nueva respuesta del banco te estaremos informando.`;
      break;
    case 'PLR2':
      cuerpo = `Te informamos que el banco, de manera definitiva, no aprobó la validación en listas de control del adquiriente de tu operación No. ${op}.\n\nPara continuar con la transferencia es necesario que nos indiques un nuevo adquiriente y nos envíes sus documentos y el formato diligenciado.\n\n${NOTA_VIGENCIA}`;
      break;
  }
  const esNotaria = A_NOTARIA.includes(id);
  if (!esNotaria && id !== 'PM' && id !== 'P1' && id !== 'P5') cuerpo += `\n\n${TEXTO_PORTAL_CORTO}`;
  const fir = copias.firma;
  const pie = `${id === 'P9' ? `\n\nQueremos conocer tu experiencia. Comparte tu opinión en esta encuesta: ${ENCUESTA_CX_URL}\nAl abrirla, selecciona Leasing Inmuebles.\n` : ''}\n\n¿En qué momento del proceso estás?\n${momento(etapaBizagi(c.actividadId) ?? '', ETAPAS_BIZAGI)}\n\nSi tienes alguna duda, estaremos para ayudarte.\nCorreo: ${CONTACTO_GPA.correo}\nCelular: ${CONTACTO_GPA.celular}\nHorario de atención: ${CONTACTO_GPA.horario}\n\nCordialmente,\n\n${fir ? [fir.nombre, fir.cargo, fir.correo].filter(Boolean).join('\n') : 'Equipo Finalizaciones Inmuebles'}\nGómez Pineda Abogados\n${SEDES}\n\n${AVISO_LEGAL}`;
  // Destinatarios: el cliente (todos sus correos registrados); en la solicitud de documentos también el comercial
  // del banco. Siempre con copia al grupo de finalizaciones. El aviso de Mercurio va a Marbel y Michael (banco).
  let para = c.contactos.map((x) => x.correo.trim()).filter((correo) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo));
  if (esNotaria) { para = n.correo ? [n.correo] : []; if (!para.length) faltan.push('correo de la notaría'); }
  else if (id === 'PM') { para = DESTINATARIOS_MERCURIO.map((x) => x.correo).filter(Boolean); if (!para.length) faltan.push('correos de Marbel y Michael'); }
  else { if (!para.length) faltan.push('correo del locatario'); if (['P1', 'P2', 'P4'].includes(id)) para = [...para, ...(copias.comercial ?? []).filter(Boolean)]; }
  const nov = pend.filter(({ d }) => d);
  const tipificados = id === 'P4' && c.docsIncompletos?.length ? tiposDelCaso(c).filter((t) => c.docsIncompletos!.includes(t.id)).map((t) => ({ t, d: ultimoDoc(c, t.id) })) : null;
  const versiones = VERSIONES_PLANTILLA[id];
  const version = versionPlantilla(id);
  const valores: Record<string, string | string[]> = {
    MATRICULAS: [...new Set(copias.matriculas?.length ? copias.matriculas : [c.matricula])].join(', '),
    VALOR: c.opcionCompra ? c.opcionCompra.toLocaleString('es-CO') : '', NEGOCIACION: (c.escritura.valorNegociacionPrivada ?? 0).toLocaleString('es-CO'), ADQUIRIENTE: c.adquiriente ?? '',
    CONTACTO_CLIENTE: c.contactos.map((x) => [x.nombre, x.telefono || x.telefonoFijo].filter(Boolean).join(' ')).filter(Boolean).join(' // '),
    FECHA_ENVIO: c.hitos.envioMinutaNotaria?.split('-').reverse().join('-') ?? '', OBSERVACION: copias.observacion ?? '',
    APOYO_PAZ: c.escritura.notariaApoyaPazSalvos ? '\nPaz y salvos de los inmuebles: por favor nos ayudas con los paz y salvos.' : '',
    OP: op, LOCATARIO: c.locatario, MATRICULA: c.matricula, PRG: c.prgs[c.prgs.length - 1]?.prg ?? '',
    NOTARIA: n.nombre ?? '', PROTOCOLISTA: n.protocolista ?? '', TEL: n.telefonos ?? '', DIR: n.direccion ?? '', CORREO_NOT: n.correo ?? '',
    NUM_ESCRITURA: c.escritura.numeroEscritura ?? '', FECHA_ESCRITURA: c.escritura.fechaEscritura?.split('-').reverse().join('-') ?? '', ORIP: c.escritura.orip ?? '',
    FECHA_FIRMA: c.citaFirma?.fecha.split('-').reverse().join('-') ?? '',
    TURNO: c.escritura.turno ?? '', DIAS: '30', ANALISTA: fir?.nombre ?? '',
    LISTA: copias.anexos ? copias.anexos.map((a, i) => `${i + 1}. ${a}`).join('\n') : id === 'PM' ? faltantesMercurio(c).map((d) => `Documento no encontrado en Mercurio: ${d.nombre}`) : (tipificados ?? (nov.length ? nov : pend)).map(({ t, d }) => `${t.nombre}${d?.observacion ? ` (${d.observacion})` : d ? '' : ' (no recibido)'}`),
    CORREOS: [CONTACTO_GPA.correo, ...(fir?.correo ? [fir.correo] : [])],
    FIRMA_NOMBRE: fir?.nombre ?? 'Equipo Finalizaciones Inmuebles', FIRMA_CARGO: fir?.cargo ?? '', FIRMA_CORREO: fir?.correo ?? '',
  };
  // Los campos de una plantilla editada se llenan con el caso; el que esté vacío queda marcado y se avisa.
  // Un nombre que termina en punto (S.A.S.) no debe dejar doble punto en la frase.
  const llenar = (t: string) => llenarBase(t).replace(/(?<!\.)\.\.(?!\.)/g, '.');
  const llenarBase = (t: string) => t.replace(/\{\{(\w+)\}\}/g, (_, k: string) => {
    if (k === 'FIRMA' || k.startsWith('IMG_') || k === 'APOYO_PAZ') return k === 'APOYO_PAZ' ? String(valores.APOYO_PAZ ?? '') : '';
    const v = valores[k];
    if (Array.isArray(v)) return v.map(vineta).join('\n');
    if (v?.trim()) return v;
    const nombre = CAMPOS_PLANTILLA.find((x) => x.campo === k)?.nombre ?? k.toLowerCase();
    faltan.push(nombre);
    return `[${nombre}]`;
  });
  if (versiones?.length) valores.V = String(versiones.length);
  const firmaNotaria = `\n\nCordialmente,\n\n${fir ? [fir.nombre, fir.cargo, fir.correo].filter(Boolean).join('\n') : 'Equipo Finalizaciones Inmuebles'}\nGómez Pineda Abogados`;
  if (version?.texto) cuerpo = llenar(version.texto);
  else if (esNotaria && MOLDE_TEXTO[id]) cuerpo = llenar(MOLDE_TEXTO[id]!);
  else if (version?.html) cuerpo = llenar(version.html.replace(/<(style|head)[\s\S]*?<\/\1>/gi, '').replace(/<\/(p|div|tr|li)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim());
  return { plantilla: id, asunto: llenar(version?.asunto ?? moldeAsunto(id)), para: [...new Set(para)], cc: id === 'PN1' || id === 'PN2' ? [...new Set([CONTACTO_GPA.correo, ...c.contactos.map((x) => x.correo.trim()).filter(Boolean), ...(copias.comercial ?? []).filter(Boolean)])] : [CONTACTO_GPA.correo], cuerpo: id === 'PM' || id === 'PF' ? cuerpo : esNotaria ? cuerpo + firmaNotaria : version?.html ? cuerpo : cuerpo + pie, adjuntos, faltan: [...new Set(faltan)], valores };
};

/** ¿Ya se envió esta plantilla al caso? (para elegir notificación inicial o recordatorio) */
export const yaEnviada = (c: Caso, id: IdPlantilla) => c.gestiones.some((g) => g.notificacion?.plantilla === id);

/** Plantilla sugerida para «Pedir documentos»: la inicial si no se ha enviado; con novedad si hay rechazos; si no, recordatorio. */
export const plantillaPedirDocumentos = (c: Caso): IdPlantilla => {
  if (!yaEnviada(c, 'P1')) return 'P1';
  return documentosPendientes(c).some(({ d }) => d) ? 'P4' : 'P2';
};

export const nombreActividad = (id: string) => ACT[id]?.nombre ?? id;

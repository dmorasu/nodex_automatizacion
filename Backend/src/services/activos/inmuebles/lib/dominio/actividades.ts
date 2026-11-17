import { TIEMPOS } from './parametros';
import type { Actividad, Caso, Etapa, FlujoAsignacion, Responsable } from './tipos';

export const FLUJOS_ASIGNACION: FlujoAsignacion[] = ['Cancelados día a día', 'Casos Especiales'];
export const flujoDe = (c: Pick<Caso, 'flujoAsignacion'>): FlujoAsignacion => c.flujoAsignacion ?? FLUJOS_ASIGNACION[0];

/**
 * Catálogo de actividades. Reproduce las fórmulas de la base OP-F-INM 08:
 *  - ETAPA (columna AF), ACTIVIDAD ACTUAL BANCO (AH), RESPONSABLE (AL), ANALISTA (C)
 *  - FECHA PRÓXIMA GESTIÓN GPA (AR): días hábiles de seguimiento por actividad
 *  - ANS por actividad del anexo operativo del 17/06/2025
 * En producción vive en una tabla editable por el coordinador.
 */
const TODAS: Actividad[] = [
  { id: 'contacto-inicial', orden: 1, nombre: 'Contacto inicial', etapa: 'CONTACTO CON EL LOCATARIO', actividadBanco: 'PENDIENTE - PRIMER CONTACTO', responsable: 'GPA', grupo: 'CONTACTO', seguimiento: 1, ansDias: 2, hitosAlEntrar: [], hitosAlSalir: ['notificacionInicial'], pasoPortal: 1 },
  { id: 'segundo-contacto', orden: 2, nombre: 'Segundo Contacto', etapa: 'CONTACTO CON EL LOCATARIO', actividadBanco: 'PENDIENTE - SEGUNDO CONTACTO', responsable: 'GPA', grupo: 'CONTACTO', seguimiento: 5, ansDias: 5, hitosAlEntrar: ['segundaNotificacion'], hitosAlSalir: [], pasoPortal: 1 },
  { id: 'contacto-no-efectivo', orden: 3, nombre: 'Seguimiento Contacto No efectivo', etapa: 'CONTACTO CON EL LOCATARIO', actividadBanco: 'PENDIENTE - CONTACTO NO EFECTIVO', responsable: 'GPA', grupo: 'CONTACTO', seguimiento: 5, ansDias: 5, hitosAlEntrar: [], hitosAlSalir: [], pasoPortal: 1 },
  { id: 'ilocalizado', orden: 4, nombre: 'Locatario Ilocalizado', etapa: 'CONTACTO CON EL LOCATARIO', actividadBanco: 'PENDIENTE - ILOCALIZADO', responsable: 'GPA', grupo: 'CONTACTO', seguimiento: 5, ansDias: null, hitosAlEntrar: ['notifBancoContactabilidad'], hitosAlSalir: [], pasoPortal: 1 },
  { id: 'contacto-ok', orden: 5, nombre: 'Contacto Ok Pte Envío Docs', etapa: 'CONTACTO CON EL LOCATARIO', actividadBanco: 'PENDIENTE - CONTACTO OK PTE ENVÍO DOCS', responsable: 'LOCATARIO', grupo: 'CONTACTO', seguimiento: 5, ansDias: 5, hitosAlEntrar: ['contactoEfectivo'], hitosAlSalir: [], pasoPortal: 1, habilita: ['tercero'] },
  { id: 'escalado-banco', orden: 6, nombre: 'Escalado al banco', etapa: 'CONTACTO CON EL LOCATARIO', actividadBanco: 'PENDIENTE - SEGUNDO CONTACTO', responsable: 'BANCO', grupo: 'CONTACTO', seguimiento: 5, ansDias: null, hitosAlEntrar: ['notifBancoContactabilidad'], hitosAlSalir: [], pasoPortal: 1 },
  { id: 'docs-incompletos', orden: 7, nombre: 'Documentos Incompletos', etapa: 'CONTACTO CON EL LOCATARIO', actividadBanco: 'PENDIENTE - DOCUMENTOS INCOMPLETOS', responsable: 'LOCATARIO', grupo: 'CONTACTO', seguimiento: 5, ansDias: null, hitosAlEntrar: [], hitosAlSalir: [], pasoPortal: 2, habilita: ['tercero'] },
  { id: 'validacion-documentos', orden: 8, nombre: 'Validación de documentos', etapa: 'CONTACTO CON EL LOCATARIO', actividadBanco: 'DOCS COMPLETOS PDTE POR REVISIÓN', responsable: 'GPA', grupo: 'JURIDICO', seguimiento: 1, ansDias: 1, hitosAlEntrar: ['finEntregaDocs'], hitosAlSalir: ['finValidacionDocs'], pasoPortal: 2, habilita: ['tercero'] },
  { id: 'listas-control', orden: 9, nombre: 'Validación Listas De Control', etapa: 'CONTACTO CON EL LOCATARIO', actividadBanco: 'VALIDACIÓN LISTAS DE CONTROL', responsable: 'BANCO', grupo: 'CONTACTO', seguimiento: 1, ansDias: 1, hitosAlEntrar: [], hitosAlSalir: ['entregaListas'], pasoPortal: 2, habilita: ['tercero'] },
  { id: 'elaboracion-minuta', orden: 11, nombre: 'Elaboración minuta y envío a notaría', etapa: 'ESCRITURACIÓN', actividadBanco: 'GENERACIÓN Y CERTIFICACIÓN DE MINUTA DE ESCRITURA', responsable: 'GPA', grupo: 'JURIDICO', seguimiento: 2, ansDias: 2, hitosAlEntrar: [], hitosAlSalir: ['finElaboracionMinuta', 'envioMinutaNotaria'], pasoPortal: 3, habilita: ['tercero', 'escritura'] },
  { id: 'validacion-juridica', orden: 12, nombre: 'Validación Jurídica', etapa: 'ESCRITURACIÓN', actividadBanco: 'GENERACIÓN Y CERTIFICACIÓN DE MINUTA DE ESCRITURA', responsable: 'BANCO', grupo: 'JURIDICO', seguimiento: 5, ansDias: null, hitosAlEntrar: [], hitosAlSalir: [], pasoPortal: 3, habilita: ['tercero', 'escritura'] },
  { id: 'seguimiento-entrega-minuta', orden: 13, nombre: 'Seguimiento entrega minuta', etapa: 'ESCRITURACIÓN', actividadBanco: 'GENERACIÓN Y CERTIFICACIÓN DE MINUTA DE ESCRITURA', responsable: 'NOTARIA', grupo: 'ESCRITURACION', seguimiento: 3, ansDias: null, hitosAlEntrar: [], hitosAlSalir: [], pasoPortal: 3, habilita: ['tercero', 'escritura'] },
  { id: 'actualizacion-docs', orden: 14, nombre: 'Seguimiento entrega minuta - Actualización Docs y/o Paz y Salvos', etapa: 'ESCRITURACIÓN', actividadBanco: 'GENERACIÓN Y CERTIFICACIÓN DE MINUTA DE ESCRITURA', responsable: 'GPA', grupo: 'CONTACTO', seguimiento: 5, ansDias: null, hitosAlEntrar: [], hitosAlSalir: [], pasoPortal: 3, habilita: ['tercero', 'escritura'] },
  { id: 'primer-vobo', orden: 15, nombre: 'Primer Visto Bueno Minuta', etapa: 'ESCRITURACIÓN', actividadBanco: 'GENERACIÓN Y CERTIFICACIÓN DE MINUTA DE ESCRITURA', responsable: 'GPA', grupo: 'JURIDICO', seguimiento: 1, ansDias: 1, hitosAlEntrar: ['finEntregaMinutaNotaria'], hitosAlSalir: ['finVoboMinuta'], pasoPortal: 3, habilita: ['tercero', 'escritura'] },
  { id: 'coordinacion-firmas', orden: 16, nombre: 'Coordinación para firmas de locatario', etapa: 'ESCRITURACIÓN', actividadBanco: 'GENERACIÓN Y CERTIFICACIÓN DE MINUTA DE ESCRITURA', responsable: 'GPA', grupo: 'ESCRITURACION', seguimiento: 1, ansDias: 1, hitosAlEntrar: [], hitosAlSalir: [], pasoPortal: 3, habilita: ['tercero', 'escritura'] },
  { id: 'firma-locatario', orden: 17, nombre: 'Seguimiento firma locatario', etapa: 'ESCRITURACIÓN', actividadBanco: 'GENERACIÓN Y CERTIFICACIÓN DE MINUTA DE ESCRITURA', responsable: 'LOCATARIO', grupo: 'ESCRITURACION', seguimiento: 5, ansDias: 5, hitosAlEntrar: [], hitosAlSalir: ['finFirmaLocatario'], pasoPortal: 3, habilita: ['tercero', 'escritura'] },
  { id: 'segundo-vobo', orden: 18, nombre: 'Segundo Visto Bueno EP', etapa: 'ESCRITURACIÓN', actividadBanco: 'GENERACIÓN Y CERTIFICACIÓN DE MINUTA DE ESCRITURA', responsable: 'GPA', grupo: 'JURIDICO', seguimiento: 1, ansDias: 1, hitosAlEntrar: [], hitosAlSalir: [], pasoPortal: 3, habilita: ['tercero', 'escritura'] },
  { id: 'firma-apoderado', orden: 19, nombre: 'Seguimiento firma apoderado y envío a notaría para protocolo', etapa: 'ESCRITURACIÓN', actividadBanco: 'GENERACIÓN Y CERTIFICACIÓN DE MINUTA DE ESCRITURA', responsable: 'GPA', grupo: 'ESCRITURACION', seguimiento: 3, ansDias: 3, hitosAlEntrar: [], hitosAlSalir: ['finFirmaBanco'], pasoPortal: 3, habilita: ['tercero', 'escritura'] },
  { id: 'legalizacion-notaria', orden: 20, nombre: 'Seguimiento firma y legalización de notaría', etapa: 'ESCRITURACIÓN', actividadBanco: 'GENERACIÓN Y CERTIFICACIÓN DE MINUTA DE ESCRITURA', responsable: 'NOTARIA', grupo: 'ESCRITURACION', seguimiento: 3, ansDias: 3, hitosAlEntrar: [], hitosAlSalir: ['finProtocolizacion'], pasoPortal: 3, habilita: ['tercero', 'escritura'] },
  { id: 'pago-rentas', orden: 21, nombre: 'Seguimiento Pago de Rentas y Registro', etapa: 'REGISTRO ESCRITURA', actividadBanco: 'TRÁMITE REGISTRO', responsable: 'NOTARIA', grupo: 'ESCRITURACION', seguimiento: 3, ansDias: null, hitosAlEntrar: [], hitosAlSalir: [], pasoPortal: 4, habilita: ['tercero', 'escritura', 'registro'] },
  // Flujograma, Registro: si la notaría no está en el sistema REL, GPA radica ante la ORIP.
  { id: 'radicacion-orip', orden: 21.5, nombre: 'Radicación ante ORIP (notaría sin REL)', etapa: 'REGISTRO ESCRITURA', actividadBanco: 'TRÁMITE REGISTRO', responsable: 'GPA', grupo: 'ESCRITURACION', seguimiento: 3, ansDias: null, hitosAlEntrar: [], hitosAlSalir: [], pasoPortal: 4, habilita: ['tercero', 'escritura', 'registro'] },
  { id: 'registro-ep', orden: 22, nombre: 'Seguimiento Registro EP', etapa: 'REGISTRO ESCRITURA', actividadBanco: 'TRÁMITE REGISTRO', responsable: 'REGISTRO', grupo: 'ESCRITURACION', seguimiento: 3, ansDias: 3, hitosAlEntrar: ['ingresoRegistro'], hitosAlSalir: [], pasoPortal: 4, habilita: ['tercero', 'escritura', 'registro'] },
  { id: 'novedades-registro', orden: 23, nombre: 'Novedades de registro', etapa: 'REGISTRO ESCRITURA', actividadBanco: 'TRÁMITE REGISTRO', responsable: 'GPA', grupo: 'JURIDICO', seguimiento: 3, ansDias: null, hitosAlEntrar: ['notifInadmision'], hitosAlSalir: ['finSubsanacion'], pasoPortal: 4, habilita: ['tercero', 'escritura', 'registro', 'correccion'] },
  { id: 'recuperacion-ep', orden: 24, nombre: 'Recuperación EP registrada', etapa: 'REGISTRO ESCRITURA', actividadBanco: 'TRÁMITE REGISTRO', responsable: 'GPA', grupo: 'ESCRITURACION', seguimiento: 3, ansDias: 1, hitosAlEntrar: ['finRegistro'], hitosAlSalir: ['notifClienteRegistro'], pasoPortal: 4, habilita: ['tercero', 'escritura', 'registro', 'correccion'] },
  { id: 'compra-ctl', orden: 25, nombre: 'Gestión compra CTL para Buen Registro', etapa: 'REGISTRO ESCRITURA', actividadBanco: 'TRÁMITE REGISTRO', responsable: 'GPA', grupo: 'ESCRITURACION', seguimiento: 1, ansDias: null, hitosAlEntrar: [], hitosAlSalir: [], pasoPortal: 4, habilita: ['tercero', 'escritura', 'registro', 'correccion'] },
  { id: 'buen-registro', orden: 26, nombre: 'Elaboración Buen Registro', etapa: 'CALIFICACIÓN CTL', actividadBanco: 'CALIFICACIÓN CTL', responsable: 'GPA', grupo: 'JURIDICO', seguimiento: 1, ansDias: 1, hitosAlEntrar: [], hitosAlSalir: ['envioBuenRegistro'], pasoPortal: 4, habilita: ['tercero', 'escritura', 'registro', 'correccion'] },
  { id: 'doc-mutacion', orden: 27, nombre: 'Elaboración Doc para mutación catastral', etapa: 'MUTACIÓN CATASTRAL', actividadBanco: 'PTE RADICACIÓN MUTACIÓN CATASTRAL', responsable: 'GPA', grupo: 'JURIDICO', seguimiento: 1, ansDias: null, hitosAlEntrar: [], hitosAlSalir: [], pasoPortal: 5, habilita: ['tercero', 'escritura', 'registro', 'correccion', 'catastro'] },
  // Cuando la notaría no puede ingresar la escritura a registro, un corresponsal la ingresa y entrega la boleta (Torre de Control, 4-nov).
  { id: 'programacion-funcionario', orden: 21.6, nombre: 'Programación funcionario para ingreso a registro', etapa: 'REGISTRO ESCRITURA', actividadBanco: 'TRÁMITE REGISTRO', responsable: 'GPA', grupo: 'ESCRITURACION', seguimiento: 3, ansDias: null, hitosAlEntrar: [], hitosAlSalir: [], pasoPortal: 4, habilita: ['tercero', 'escritura', 'registro'] },
  // ANS: 5 días hábiles desde el buen registro (anexo operativo; confirmado por Torre de Control 28-oct).
  { id: 'pendiente-radicacion', orden: 28, nombre: 'Pendiente Radicación Mutación Catastral', etapa: 'MUTACIÓN CATASTRAL', actividadBanco: 'PTE RADICACIÓN MUTACIÓN CATASTRAL', responsable: 'GPA', grupo: 'CATASTRO', seguimiento: 1, ansDias: 5, hitosAlEntrar: [], hitosAlSalir: [], pasoPortal: 5, habilita: ['tercero', 'escritura', 'registro', 'correccion', 'catastro'] },
  { id: 'mutacion-radicada', orden: 29, nombre: 'Mutación Catastral Radicada', etapa: 'MUTACIÓN CATASTRAL', actividadBanco: 'MUTACIÓN CATASTRAL RADICADA', responsable: 'CATASTRO', grupo: 'CATASTRO', seguimiento: 30, ansDias: null, hitosAlEntrar: ['solicitudMutacion'], hitosAlSalir: [], pasoPortal: 6, habilita: ['tercero', 'escritura', 'registro', 'correccion', 'catastro'] },
  // Se entrega al locatario cuando se radica la mutación catastral (no confundir con Transferencia a tercero).
  { id: 'autorizacion-propietario', orden: 30, nombre: 'Entrega Autorización Cambio Propietario', etapa: 'MUTACIÓN CATASTRAL', actividadBanco: 'MUTACIÓN CATASTRAL RADICADA', responsable: 'GPA', grupo: 'CATASTRO', seguimiento: 5, ansDias: null, hitosAlEntrar: [], hitosAlSalir: [], pasoPortal: 6, habilita: ['tercero', 'escritura', 'registro', 'correccion', 'catastro'] },
  { id: 'mutacion-finalizada', orden: 31, nombre: 'Mutación Catastral Finalizada', etapa: 'MUTACIÓN CATASTRAL', actividadBanco: 'MUTACIÓN CATASTRAL FINALIZADA', responsable: 'CATASTRO', grupo: null, seguimiento: null, ansDias: null, hitosAlEntrar: ['finMutacion'], hitosAlSalir: [], pasoPortal: 6, habilita: ['tercero', 'escritura', 'registro', 'correccion', 'catastro'] },
  // Escalado al banco es global (Torre de Control, 3-nov): una por etapa para que el caso no cambie de etapa al escalarse.
  { id: 'escalado-banco-escrituracion', orden: 20.5, nombre: 'Escalado al banco', etapa: 'ESCRITURACIÓN', actividadBanco: 'GENERACIÓN Y CERTIFICACIÓN DE MINUTA DE ESCRITURA', responsable: 'BANCO', grupo: 'ESCRITURACION', seguimiento: 5, ansDias: null, hitosAlEntrar: [], hitosAlSalir: [], pasoPortal: 3, habilita: ['tercero', 'escritura'] },
  { id: 'escalado-banco-registro', orden: 25.5, nombre: 'Escalado al banco', etapa: 'REGISTRO ESCRITURA', actividadBanco: 'TRÁMITE REGISTRO', responsable: 'BANCO', grupo: 'ESCRITURACION', seguimiento: 5, ansDias: null, hitosAlEntrar: [], hitosAlSalir: [], pasoPortal: 4, habilita: ['tercero', 'escritura', 'registro'] },
  { id: 'escalado-banco-ctl', orden: 26.5, nombre: 'Escalado al banco', etapa: 'CALIFICACIÓN CTL', actividadBanco: 'CALIFICACIÓN CTL', responsable: 'BANCO', grupo: 'JURIDICO', seguimiento: 5, ansDias: null, hitosAlEntrar: [], hitosAlSalir: [], pasoPortal: 4, habilita: ['tercero', 'escritura', 'registro', 'correccion'] },
  { id: 'escalado-banco-mutacion', orden: 30.5, nombre: 'Escalado al banco', etapa: 'MUTACIÓN CATASTRAL', actividadBanco: 'PTE RADICACIÓN MUTACIÓN CATASTRAL', responsable: 'BANCO', grupo: 'CATASTRO', seguimiento: 5, ansDias: null, hitosAlEntrar: [], hitosAlSalir: [], pasoPortal: 5, habilita: ['tercero', 'escritura', 'registro', 'correccion', 'catastro'] },
];

/**
 * Actividades retiradas por Operaciones (4-nov-2026): ya no aparecen en flujos, filtros ni listas. Se conservan solo
 * para leer la historia de los casos; un caso que venga en una de ellas pasa a su equivalente.
 */
export const EQUIVALENTE_RETIRADA: Record<string, string> = { 'autorizacion-propietario': 'mutacion-radicada', 'compra-ctl': 'buen-registro', 'doc-mutacion': 'pendiente-radicacion', 'radicacion-orip': 'programacion-funcionario' };
export const ACTIVIDADES: Actividad[] = TODAS.filter((a) => !EQUIVALENTE_RETIRADA[a.id]);

export const esEscalado = (id: string | null | undefined) => !!id && id.startsWith('escalado-banco');
/** La actividad de escalado de la etapa en la que está el caso. */
export const escaladoDeEtapa = (actividadId: string) => ACTIVIDADES.find((a) => esEscalado(a.id) && a.etapa === ACTIVIDADES.find((x) => x.id === actividadId)?.etapa)?.id ?? 'escalado-banco';

export const ACT = Object.fromEntries(TODAS.map((a) => [a.id, a])) as Record<string, Actividad>;

export const ETAPAS: Etapa[] = ['CONTACTO CON EL LOCATARIO', 'ESCRITURACIÓN', 'REGISTRO ESCRITURA', 'CALIFICACIÓN CTL', 'MUTACIÓN CATASTRAL'];

export const ETAPA_CORTA: Record<Etapa, string> = {
  'CONTACTO CON EL LOCATARIO': 'Contacto',
  'ESCRITURACIÓN': 'Escrituración',
  'REGISTRO ESCRITURA': 'Registro',
  'CALIFICACIÓN CTL': 'Calificación CTL',
  'MUTACIÓN CATASTRAL': 'Mutación',
};

export const RESPONSABLES: Responsable[] = ['GPA', 'LOCATARIO', 'BANCO', 'NOTARIA', 'REGISTRO', 'CATASTRO'];

export const RESPONSABLE_NOMBRE: Record<Responsable, string> = {
  GPA: 'GPA',
  LOCATARIO: 'Locatario',
  BANCO: 'Banco',
  NOTARIA: 'Notaría',
  REGISTRO: 'Registro',
  CATASTRO: 'Catastro',
};

/** Actividades desde las que se puede pasar a cada una (sugerencia de flujo; el analista puede elegir cualquier otra). */
export const SIGUIENTES: Record<string, string[]> = {
  'contacto-inicial': ['contacto-ok', 'segundo-contacto', 'ilocalizado', 'escalado-banco'],
  'segundo-contacto': ['contacto-ok', 'contacto-no-efectivo', 'ilocalizado', 'escalado-banco'],
  'contacto-no-efectivo': ['contacto-ok', 'escalado-banco', 'ilocalizado'],
  ilocalizado: ['contacto-ok', 'escalado-banco'],
  'contacto-ok': ['validacion-documentos', 'docs-incompletos', 'escalado-banco', 'ilocalizado'],
  'escalado-banco': ['contacto-inicial', 'segundo-contacto', 'contacto-ok', 'docs-incompletos', 'validacion-documentos'],
  'docs-incompletos': ['validacion-documentos', 'contacto-ok', 'escalado-banco'],
  'validacion-documentos': ['elaboracion-minuta', 'listas-control', 'docs-incompletos', 'escalado-banco'],
  'listas-control': ['elaboracion-minuta', 'contacto-ok', 'escalado-banco'],
  'elaboracion-minuta': ['seguimiento-entrega-minuta', 'validacion-juridica'],
  'validacion-juridica': ['seguimiento-entrega-minuta'],
  'seguimiento-entrega-minuta': ['primer-vobo', 'actualizacion-docs'],
  'actualizacion-docs': ['seguimiento-entrega-minuta', 'primer-vobo'],
  'primer-vobo': ['coordinacion-firmas', 'seguimiento-entrega-minuta'],
  'coordinacion-firmas': ['firma-locatario'],
  'firma-locatario': ['segundo-vobo'],
  'segundo-vobo': ['firma-apoderado'],
  'firma-apoderado': ['legalizacion-notaria'],
  'legalizacion-notaria': ['pago-rentas'],
  'pago-rentas': ['registro-ep', 'programacion-funcionario'],
  'registro-ep': ['recuperacion-ep', 'novedades-registro'],
  'novedades-registro': ['registro-ep', 'recuperacion-ep'],
  'recuperacion-ep': ['buen-registro'],
  'buen-registro': ['pendiente-radicacion'],
  'programacion-funcionario': ['registro-ep'],
  'pendiente-radicacion': ['mutacion-radicada'],
  'mutacion-radicada': ['mutacion-finalizada'],
  'mutacion-finalizada': [],
};
// Desde cualquier actividad se puede escalar al banco sin salir de la etapa.
for (const a of ACTIVIDADES) {
  if (esEscalado(a.id) || a.id === 'mutacion-finalizada' || !SIGUIENTES[a.id]) continue;
  const e = escaladoDeEtapa(a.id);
  if (!SIGUIENTES[a.id].includes(e)) SIGUIENTES[a.id].push(e);
}

/**
 * Actividades a las que se puede pasar un caso desde la actual (decisión 28-oct):
 * las de su misma etapa + la(s) actividad(es) que lo pasan a la etapa siguiente.
 * En contacto, la puerta solo se abre desde la validación: tras el contacto queda la espera y revisión de documentos.
 * Las de etapas posteriores o anteriores solo las ve la coordinación (corrección de errores).
 */
export const actividadesPermitidas = (actividadId: string): { etapa: string[]; siguienteEtapa: string[] } => {
  const etapa = ACT[actividadId]?.etapa;
  const deEtapa = ACTIVIDADES.filter((a) => a.etapa === etapa);
  const iEtapa = ETAPAS.indexOf(etapa);
  const puertas = new Set<string>();
  for (const a of iEtapa === 0 ? deEtapa.filter((x) => x.id === actividadId) : deEtapa) for (const s of SIGUIENTES[a.id] ?? []) if (ETAPAS.indexOf(ACT[s].etapa) === iEtapa + 1) puertas.add(s);
  const rutas = SIGUIENTES[actividadId];
  const mismas = deEtapa.filter((a) => a.id !== actividadId && (!rutas || rutas.includes(a.id))).map((a) => a.id);
  return { etapa: mismas, siguienteEtapa: [...puertas].sort((x, y) => ACT[x].orden - ACT[y].orden) };
};

/**
 * Etapa de Bizagi (cómo la ve el banco) según la actividad actual del locatario. Tabla de correlación de
 * Torre de Control (28-oct): se calcula sola y aparece en vistas, tableros, filtros e informes.
 */
export const ETAPAS_BIZAGI = ['Solicitud de documentos', 'Generación y certificación de minuta', 'Seguimiento firma locatario', 'Escritura pública registrada', 'Mutación catastral'] as const;
export type EtapaBizagi = (typeof ETAPAS_BIZAGI)[number];
const BIZAGI_POR_ACTIVIDAD: Record<string, EtapaBizagi> = {
  'contacto-inicial': 'Solicitud de documentos', 'segundo-contacto': 'Solicitud de documentos', 'contacto-no-efectivo': 'Solicitud de documentos', ilocalizado: 'Solicitud de documentos',
  'contacto-ok': 'Solicitud de documentos', 'escalado-banco': 'Solicitud de documentos', 'escalado-banco-escrituracion': 'Generación y certificación de minuta', 'escalado-banco-registro': 'Escritura pública registrada', 'escalado-banco-ctl': 'Escritura pública registrada', 'escalado-banco-mutacion': 'Mutación catastral', 'radicacion-orip': 'Seguimiento firma locatario', 'programacion-funcionario': 'Seguimiento firma locatario', 'docs-incompletos': 'Solicitud de documentos', 'validacion-documentos': 'Solicitud de documentos', 'listas-control': 'Solicitud de documentos',
  'elaboracion-minuta': 'Generación y certificación de minuta', 'validacion-juridica': 'Generación y certificación de minuta', 'seguimiento-entrega-minuta': 'Generación y certificación de minuta',
  'actualizacion-docs': 'Generación y certificación de minuta', 'primer-vobo': 'Generación y certificación de minuta',
  'coordinacion-firmas': 'Seguimiento firma locatario', 'firma-locatario': 'Seguimiento firma locatario', 'segundo-vobo': 'Seguimiento firma locatario', 'firma-apoderado': 'Seguimiento firma locatario',
  'legalizacion-notaria': 'Seguimiento firma locatario', 'pago-rentas': 'Seguimiento firma locatario',
  'registro-ep': 'Escritura pública registrada', 'recuperacion-ep': 'Escritura pública registrada', 'novedades-registro': 'Escritura pública registrada', 'compra-ctl': 'Escritura pública registrada', 'buen-registro': 'Escritura pública registrada',
  'autorizacion-propietario': 'Mutación catastral', 'doc-mutacion': 'Mutación catastral', 'pendiente-radicacion': 'Mutación catastral', 'mutacion-radicada': 'Mutación catastral', 'mutacion-finalizada': 'Mutación catastral',
};
export const etapaBizagi = (actividadId: string): EtapaBizagi => BIZAGI_POR_ACTIVIDAD[actividadId] ?? 'Solicitud de documentos';
/** La coordinación cambia la etapa de Bizagi de una actividad; si escribe una etapa nueva, queda en la lista. */
export const fijarEtapaBizagi = (actividadId: string, etapa: string) => {
  if (!(ETAPAS_BIZAGI as readonly string[]).includes(etapa)) (ETAPAS_BIZAGI as unknown as string[]).push(etapa);
  BIZAGI_POR_ACTIVIDAD[actividadId] = etapa as EtapaBizagi;
};

export const PASO_POR_ETAPA: Record<Etapa, Actividad['pasoPortal']> = { 'CONTACTO CON EL LOCATARIO': 1, 'ESCRITURACIÓN': 3, 'REGISTRO ESCRITURA': 4, 'CALIFICACIÓN CTL': 4, 'MUTACIÓN CATASTRAL': 5 };
/** Deja la actividad disponible como paso desde y hacia las demás de su etapa. */
export const conectarActividad = (id: string, despuesDe?: string) => {
  const a = ACT[id];
  const hermanas = ACTIVIDADES.filter((x) => x.etapa === a.etapa && x.id !== id && x.id !== 'mutacion-finalizada');
  for (const h of hermanas) if (SIGUIENTES[h.id] && !SIGUIENTES[h.id].includes(id)) SIGUIENTES[h.id].push(id);
  SIGUIENTES[id] = [...new Set([...(despuesDe ? SIGUIENTES[despuesDe] ?? [] : []).filter((s) => s !== id), ...hermanas.map((h) => h.id)])];
};
/** Actividad nueva de la tabla de asignaciones: va después de la indicada y la ve el locatario como revisión del equipo si no se escribe otro texto. */
export const agregarActividad = (a: Omit<Actividad, 'orden' | 'pasoPortal' | 'hitosAlEntrar' | 'hitosAlSalir' | 'habilita'>, despuesDe: string, bizagi: string) => {
  if (ACT[a.id]) return;
  const ordenados = [...ACTIVIDADES].sort((x, y) => x.orden - y.orden);
  const i = ordenados.findIndex((x) => x.id === despuesDe);
  const previa = ordenados[i] ?? ordenados[ordenados.length - 1];
  const orden = ordenados[i + 1] ? (previa.orden + ordenados[i + 1].orden) / 2 : previa.orden + 1;
  const nueva: Actividad = { ...a, orden, pasoPortal: PASO_POR_ETAPA[a.etapa], hitosAlEntrar: [], hitosAlSalir: [], habilita: previa.habilita };
  ACTIVIDADES.push(nueva);
  ACTIVIDADES.sort((x, y) => x.orden - y.orden);
  ACT[a.id] = nueva;
  conectarActividad(a.id, despuesDe);
  fijarEtapaBizagi(a.id, bizagi);
};
/** Solo para una actividad creada aquí y sin casos: se quita de la tabla y de los pasos. */
export const quitarActividad = (id: string) => {
  const i = ACTIVIDADES.findIndex((a) => a.id === id);
  if (i >= 0) ACTIVIDADES.splice(i, 1);
  delete ACT[id]; delete SIGUIENTES[id]; delete BIZAGI_POR_ACTIVIDAD[id]; delete GUIA[id];
  for (const k of Object.keys(SIGUIENTES)) SIGUIENTES[k] = SIGUIENTES[k].filter((s) => s !== id);
};

/** Pasos de la línea de tiempo del portal (mockup aprobado 2). */
export const PASOS_PORTAL = ['Entrega de documentos', 'Validación documental', 'Escrituración', 'Registro de escritura', 'Radicación de la mutación catastral', 'Finalización de la mutación catastral'];
/**
 * Tiempo aproximado que se le informa al cliente por paso: cifras fijas del Anexo Operativo; registro, ~15 (Torre de Control, 2-nov).
 * Los 5 días son la radicación de la mutación; lo que tarda la autoridad catastral en finalizarla es el último paso (Torre de Control, 3-nov).
 */
export const TIEMPO_PASO_PORTAL: (number | null)[] = [7, 1, 14, 15, 5, 90];
/** Unidad de cada paso. Los dos de la mutación salen de los mismos parámetros que el seguimiento interno (parametros.ts): un solo valor. */
export const UNIDAD_PASO_PORTAL = ['hábiles', 'hábiles', 'hábiles', 'hábiles', 'hábiles', 'calendario'];
export const tiempoPasoPortal = (i: number) => {
  const n = i === 4 ? TIEMPOS.ansRadicacion : i === 5 ? TIEMPOS.mutacion : TIEMPO_PASO_PORTAL[i];
  if (n == null) return null;
  const u = i === 5 ? TIEMPOS.unidadMutacion : UNIDAD_PASO_PORTAL[i];
  return u === 'hábiles' && n === 1 ? '~1 día hábil' : `~${n} días ${u}`;
};

/**
 * Actividades internas: el locatario no ve su nombre ni su explicación (Torre de Control, 3-nov).
 * En el portal aparecen con este texto; en el historial no aparecen, salvo el escalado.
 */
const REVISION_INTERNA = { nombre: 'Revisión de nuestro equipo', queSignifica: 'Nuestro equipo está revisando tu trámite para continuar.', queOcurre: 'Seguimos trabajando en tu trámite. No necesitas hacer nada por ahora.' };
const ACTIVIDADES_INTERNAS: Record<string, { nombre: string; queSignifica: string; queOcurre: string }> = {
  'autorizacion-propietario': REVISION_INTERNA, 'compra-ctl': REVISION_INTERNA, 'primer-vobo': REVISION_INTERNA, 'segundo-vobo': REVISION_INTERNA, 'novedades-registro': REVISION_INTERNA, 'doc-mutacion': REVISION_INTERNA,
  'listas-control': REVISION_INTERNA, 'validacion-juridica': REVISION_INTERNA, 'programacion-funcionario': REVISION_INTERNA, 'radicacion-orip': REVISION_INTERNA,
  ilocalizado: { nombre: 'Contacto contigo', queSignifica: 'No ha sido posible contactarte con los datos registrados.', queOcurre: 'Estamos intentando comunicarnos contigo. Si puedes, llámanos o carga tus documentos.' },
};
const ESCALADO_PORTAL = { nombre: 'Validación con el banco', queSignifica: 'Estamos validando información con el banco.', queOcurre: 'Te avisaremos si necesitamos algo de ti.' };
export const vistaInternaPortal = (actividadId: string) => (esEscalado(actividadId) ? ESCALADO_PORTAL : ACTIVIDADES_INTERNAS[actividadId] ?? null);

/**
 * Lo que el locatario ve de cada actividad en su historial. Sin entrada = no se muestra: ilocalizado, listas de control,
 * vistos buenos, validación jurídica, novedades de registro, compra de CTL, documento de mutación, autorización de cambio
 * de propietario, programación de funcionario y radicación ante ORIP.
 */
export const HISTORIAL_PORTAL: Record<string, string> = {
  'contacto-inicial': 'Te enviamos la solicitud de documentos.',
  'segundo-contacto': 'Te enviamos un recordatorio de los documentos.',
  'contacto-ok': 'Hablamos contigo: quedamos a la espera de tus documentos.',
  'docs-incompletos': 'Te pedimos completar o corregir documentos.',
  'validacion-documentos': 'Estamos validando tus documentos.',
  'elaboracion-minuta': 'Estamos elaborando tu minuta.',
  'seguimiento-entrega-minuta': 'Enviamos la minuta a la notaría.',
  'actualizacion-docs': 'Te pedimos actualizar documentos o paz y salvos.',
  'coordinacion-firmas': 'Estamos coordinando tu firma en la notaría.',
  'firma-locatario': 'Tu escritura está lista para tu firma.',
  'firma-apoderado': 'La escritura pasó a la firma de Bancolombia.',
  'legalizacion-notaria': 'La notaría está legalizando la escritura.',
  'pago-rentas': 'Se está gestionando el pago de rentas y registro.',
  'registro-ep': 'Tu escritura se radicó en registro.',
  'recuperacion-ep': 'Tu escritura quedó registrada; la estamos recuperando.',
  'buen-registro': 'Estamos revisando que la escritura haya quedado bien registrada.',
  'pendiente-radicacion': 'Vamos a radicar la mutación catastral.',
  'mutacion-radicada': 'Radicamos la mutación catastral.',
  'escalado-banco': 'Estamos validando información con el banco.',
  'escalado-banco-escrituracion': 'Estamos validando información con el banco.',
  'escalado-banco-registro': 'Estamos validando información con el banco.',
  'escalado-banco-ctl': 'Estamos validando información con el banco.',
  'escalado-banco-mutacion': 'Estamos validando información con el banco.',
  'mutacion-finalizada': 'La mutación catastral quedó finalizada.',
};

/** Guía del siguiente paso que la ficha muestra al analista según la actividad. */
export const GUIA: Record<string, string> = {
  'contacto-inicial': 'El correo inicial con la solicitud de documentos ya se envió al crear el caso. Llama al locatario dentro de 1 día hábil: confirma que lo recibió (incluida la carpeta de no deseados), explica cómo cargar los documentos y registra el resultado. Si acuerda fecha de entrega, pasa a Contacto OK; si no logras contacto, conserva el caso en seguimiento y usa la agenda de reintentos.',
  'segundo-contacto': 'Se envía el recordatorio de documentos (P2) al entrar a esta actividad. Llama ese mismo día y registra el resultado. Si acuerda entrega, pasa a Contacto OK; si no responde, mantén los reintentos en días y franjas distintas. Coordinación recibe alerta tras 3 intentos sin contacto efectivo; no marques automáticamente como ilocalizado.',
  'contacto-no-efectivo': 'Continúa la agenda de llamadas alternando días y franjas. Después de 3 intentos sin respuesta, coordinación revisa el caso y decide si escala al banco; el caso sigue visible en tu cola. Si teléfono inválido, correo rebotado o plazo solicitado mayor al permitido, escala para validación de datos o plazo.',
  ilocalizado: 'Clasifícalo así solo cuando la llamada o los seguimientos lo muestren, con su tipificación. Pide al banco (finainmu) datos de contacto actualizados y registra la respuesta.',
  'contacto-ok': 'Cada 5 días hábiles: llama y reenvía el recordatorio de entrega de documentos (P2). Haz seguimiento cada 5 días a la entrega de documentos. Pregunta si la transferencia es a un tercero.',
  'escalado-banco': 'Espera la respuesta del banco y registra la decisión.',
  'escalado-banco-escrituracion': 'Espera la respuesta del banco y registra la decisión.',
  'escalado-banco-registro': 'Espera la respuesta del banco y registra la decisión.',
  'escalado-banco-ctl': 'Espera la respuesta del banco y registra la decisión.',
  'escalado-banco-mutacion': 'Espera la respuesta del banco y registra la decisión.',
  'programacion-funcionario': 'La notaría no pudo ingresar la escritura: programa al corresponsal para que la ingrese a registro. Al recibir la boleta, cárgala con el turno y pasa a Seguimiento Registro EP.',
  'docs-incompletos': 'Envía al locatario la lista de documentos que marcó el abogado como faltantes.',
  'validacion-documentos': 'El abogado debe revisar el checklist en 1 día hábil. Si todo está completo, pasa a minuta (o a listas de control si hay tercero).',
  'listas-control': 'Marca cada paso de la validación del tercero: cargado a Bizagi, y el resultado de las listas (rechazado, definitivo o aprobado).',
  'elaboracion-minuta': 'Elabora la minuta con el formato del banco y envíala a la notaría en 2 días hábiles.',
  'seguimiento-entrega-minuta': 'Haz seguimiento a la notaría cada 3 días hasta recibir la minuta para visto bueno.',
  'primer-vobo': 'Revisa la minuta enviada por la notaría y da visto bueno en 1 día hábil.',
  'coordinacion-firmas': 'Coordina con el locatario la firma y el pago de gastos notariales.',
  'firma-locatario': 'Recuerda al locatario la firma pendiente cada 5 días hábiles.',
  'segundo-vobo': 'Revisión final de la escritura antes de la firma del apoderado.',
  'firma-apoderado': 'Lleva la escritura a firma del apoderado y envíala a protocolo (3 días hábiles).',
  'legalizacion-notaria': 'Haz seguimiento a la legalización en notaría cada 3 días.',
  'pago-rentas': 'Confirma el pago de rentas y registro con la notaría.',
  'registro-ep': 'Haz seguimiento al turno de registro; registra la boleta y la ORIP.',
  'novedades-registro': 'Atiende la inadmisión o corrección y registra las fechas de subsanación.',
  'recuperacion-ep': 'Notifica al locatario que la escritura quedó registrada (1 día hábil).',
  'compra-ctl': 'Compra el CTL actualizado para revisar la calificación.',
  'buen-registro': 'Revisa la escritura registrada y envía el formato de buen registro; queda en la carpeta del caso.',
  'doc-mutacion': 'Prepara los documentos para la mutación catastral.',
  'pendiente-radicacion': 'Radica la mutación catastral: el ANS de radicación se cuenta desde el buen registro. Al pasarla a radicada registra el número de radicado y carga el soporte.',
  'mutacion-radicada': 'Haz seguimiento hasta que catastro finalice. Lo que tarda catastro se mide aparte y no suma al ANS del banco; la ficha muestra cuántos días lleva.',
  'mutacion-finalizada': 'Trámite terminado.',
};

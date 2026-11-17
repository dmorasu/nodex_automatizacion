/**
 * Repositorio documental (decisión 28-oct): TODOS los documentos del proceso quedan en la plataforma.
 * Para cada tipo de documento se define en qué etapa y actividad se carga, quién lo carga, quién lo revisa,
 * con qué checklist (criterios) y antes de qué actividad debería estar (aviso al avanzar).
 * Fuente: listado de Bancolombia «¿Qué documentos se requieren para la transferencia del activo?» (etapa de contacto),
 * Anexo Operativo 17/06/2025 (escritura registrada y radicación de la mutación) y el flujo de actividades.
 * En producción es una tabla editable (TipoDocumento) y los archivos viven en SharePoint.
 */
import { ACT, ETAPAS } from './actividades';
import type { Caso, Documento, Etapa, Grupo, Usuario } from './tipos';

export type QuienCarga = Grupo | 'LOCATARIO';

export interface TipoDocumento {
  id: string;
  nombre: string;
  etapa: Etapa;
  /** Actividades en las que se espera cargar o usar el documento. */
  actividades: string[];
  /** Quién lo puede cargar (además de la coordinación). */
  carga: QuienCarga[];
  /** Equipo que lo revisa con el checklist (null = no requiere revisión, solo queda como soporte). */
  revisa: Grupo | null;
  obligatorio: boolean;
  /** Solo aplica cuando hay transferencia a tercero. */
  soloTercero?: boolean;
  /** Solo aplica cuando el locatario o el adquiriente es persona jurídica (NIT). */
  soloPersonaJuridica?: boolean;
  /** Vigencia que exige el banco (texto del listado de Bancolombia). */
  vigencia?: string;
  /** Avisar si se intenta pasar a estas actividades sin el documento cargado. */
  antesDe?: string[];
  /** Checklist de revisión: cada criterio se marca; si todos se cumplen, queda REVISADO. */
  criterios: string[];
  /** Agrupación en el repositorio único del caso. */
  grupoRepositorio?: 'BANCO' | 'LOCATARIO';
}

const C = 'CONTACTO CON EL LOCATARIO' as const, E = 'ESCRITURACIÓN' as const, R = 'REGISTRO ESCRITURA' as const, Q = 'CALIFICACIÓN CTL' as const, M = 'MUTACIÓN CATASTRAL' as const;
const DOCS_LOCATARIO = ['contacto-ok', 'docs-incompletos', 'validacion-documentos'];

export const TIPOS_DOCUMENTO: TipoDocumento[] = [
  // Soportes descargados por el analista desde Mercurio. Se guardan en la misma carpeta del caso.
  { id: 'mercurio-contrato', nombre: 'Contrato (puede haber más de uno)', vigencia: 'No especificada en el listado actual', etapa: C, actividades: ['contacto-inicial'], carga: ['CONTACTO'], revisa: null, obligatorio: true, criterios: [], grupoRepositorio: 'BANCO' },
  { id: 'mercurio-escritura', nombre: 'Escritura (puede haber más de una)', vigencia: 'No especificada en el listado actual', etapa: C, actividades: ['contacto-inicial'], carga: ['CONTACTO'], revisa: null, obligatorio: true, criterios: [], grupoRepositorio: 'BANCO' },
  { id: 'mercurio-anexo', nombre: 'Anexo de iniciación', vigencia: 'No especificada en el listado actual', etapa: C, actividades: ['contacto-inicial'], carga: ['CONTACTO'], revisa: null, obligatorio: true, criterios: [], grupoRepositorio: 'BANCO' },
  { id: 'mercurio-cesion', nombre: 'Cesión del contrato (solo cuando aplica)', vigencia: 'No especificada en el listado actual', etapa: C, actividades: ['contacto-inicial'], carga: ['CONTACTO'], revisa: null, obligatorio: false, criterios: [], grupoRepositorio: 'BANCO' },
  // 1. Contacto: documentos que pide Bancolombia para la transferencia del activo (listado oficial del banco).
  //    Los carga la analista o el locatario por el portal; los revisa la abogada con el checklist (incluye la vigencia).
  { id: 'formato-info-basica', nombre: 'Formato de información básica de la negociación diligenciado', vigencia: '30 días calendario', etapa: C, actividades: DOCS_LOCATARIO, carga: ['CONTACTO', 'LOCATARIO'], revisa: 'JURIDICO', obligatorio: true, antesDe: ['elaboracion-minuta'], criterios: ['Formato del banco completamente diligenciado', 'Firmado', 'Expedido hace máximo 30 días calendario'], grupoRepositorio: 'LOCATARIO' },
  { id: 'cedulas', nombre: 'Copia de cédulas de locatarios, adquirientes, representante legal y/o apoderado', etapa: C, actividades: DOCS_LOCATARIO, carga: ['CONTACTO', 'LOCATARIO'], revisa: 'JURIDICO', obligatorio: true, antesDe: ['elaboracion-minuta'], criterios: ['Legibles por ambas caras', 'Corresponden a todas las personas que firman'] },
  { id: 'instruccion-irrevocable', nombre: 'Formato de instrucción irrevocable (opción de compra a favor de un tercero)', vigencia: '30 días calendario', etapa: C, actividades: DOCS_LOCATARIO, carga: ['CONTACTO', 'LOCATARIO'], revisa: 'JURIDICO', obligatorio: true, soloTercero: true, antesDe: ['listas-control'], criterios: ['Firmado por el locatario y el comprador', 'Autenticado biométricamente ante notaría', 'Expedido hace máximo 30 días calendario'] },
  { id: 'ctl-transferencia', nombre: 'Certificado de tradición y libertad', vigencia: 'No mayor a 30 días', etapa: C, actividades: DOCS_LOCATARIO, carga: ['CONTACTO', 'LOCATARIO'], revisa: 'JURIDICO', obligatorio: true, antesDe: ['elaboracion-minuta'], criterios: ['Corresponde a la matrícula del caso', 'Expedido hace máximo 30 días'] },
  { id: 'escritura-adquisicion', nombre: 'Escritura de adquisición del inmueble', etapa: C, actividades: DOCS_LOCATARIO, carga: ['CONTACTO', 'LOCATARIO'], revisa: 'JURIDICO', obligatorio: true, antesDe: ['elaboracion-minuta'], criterios: ['Completa y legible', 'Corresponde al inmueble del caso'] },
  { id: 'paz-administracion', nombre: 'Paz y salvo de administración (o certificado de no constitución de personería jurídica si no es propiedad horizontal)', vigencia: 'Hasta el último día del mes en que se firma la escritura', etapa: C, actividades: DOCS_LOCATARIO, carga: ['CONTACTO', 'LOCATARIO'], revisa: 'JURIDICO', obligatorio: true, antesDe: ['segundo-vobo'], criterios: ['Incluye todos los predios de la negociación (apartamento, garaje…)', 'Vigente para el mes de la firma'] },
  { id: 'paz-predial', nombre: 'Paz y salvo predial unificado', vigencia: 'Año en curso', etapa: C, actividades: DOCS_LOCATARIO, carga: ['CONTACTO', 'LOCATARIO'], revisa: 'JURIDICO', obligatorio: true, antesDe: ['segundo-vobo'], criterios: ['Corresponde al predio', 'Del año en curso', 'Sin saldo pendiente (en Bogotá: factura con soporte de pago)'] },
  { id: 'paz-valorizacion', nombre: 'Paz y salvo de valorización (o certificado de no valorización)', vigencia: '90 días calendario', etapa: C, actividades: DOCS_LOCATARIO, carga: ['CONTACTO', 'LOCATARIO'], revisa: 'JURIDICO', obligatorio: true, antesDe: ['elaboracion-minuta'], criterios: ['Corresponde al predio', 'Expedido hace máximo 90 días calendario'] },
  { id: 'paz-valorizacion-dptal', nombre: 'Paz y salvo de valorización departamental (si el municipio está gravado)', vigencia: 'Año en curso', etapa: C, actividades: DOCS_LOCATARIO, carga: ['CONTACTO', 'LOCATARIO'], revisa: 'JURIDICO', obligatorio: false, criterios: ['Corresponde al predio', 'Del año en curso'] },
  { id: 'camara-comercio', nombre: 'Certificado de cámara de comercio del locatario y del adquiriente (persona jurídica)', vigencia: 'No mayor a 30 días', etapa: C, actividades: DOCS_LOCATARIO, carga: ['CONTACTO', 'LOCATARIO'], revisa: 'JURIDICO', obligatorio: true, soloPersonaJuridica: true, antesDe: ['elaboracion-minuta'], criterios: ['Del locatario y del adquiriente', 'Expedido hace máximo 30 días', 'Facultades del representante legal suficientes'] },
  { id: 'acta-junta', nombre: 'Acta de junta de socios (si se transfiere al mismo representante legal de la sociedad)', etapa: C, actividades: DOCS_LOCATARIO, carga: ['CONTACTO', 'LOCATARIO'], revisa: 'JURIDICO', obligatorio: false, criterios: ['Número y tipo de reunión, convocatoria, orden del día y quórum', 'Autoriza al representante legal con la descripción del inmueble', 'Firmas del presidente y secretario'] },
  { id: 'respuesta-listas', nombre: 'Respuesta del banco: validación en listas de control', etapa: C, actividades: ['listas-control'], carga: ['CONTACTO'], revisa: 'JURIDICO', obligatorio: true, soloTercero: true, antesDe: ['elaboracion-minuta'], criterios: ['Corresponde al tercero adquiriente', 'Sin coincidencias en listas'] },  // 2. Escrituración
  { id: 'minuta', nombre: 'Minuta elaborada', etapa: E, actividades: ['elaboracion-minuta', 'validacion-juridica'], carga: ['JURIDICO'], revisa: null, obligatorio: true, antesDe: ['seguimiento-entrega-minuta'], criterios: [] },
  { id: 'minuta-notaria', nombre: 'Minuta devuelta por la notaría (para visto bueno)', etapa: E, actividades: ['seguimiento-entrega-minuta', 'primer-vobo'], carga: ['ESCRITURACION'], revisa: 'JURIDICO', obligatorio: true, antesDe: ['coordinacion-firmas'], criterios: ['Coincide con la minuta enviada', 'Sin errores de transcripción'] },
  { id: 'liquidacion-notarial', nombre: 'Liquidación de gastos notariales y de registro', etapa: E, actividades: ['coordinacion-firmas', 'firma-locatario'], carga: ['ESCRITURACION'], revisa: null, obligatorio: false, criterios: [] },
  { id: 'escritura-firmada', nombre: 'Escritura pública firmada (locatario y apoderado)', etapa: E, actividades: ['segundo-vobo', 'firma-apoderado', 'legalizacion-notaria'], carga: ['ESCRITURACION'], revisa: 'JURIDICO', obligatorio: true, antesDe: ['pago-rentas'], criterios: ['Firmas completas', 'Número y fecha de la escritura', 'Notaría y apoderado correctos'] },
  // 3. Registro
  { id: 'boleta-registro', nombre: 'Boleta de registro (turno de radicación)', etapa: R, actividades: ['pago-rentas', 'registro-ep'], carga: ['ESCRITURACION'], revisa: null, obligatorio: true, antesDe: ['recuperacion-ep'], criterios: [] },
  { id: 'nota-devolutiva', nombre: 'Nota devolutiva o inadmisión de registro', etapa: R, actividades: ['novedades-registro'], carga: ['ESCRITURACION', 'JURIDICO'], revisa: null, obligatorio: false, criterios: [] },
  { id: 'escritura-registrada', nombre: 'Escritura registrada (soporte para el banco)', etapa: R, actividades: ['recuperacion-ep'], carga: ['ESCRITURACION'], revisa: 'JURIDICO', obligatorio: true, antesDe: ['buen-registro'], criterios: ['Sello de registro de la ORIP', 'Anotación a nombre del locatario o adquiriente'] },
  { id: 'entrega-escritura', nombre: 'Constancia de entrega de la escritura al cliente', etapa: R, actividades: ['recuperacion-ep'], carga: ['ESCRITURACION'], revisa: null, obligatorio: false, criterios: [] },
  // 4. Calificación CTL
  { id: 'ctl', nombre: 'Certificado de tradición y libertad (CTL) actualizado', etapa: Q, actividades: ['recuperacion-ep', 'buen-registro'], carga: ['ESCRITURACION', 'JURIDICO'], revisa: null, obligatorio: false, criterios: ['Expedido después del registro', 'Anotación de la transferencia correcta', 'Sin errores en la calificación'] },
  { id: 'formato-buen-registro', nombre: 'Formato de buen registro enviado al banco', etapa: Q, actividades: ['buen-registro'], carga: ['JURIDICO'], revisa: null, obligatorio: true, antesDe: ['pendiente-radicacion'], criterios: [] },
  // 5. Mutación catastral
  { id: 'docs-mutacion', nombre: 'Documentos para la mutación catastral', etapa: M, actividades: ['pendiente-radicacion'], carga: ['JURIDICO', 'CATASTRO'], revisa: null, obligatorio: false, criterios: [] },
  { id: 'soporte-mutacion', nombre: 'Soporte de radicación de la mutación catastral (soporte para el banco)', etapa: M, actividades: ['pendiente-radicacion', 'mutacion-radicada'], carga: ['CATASTRO'], revisa: 'JURIDICO', obligatorio: true, criterios: ['Número de radicado visible', 'Corresponde a la matrícula del caso', 'Fecha de radicación legible'] },
  { id: 'mutacion-finalizada', nombre: 'Soporte de mutación catastral finalizada', etapa: M, actividades: ['mutacion-radicada'], carga: ['CATASTRO'], revisa: null, obligatorio: true, antesDe: ['mutacion-finalizada'], criterios: [] },
  // Cualquier etapa
  { id: 'otro', nombre: 'Otro documento', etapa: C, actividades: [], carga: ['CONTACTO', 'ESCRITURACION', 'JURIDICO', 'CATASTRO', 'LOCATARIO'], revisa: null, obligatorio: false, criterios: [] },
];

/** Paz y salvos que el locatario puede entregar hasta la firma: no cuentan como documento incompleto antes de eso. */
export const DOCS_DIFERIBLES = ['paz-administracion', 'paz-predial'];

export const TIPO_DOC = Object.fromEntries(TIPOS_DOCUMENTO.map((t) => [t.id, t])) as Record<string, TipoDocumento>;

/** Documentos que pide el locatario por el portal y la etapa de contacto. */
export const DOCS_DEL_LOCATARIO = TIPOS_DOCUMENTO.filter((t) => t.carga.includes('LOCATARIO') && t.id !== 'otro');

/** Tipos que aplican al caso (sin los de tercero si no hay transferencia a tercero). */
export const tiposDelCaso = (c: Pick<Caso, 'transferenciaTercero' | 'tipoDocumento'>) => TIPOS_DOCUMENTO.filter((t) => (!t.soloTercero || c.transferenciaTercero) && (!t.soloPersonaJuridica || c.tipoDocumento === 'NIT' || c.transferenciaTercero));

export const ultimoDoc = (c: Caso, tipo: string): Documento | undefined => [...c.documentos].reverse().find((d) => d.tipo === tipo);

/** ¿La etapa del documento ya llegó (o pasó) en este caso? */
export const etapaAlcanzada = (c: Caso, t: TipoDocumento) => ETAPAS.indexOf(ACT[c.actividadId].etapa) >= ETAPAS.indexOf(t.etapa);

/** ¿El caso ya llegó a la actividad en que se carga el documento? (o la pasó) */
export const actividadAlcanzada = (c: Caso, t: TipoDocumento) => !t.actividades.length ? etapaAlcanzada(c, t) : c.historial.some((h) => t.actividades.includes(h.actividadId)) || ACT[c.actividadId].orden > Math.max(...t.actividades.map((a) => ACT[a].orden));

/** Obligatorios del caso que faltan por cargar en las actividades ya alcanzadas. */
export const faltantes = (c: Caso) => tiposDelCaso(c).filter((t) => t.obligatorio && t.id !== 'otro' && actividadAlcanzada(c, t) && !ultimoDoc(c, t.id));

/** Documentos que deberían estar antes de pasar a una actividad y no están (o están rechazados). */
export const faltanParaPasar = (c: Caso, actividadId: string) => tiposDelCaso(c).filter((t) => t.antesDe?.includes(actividadId) && (!ultimoDoc(c, t.id) || ['FALTA', 'RECHAZADO'].includes(ultimoDoc(c, t.id)!.estado)));

const grupoDe = (u: Pick<Usuario, 'rol' | 'grupo'>): Grupo | undefined => (u.rol === 'ABOGADO' ? 'JURIDICO' : u.grupo);
export const puedeCargar = (t: TipoDocumento, u: Pick<Usuario, 'rol' | 'grupo'> | null | undefined) => !!u && u.rol !== 'BANCO' && (u.rol === 'COORDINADOR' || t.id === 'otro' || t.carga.includes(grupoDe(u) as QuienCarga));
export const puedeRevisar = (t: TipoDocumento, u: Pick<Usuario, 'rol' | 'grupo'> | null | undefined) => !!u && !!t.revisa && (u.rol === 'COORDINADOR' || grupoDe(u) === t.revisa);

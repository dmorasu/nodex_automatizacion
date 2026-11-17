/**
 * Pre-revisión automática de los documentos del locatario (etapa de contacto). La abogada revisa solo por excepción.
 *
 * Anexo Operativo, «Validación de documentos» (1 día hábil): los documentos deben estar completos, correctos y vigentes.
 * La plataforma lee cada documento (en producción, servicio de lectura OCR/IA en el servidor; en la versión de pruebas, lectura
 * SIMULADA) y aplica las reglas de su tipo:
 *
 *  - PRE-APROBADO → queda REVISADO por «Pre-revisión automática», con su checklist. 1 de cada 10 va a la abogada como
 *    muestra de control de calidad.
 *  - DEVUELTO → falla objetiva (vencido, tipo equivocado, sin firma, con saldo, de otro año): queda FALTA y el locatario
 *    ve en el portal qué corregir. No pasa por la abogada.
 *  - EXCEPCIÓN → lo que requiere criterio (no coincide el documento o la matrícula, hipotecas o embargos en el CTL,
 *    limitaciones del representante legal, firmas y autenticaciones, lectura poco confiable): queda POR REVISAR para la
 *    abogada, con el hallazgo señalado.
 */
import { diasCalendario } from './calendario';
import type { Caso, Documento } from './tipos';

export type ResultadoPre = 'PRE-APROBADO' | 'DEVUELTO' | 'EXCEPCION';

/** Lo que se lee del documento (en producción lo devuelve el servicio de lectura). */
export interface Extraccion {
  tipoDetectado: string;
  /** 0 a 1: qué tan confiable fue la lectura (legibilidad). */
  confianza: number;
  fechaExpedicion?: string;
  documentoTitular?: string;
  matricula?: string;
  firmado?: boolean;
  /** Paz y salvo: sin saldo pendiente. */
  pazYSalvo?: boolean;
  /** CTL: anotaciones que limitan el dominio (hipoteca, embargo, demanda…). */
  limitaciones?: string[];
  /** Cámara de comercio: el representante legal tiene limitaciones para vender. */
  limitacionesRL?: boolean;
  /** Listas de control: hubo coincidencias. */
  coincidenciasListas?: boolean;
}

export interface Hallazgo { criterio: string; ok: boolean; detalle: string; tipo: 'objetivo' | 'criterio' }

export interface Prerevision {
  fecha: string;
  resultado: ResultadoPre;
  /** Resumen en una línea (para la abogada o el locatario). */
  motivo: string;
  hallazgos: Hallazgo[];
  /** Pre-aprobado que va a la abogada como muestra de control de calidad. */
  muestraControl?: boolean;
  lectura: 'SIMULADA' | 'SERVICIO';
}

interface Regla {
  vigenciaDias?: number; anioEnCurso?: boolean; mesEnCurso?: boolean;
  titular?: boolean; matricula?: boolean; firma?: boolean; pazYSalvo?: boolean;
  limitaciones?: boolean; facultadesRL?: boolean; listas?: boolean;
  /** Siempre a la abogada: requiere criterio jurídico. */
  juridico?: string;
}

/** Reglas por tipo de documento (listado de Bancolombia «Documentos a entregar»). */
export const REGLAS_PRE: Record<string, Regla> = {
  'formato-info-basica': { vigenciaDias: 30, titular: true, firma: true },
  cedulas: { titular: true },
  'instruccion-irrevocable': { vigenciaDias: 30, firma: true, juridico: 'Firmas del locatario y el comprador y autenticación biométrica: las valida la abogada.' },
  'ctl-transferencia': { vigenciaDias: 30, matricula: true, limitaciones: true },
  'escritura-adquisicion': { matricula: true },
  'paz-administracion': { mesEnCurso: true, pazYSalvo: true },
  'paz-predial': { anioEnCurso: true, matricula: true, pazYSalvo: true },
  'paz-valorizacion': { vigenciaDias: 90, matricula: true, pazYSalvo: true },
  'paz-valorizacion-dptal': { anioEnCurso: true, matricula: true },
  'camara-comercio': { vigenciaDias: 30, titular: true, facultadesRL: true },
  'acta-junta': { juridico: 'Quórum, convocatoria y autorización al representante legal: los valida la abogada.' },
  'respuesta-listas': { listas: true },
};

export const aplicaPrerevision = (tipo: string) => tipo in REGLAS_PRE;
const MUESTRA_CADA = 10;
const CONFIANZA_MIN = 0.8;

const hash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };
const soloDig = (s?: string) => (s ?? '').replace(/\D/g, '');
const fmtF = (iso: string) => iso.split('-').reverse().join('-');

/**
 * Lectura SIMULADA para la versión de pruebas: devuelve lo que «leería» el servicio, a partir de los datos del caso, con
 * novedades repartidas de forma determinística para poder ver todos los resultados. En producción se reemplaza por
 * la llamada al servicio de lectura (mismo tipo Extraccion).
 */
export const simularLectura = (doc: Documento, caso: Caso): Extraccion => {
  const h = hash(doc.id + doc.tipo);
  const carga = doc.fechaCarga.slice(0, 10);
  const atras = (d: number) => { const [y, m, dd] = carga.split('-').map(Number); const f = new Date(Date.UTC(y, m - 1, dd - d)); return f.toISOString().slice(0, 10); };
  const alterar = (v: string) => v.slice(0, -2) + String((Number(v.slice(-2)) + 37) % 100).padStart(2, '0');
  return {
    tipoDetectado: h % 23 === 0 ? 'otro' : doc.tipo,
    confianza: h % 17 === 0 ? 0.55 : 0.9 + (h % 10) / 100,
    fechaExpedicion: h % 11 === 0 ? atras(45 + (h % 20)) : atras(h % 9),
    documentoTitular: h % 19 === 0 ? alterar(caso.documento) : caso.documento,
    matricula: h % 29 === 0 ? alterar(caso.matricula) : caso.matricula,
    firmado: h % 31 !== 0,
    pazYSalvo: h % 13 !== 0,
    limitaciones: h % 7 === 0 ? ['Hipoteca vigente a favor de un tercero'] : [],
    limitacionesRL: h % 5 === 0,
    coincidenciasListas: h % 37 === 0,
  };
};

/** Aplica las reglas del tipo a lo leído y decide: pre-aprobado, devuelto al locatario o excepción para la abogada. */
export const prerevisar = (doc: Documento, caso: Caso, ex: Extraccion, fecha: string, lectura: Prerevision['lectura'] = 'SIMULADA'): Prerevision | null => {
  const r = REGLAS_PRE[doc.tipo];
  if (!r) return null;
  const H: Hallazgo[] = [];
  const add = (criterio: string, ok: boolean, detalle: string, tipo: Hallazgo['tipo']) => H.push({ criterio, ok, detalle, tipo });
  const legible = ex.confianza >= CONFIANZA_MIN;
  add('Legible', legible, legible ? 'Lectura confiable' : 'No se pudo leer con seguridad (imagen borrosa o incompleta)', 'criterio');
  if (legible) {
    add('Es el documento solicitado', ex.tipoDetectado === doc.tipo, ex.tipoDetectado === doc.tipo ? 'Corresponde al tipo solicitado' : 'El archivo no corresponde al documento solicitado', 'objetivo');
    const fe = ex.fechaExpedicion;
    if (r.vigenciaDias && fe) { const d = diasCalendario(fe, fecha); add(`Vigencia (máximo ${r.vigenciaDias} días)`, d <= r.vigenciaDias, d <= r.vigenciaDias ? `Expedido el ${fmtF(fe)} (hace ${d} días)` : `Expedido el ${fmtF(fe)}: tiene ${d} días y el banco exige máximo ${r.vigenciaDias}`, 'objetivo'); }
    if (r.anioEnCurso && fe) add('Del año en curso', fe.slice(0, 4) === fecha.slice(0, 4), fe.slice(0, 4) === fecha.slice(0, 4) ? `Año ${fe.slice(0, 4)}` : `Es del año ${fe.slice(0, 4)}; debe ser de ${fecha.slice(0, 4)}`, 'objetivo');
    if (r.mesEnCurso && fe) add('Vigente para el mes de la firma', fe.slice(0, 7) === fecha.slice(0, 7), fe.slice(0, 7) === fecha.slice(0, 7) ? 'Expedido este mes' : `Expedido el ${fmtF(fe)}; debe ser del mes en curso`, 'objetivo');
    if (r.firma) add('Firmado', !!ex.firmado, ex.firmado ? 'Tiene firma' : 'No se encontró la firma', 'objetivo');
    if (r.pazYSalvo) add('Sin saldo pendiente', !!ex.pazYSalvo, ex.pazYSalvo ? 'A paz y salvo' : 'Registra saldo pendiente', 'objetivo');
    if (r.titular) { const ok = soloDig(ex.documentoTitular) === soloDig(caso.documento); add('Corresponde al locatario', ok, ok ? `${caso.tipoDocumento} ${caso.documento}` : `El documento leído (${ex.documentoTitular}) no coincide con el del caso (${caso.documento})`, 'criterio'); }
    if (r.matricula) { const ok = soloDig(ex.matricula) === soloDig(caso.matricula); add('Corresponde al inmueble', ok, ok ? `Matrícula ${caso.matricula}` : `La matrícula leída (${ex.matricula}) no coincide con la del caso (${caso.matricula})`, 'criterio'); }
    if (r.limitaciones) add('Sin limitaciones al dominio', !ex.limitaciones?.length, ex.limitaciones?.length ? ex.limitaciones.join('; ') : 'Sin hipotecas, embargos ni demandas', 'criterio');
    if (r.facultadesRL) add('Facultades del representante legal', !ex.limitacionesRL, ex.limitacionesRL ? 'El representante legal tiene limitaciones para vender: revisar si se requiere autorización' : 'Sin limitaciones para vender', 'criterio');
    if (r.listas) add('Sin coincidencias en listas', !ex.coincidenciasListas, ex.coincidenciasListas ? 'El banco reporta coincidencias' : 'Sin coincidencias', 'criterio');
  }
  if (r.juridico) add('Criterio jurídico', false, r.juridico, 'criterio');

  const fallaCriterio = H.filter((x) => !x.ok && x.tipo === 'criterio');
  const fallaObjetiva = H.filter((x) => !x.ok && x.tipo === 'objetivo');
  let resultado: ResultadoPre, motivo: string;
  if (fallaCriterio.length) { resultado = 'EXCEPCION'; motivo = fallaCriterio.map((x) => x.detalle).join(' · '); }
  else if (fallaObjetiva.length) { resultado = 'DEVUELTO'; motivo = fallaObjetiva.map((x) => x.detalle).join(' · '); }
  else { resultado = 'PRE-APROBADO'; motivo = 'Cumple todas las validaciones automáticas'; }
  const muestraControl = resultado === 'PRE-APROBADO' && hash(doc.id) % MUESTRA_CADA === 0;
  return { fecha, resultado, motivo, hallazgos: H, muestraControl: muestraControl || undefined, lectura };
};

/** Aplica la pre-revisión al documento: estado, observación para el locatario y checklist. */
export const aplicarPrerevision = (doc: Documento, caso: Caso, ex?: Extraccion, lectura: Prerevision['lectura'] = 'SIMULADA', criterios: string[] = []): Documento => {
  if (doc.estado !== 'POR REVISAR' || !aplicaPrerevision(doc.tipo)) return doc;
  const fecha = doc.fechaCarga.slice(0, 10);
  const p = prerevisar(doc, caso, ex ?? simularLectura(doc, caso), fecha, lectura);
  if (!p) return doc;
  const out: Documento = { ...doc, prerevision: p };
  if (p.resultado === 'PRE-APROBADO' && !p.muestraControl) Object.assign(out, { estado: 'REVISADO', revisadoPor: 'pre-revision', fechaRevision: fecha, checklist: Object.fromEntries(criterios.map((c) => [c, true])) });
  if (p.resultado === 'DEVUELTO') Object.assign(out, { estado: 'FALTA', revisadoPor: 'pre-revision', fechaRevision: fecha, observacion: `Revisión automática: ${p.motivo}. Por favor cárgalo de nuevo.` });
  return out;
};

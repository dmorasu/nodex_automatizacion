/**
 * Formatos del banco PRE-DILIGENCIADOS con los datos de la base (se envían en la solicitud inicial de documentos).
 * Se parte de los archivos originales (recursos/formatos) y solo se escriben los campos que la base conoce; lo demás lo
 * completa el locatario. Funciona en el navegador y en el servidor (JSZip).
 *
 * Instrucción irrevocable a tercero (Word): NO se prellena; se adjunta el original y lo llena el cliente.
 * Formato de información básica (Excel): contrato (A6), locatario (A11, D11, E11, F11), teléfono (C19), correo (C20),
 * tercero (A26), notaría (E45, H45, C47, C48).
 */
import JSZip from 'jszip';
import type { Caso } from '../dominio/tipos';
import { NOTARIAS } from './catalogos';
import { DOCUMENTOS_REQUERIDOS_PDF, FORMATO_INFO_BASICA_XLSX, INSTRUCCION_IRREVOCABLE_DOCX } from './formatos-embebidos';

const deB64 = (b: string) => (typeof atob === 'function' ? Uint8Array.from(atob(b), (ch) => ch.charCodeAt(0)) : new Uint8Array(Buffer.from(b, 'base64')));
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const BLANCO = '____________________';

/** Campos que se prellenan y de dónde salen (para mostrarlo al usuario y documentarlo). */
export const camposPrellenados = (c: Caso) => {
  const notaria = NOTARIAS.find((n) => n.id === c.escritura.notariaId);
  const pj = c.tipoDocumento === 'NIT';
  return {
    operacion: c.contratos.join(' - '), locatario: c.locatario, tipoDoc: c.tipoDocumento, documento: c.documento,
    firmante: pj ? '' : c.locatario, cedulaFirmante: pj ? '' : c.documento, razonSocial: pj ? c.locatario : '', nit: pj ? c.documento : '',
    adquiriente: c.transferenciaTercero ? c.adquiriente ?? '' : '', inmueble: [c.tipoInmueble, c.descripcionInmueble].filter(Boolean).join(' · '),
    ciudad: c.municipio.split(',')[0], matricula: c.matricula, telefono: c.contactos[0]?.telefono ?? '', correo: c.contactos[0]?.correo ?? '',
    notaria: notaria?.nombre ?? '', notariaCiudad: notaria?.municipio ?? '', notariaTel: c.escritura.notariaTelefonos ?? notaria?.telefonos ?? '', protocolista: c.escritura.protocolista ?? '',
  };
};

/**
 * Instrucción irrevocable a tercero (.docx): se envía TAL CUAL la entrega el banco y la diligencia el cliente
 * (decisión de Torre de Control, 28-oct-2026). No se prellena ningún campo.
 */
export const instruccionIrrevocable = async (): Promise<Blob> => new Blob([instruccionIrrevocableBytes() as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
export const instruccionIrrevocableBytes = (): Uint8Array => deB64(INSTRUCCION_IRREVOCABLE_DOCX);

/** Formato de información básica (.xlsx) con los datos de la base. */
export const formatoInformacionBasica = async (c: Caso): Promise<Blob> => new Blob([(await formatoInformacionBasicaBytes(c)) as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
export const formatoInformacionBasicaBytes = async (c: Caso): Promise<Uint8Array> => {
  const v = camposPrellenados(c);
  const zip = await JSZip.loadAsync(deB64(FORMATO_INFO_BASICA_XLSX));
  const ruta = 'xl/worksheets/sheet1.xml';
  let xml = await zip.file(ruta)!.async('string');
  const sst = (await zip.file('xl/sharedStrings.xml')?.async('string')) ?? '';
  const textos = sst.split(/<si>|<si [^>]*>/).slice(1).map((x) => [...x.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((m) => m[1]).join(''));
  const textoDe = (ref: string) => { const m = new RegExp(`<c r="${ref}"[^>]*t="s"[^>]*><v>(\\d+)</v></c>`).exec(xml); return m ? textos[Number(m[1])] : ''; };
  const poner = (ref: string, valor: string) => {
    if (!valor) return;
    const celda = `<is><t xml:space="preserve">${esc(valor)}</t></is>`;
    xml = xml.replace(new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`), (_, attrs: string) => `<c r="${ref}"${attrs.replace(/\s*t="[^"]*"/, '')} t="inlineStr">${celda}</c>`);
  };
  poner('A6', textoDe('A6').replace(/_{3,}/, v.operacion) || `Contrato(s): ${v.operacion}`);
  poner('A11', `1. ${v.locatario}`); poner('D11', '100 %'); poner('E11', v.tipoDoc); poner('F11', v.documento);
  poner('C19', v.telefono); poner('C20', v.correo);
  if (v.adquiriente) poner('A26', `1. ${v.adquiriente}`);
  if (v.notaria) { poner('E45', v.notariaCiudad); poner('H45', v.notaria); }
  poner('C47', v.protocolista); poner('C48', v.notariaTel);
  zip.file(ruta, xml);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
};

export const documentosRequeridosPdf = (): Blob => new Blob([deB64(DOCUMENTOS_REQUERIDOS_PDF) as BlobPart], { type: 'application/pdf' });

/** Adjunto por nombre (los que aparecen en las plantillas). */
export const generarAdjunto = async (nombre: string, c: Caso): Promise<Blob | null> => {
  const n = nombre.toUpperCase();
  if (n.startsWith('DOCUMENTOS A ENTREGAR') || n.startsWith('DOCUMENTOS REQUERIDOS')) return documentosRequeridosPdf();
  if (n.startsWith('FORMATO DE INFORMACIÓN BASICA') || n.startsWith('FORMATO DE INFORMACIÓN BÁSICA')) return formatoInformacionBasica(c);
  if (n.startsWith('FORMATO TRANSFERENCIA A TERCERO') || n.startsWith('INSTRUCCIÓN IRREVOCABLE')) return instruccionIrrevocable();
  return null;
};

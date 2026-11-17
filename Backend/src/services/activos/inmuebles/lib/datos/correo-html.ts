/**
 * Correo HTML tal cual las plantillas de Torre de Control (formato, logos e imágenes originales), lleno con los datos
 * del caso. Las plantillas salen de los .eml de plantillas-correo/ con tools/generar-plantillas-correo.mjs.
 * En producción este HTML es el que se envía (Microsoft Graph); la firma va debajo, como la de Outlook.
 */
import PLANTILLAS_HTML from './plantillas-correo.json';
import type { IdPlantilla } from '../dominio/notificaciones';
import { A_NOTARIA, CAMPOS_PLANTILLA, CONTACTO_GPA, ENCUESTA_CX_URL, PORTAL_URL, VERSIONES_PLANTILLA, versionPlantilla } from '../dominio/notificaciones';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const FUENTE = 'font-family:&quot;Lucida Sans Unicode&quot;,sans-serif';
/** Dato que falta en el caso: se ve resaltado para completarlo antes de enviar. */
const falta = (nombre: string) => `<span style="background:#fff3cd;color:#8a5a00;padding:0 3px">[${esc(nombre)}]</span>`;
const NOMBRES: Record<string, string> = { OP: 'operación', NOTARIA: 'notaría', PROTOCOLISTA: 'protocolista', TEL: 'teléfono de la notaría', DIR: 'dirección de la notaría', CORREO_NOT: 'correo de la notaría', TURNO: 'turno de registro', ANALISTA: 'analista' };

const firma = (v: Record<string, string | string[]>) => {
  const t = (k: string) => (typeof v[k] === 'string' ? (v[k] as string) : '');
  return `<table align="center" width="600" style="width:450pt;margin:18px auto 0;border-collapse:collapse"><tr><td style="padding:0 6px;${FUENTE};font-size:10pt;color:#222">
<p style="margin:0 0 10px">Cordialmente,</p>
<p style="margin:0"><b>${esc(t('FIRMA_NOMBRE'))}</b></p>
${t('FIRMA_CARGO') ? `<p style="margin:0;color:#555">${esc(t('FIRMA_CARGO'))}</p>` : ''}
${t('FIRMA_CORREO') ? `<p style="margin:0"><a href="mailto:${esc(t('FIRMA_CORREO'))}">${esc(t('FIRMA_CORREO'))}</a></p>` : ''}
<p style="margin:8px 0 0"><b>Gómez Pineda Abogados</b> · <a href="https://gomezpineda.com">gomezpineda.com</a></p>
<p style="margin:8px 0 0;font-size:7.5pt;color:#888">Aviso legal: La información contenida en este mensaje es CONFIDENCIAL y para uso exclusivo de su destinatario intencional, por lo cual no podrá ser utilizada sin autorización. Protección de datos personales: Gómez Pineda Abogados S.A.S. informa la existencia de su Política de Tratamiento de la Información Personal disponible en <a href="https://gomezpineda.com/">gomezpineda.com</a>.</p>
</td></tr></table>`;
};

/** Portal de consulta: en la Plantilla 1 es protagonista; en las demás, un recordatorio con botón. */
const boton = (t: string) => `<a href="${PORTAL_URL}" style="display:inline-block;background:#fdda24;color:#2c2a29;font-weight:bold;text-decoration:none;padding:10px 22px;border-radius:6px;${FUENTE};font-size:12pt">${t}</a>`;
const bloquePortal = (id: string) => {
  if (A_NOTARIA.includes(id as IdPlantilla) || id === 'PM' || id === 'P5') return '';
  if (id === 'P1') return `<table align="center" width="600" style="width:450pt;margin:18px auto 0;border-collapse:collapse;background:#fff8d6;border:2px solid #fdda24"><tr><td style="padding:16px 18px;${FUENTE};color:#2c2a29">
<p style="margin:0 0 6px;font-size:14pt"><b>Sigue tu trámite en línea, sin llamar ni escribir</b></p>
<p style="margin:0 0 8px;font-size:11pt">En nuestro portal de consulta ingresas con tu <b>número de contrato</b> y tu <b>documento</b>, y puedes:</p>
<ul style="margin:0 0 12px;padding-left:20px;font-size:11pt"><li>Ver en qué etapa va tu proceso y qué sigue.</li><li>Cargar tus documentos directamente y saber si fueron recibidos.</li><li>Pedir que te llamemos y registrar la fecha de firma de tu escritura.</li></ul>
${boton('Ingresar al portal')}
</td></tr></table>`;
  return `<table align="center" width="600" style="width:450pt;margin:18px auto 0;border-collapse:collapse"><tr><td style="padding:12px 6px;${FUENTE};font-size:11pt;color:#222;border-top:1px solid #ddd"><p style="margin:0 0 8px">Consulta el estado de tu trámite y carga tus documentos en nuestro portal.</p>${boton('Ir al portal')}</td></tr></table>`;
};

/** ¿Hay plantilla HTML original para este correo? (el aviso al banco por Mercurio es texto). */
export const tieneHtml = (id: string): id is Exclude<IdPlantilla, 'PM'> => id in PLANTILLAS_HTML;

/** Imágenes incrustadas de la plantilla original: una versión editada guarda la referencia y no la imagen, para no llenar el navegador. */
const imagenesDe = (id: string) => [...new Set(((PLANTILLAS_HTML as Record<string, string>)[id] ?? '').match(/data:image\/[^"']+/g) ?? [])];
/** HTML que se abre para editar: la última versión con sus campos a la vista, o la original. */
export const htmlEditable = (id: IdPlantilla) => {
  const imagenes = imagenesDe(id);
  return (versionPlantilla(id)?.html ?? (PLANTILLAS_HTML as Record<string, string>)[id] ?? '').replace(/\{\{IMG_(\d+)\}\}/g, (_, n: string) => imagenes[Number(n)] ?? '');
};
/** Prepara lo editado para guardarlo. Si se borró el espacio de la firma, se vuelve a poner al final. */
export const empacarHtml = (id: IdPlantilla, html: string) => {
  let r = html;
  imagenesDe(id).forEach((uri, i) => { r = r.split(uri).join(`{{IMG_${i}}}`); });
  return r.includes('{{FIRMA}}') ? r : r.replace(/<\/body>/i, '{{FIRMA}}</body>');
};

/** HTML del correo con los datos del caso. */
export const correoHtml = (id: string, valores: Record<string, string | string[]>): string | null => {
  const original = (PLANTILLAS_HTML as Record<string, string>)[id];
  if (!original) return null;
  // Lo enviado se ve con la versión con la que salió. Sin dirección en el caso se omite la frase (la base no la trae).
  const editada = VERSIONES_PLANTILLA[id as IdPlantilla]?.[Number(valores.V) - 1]?.html;
  const base = (editada ?? original).replace(typeof valores.DIR === 'string' && valores.DIR.trim() ? /$^/ : / en la dirección \{\{DIR\}\}/, '');
  const imagenes = imagenesDe(id);
  return base.replace(/\{\{(\w+)\}\}/g, (_, k: string) => {
    if (k.startsWith('IMG_')) return imagenes[Number(k.slice(4))] ?? '';
    if (k === 'FIRMA') return `${id === 'P9' ? `<p style="margin:18px 0 0;font-family:&quot;Lucida Sans Unicode&quot;,sans-serif;font-size:12pt">Queremos conocer tu experiencia. Te invitamos a responder esta <a href="${ENCUESTA_CX_URL.replace(/&/g, '&amp;')}">encuesta de experiencia del cliente</a>. Al abrirla, selecciona <b>Leasing Inmuebles</b>.</p>` : ''}${bloquePortal(id)}${firma(valores)}`;
    const v = valores[k];
    if (k === 'LISTA') return (Array.isArray(v) ? v : []).map((x) => `<li class="MsoNormal" style="text-align:justify"><span lang="ES" style="font-size:12.0pt;${FUENTE}">${esc(x)}</span></li>`).join('');
    if (k === 'CORREOS') return (Array.isArray(v) && v.length ? v : [CONTACTO_GPA.correo]).map((c) => `<a href="mailto:${esc(c)}">${esc(c)}</a>`).join('<br>');
    const s = typeof v === 'string' ? v.trim() : '';
    return s ? esc(s) : falta(NOMBRES[k] ?? CAMPOS_PLANTILLA.find((x) => x.campo === k)?.nombre ?? k.toLowerCase());
  });
};

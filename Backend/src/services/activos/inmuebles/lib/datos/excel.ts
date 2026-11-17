import JSZip from 'jszip';
import { fechaHora12 } from '../dominio/tipificacion';

/** Excel (.xlsx) mínimo con JSZip: escribir hojas y leer la primera hoja. Sin dependencias pesadas. */

/** Fecha real de Excel (se puede filtrar y ordenar); se ve como día-mes-año. */
export interface CeldaFecha { fecha: string }
export type Celda = string | number | null | undefined | CeldaFecha;
/** Gráfico nativo de Excel que toma sus datos de filas de la misma hoja (índices desde 0). */
export interface GraficoXlsx { titulo: string; tipo: 'linea' | 'barras'; filaIni: number; filaFin: number; colCategoria: number; series: { nombre: string; col: number }[]; ancla: { col: number; fila: number; ancho?: number; alto?: number } }
export interface Hoja {
  nombre: string; filas: Celda[][]; anchos?: number[];
  /** Hoja de resumen: sin panel fijo ni filtro, y los encabezados se marcan fila por fila. */
  libre?: boolean; encabezados?: number[]; titulos?: number[]; graficos?: GraficoXlsx[];
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const col = (i: number) => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
const serialExcel = (iso: string) => Math.round(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / 86400000) + 25569;
const esFecha = (v: Celda): v is CeldaFecha => typeof v === 'object' && v !== null && 'fecha' in v;
const COLORES_GRAFICO = ['1F3A68', 'C8782A', '2E8B6F', '8A5DB5', 'B8434A', '4F86C6'];

const graficoXml = (h: Hoja, g: GraficoXlsx) => {
  const hoja = `'${h.nombre.replace(/'/g, "''")}'`;
  const rango = (c: number) => `${hoja}!$${col(c)}$${g.filaIni + 1}:$${col(c)}$${g.filaFin + 1}`;
  const filas = h.filas.slice(g.filaIni, g.filaFin + 1);
  const cat = `<c:cat><c:strRef><c:f>${esc(rango(g.colCategoria))}</c:f><c:strCache><c:ptCount val="${filas.length}"/>${filas.map((f, i) => `<c:pt idx="${i}"><c:v>${esc(String(f[g.colCategoria] ?? ''))}</c:v></c:pt>`).join('')}</c:strCache></c:strRef></c:cat>`;
  const series = g.series.map((s, i) => {
    const color = COLORES_GRAFICO[i % COLORES_GRAFICO.length];
    const estilo = g.tipo === 'linea' ? `<c:spPr><a:ln w="22225"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="5"/><c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></c:spPr></c:marker>` : `<c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></c:spPr><c:invertIfNegative val="0"/>`;
    const val = `<c:val><c:numRef><c:f>${esc(rango(s.col))}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${filas.length}"/>${filas.map((f, j) => `<c:pt idx="${j}"><c:v>${Number(f[s.col] ?? 0) || 0}</c:v></c:pt>`).join('')}</c:numCache></c:numRef></c:val>`;
    return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:v>${esc(s.nombre)}</c:v></c:tx>${estilo}${cat}${val}${g.tipo === 'linea' ? '<c:smooth val="0"/>' : ''}</c:ser>`;
  }).join('');
  const trazo = g.tipo === 'linea' ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${series}<c:marker val="1"/><c:axId val="111"/><c:axId val="222"/></c:lineChart>` : `<c:barChart><c:barDir val="bar"/><c:grouping val="stacked"/><c:varyColors val="0"/>${series}<c:gapWidth val="60"/><c:overlap val="100"/><c:axId val="111"/><c:axId val="222"/></c:barChart>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:p><a:pPr><a:defRPr sz="1200" b="1"/></a:pPr><a:r><a:rPr lang="es-CO" sz="1200" b="1"/><a:t>${esc(g.titulo)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>${trazo}<c:catAx><c:axId val="111"/><c:scaling><c:orientation val="${g.tipo === 'barras' ? 'maxMin' : 'minMax'}"/></c:scaling><c:delete val="0"/><c:axPos val="${g.tipo === 'barras' ? 'l' : 'b'}"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="222"/><c:crosses val="autoZero"/><c:auto val="0"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="1"/></c:catAx><c:valAx><c:axId val="222"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling><c:delete val="0"/><c:axPos val="${g.tipo === 'barras' ? 't' : 'l'}"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E3E6EB"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="111"/><c:crosses val="${g.tipo === 'barras' ? 'max' : 'autoZero'}"/><c:crossBetween val="between"/></c:valAx></c:plotArea>${g.series.length > 1 ? '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>' : ''}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`;
};

/** Arma el libro. Separado de la descarga para poder probarlo también fuera del navegador. */
export const armarXlsx = (hojas: Hoja[]): JSZip => {
  const zip = new JSZip();
  const shared: string[] = []; const sIdx = new Map<string, number>();
  const si = (s: string) => { let i = sIdx.get(s); if (i === undefined) { i = shared.length; shared.push(s); sIdx.set(s, i); } return i; };
  const tiposExtra: string[] = [];
  let nGrafico = 0;
  hojas.forEach((h, n) => {
    const encabezados = new Set(h.encabezados ?? (h.libre ? [] : [0])); const titulos = new Set(h.titulos ?? []);
    // En todos los Excel las fechas quedan día-mes-año, y con hora de 12 horas cuando la traen.
    h = { ...h, filas: h.filas.map((f) => f.map((v) => (typeof v !== 'string' ? v : /^\d{4}-\d{2}-\d{2}$/.test(v) ? { fecha: v } : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) ? fechaHora12(v) : v))) };
    // Celda con varias líneas (trazabilidad): ajusta el texto y la fila conserva una altura fija, con lo más reciente a la vista.
    const rows = h.filas.map((f, r) => `<row r="${r + 1}"${r > 0 && f.some((v) => typeof v === 'string' && v.includes('\n')) ? ' ht="60" customHeight="1"' : ''}>${f.map((v, c) => {
      const ref = `${col(c)}${r + 1}`; const st = encabezados.has(r) ? ' s="1"' : titulos.has(r) ? ' s="4"' : esFecha(v) ? ' s="3"' : typeof v === 'string' && v.includes('\n') ? ' s="2"' : '';
      if (v === null || v === undefined || v === '') return '';
      if (esFecha(v)) return v.fecha ? `<c r="${ref}"${st}><v>${serialExcel(v.fecha)}</v></c>` : '';
      if (typeof v === 'number' && isFinite(v)) return `<c r="${ref}"${st}><v>${v}</v></c>`;
      return `<c r="${ref}" t="s"${st}><v>${si(String(v))}</v></c>`;
    }).join('')}</row>`).join('');
    const cols = (h.anchos ?? h.filas[0]?.map((t) => (String(t).startsWith('TRAZABILIDAD') ? 90 : 18)) ?? []).map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
    const vista = h.libre ? '<sheetView workbookViewId="0" showGridLines="0"/>' : '<sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView>';
    const filtro = !h.libre && h.filas.length > 1 ? `<autoFilter ref="A1:${col((h.filas[0]?.length ?? 1) - 1)}${h.filas.length}"/>` : '';
    zip.file(`xl/worksheets/sheet${n + 1}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetViews>${vista}</sheetViews>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${rows}</sheetData>${filtro}${h.graficos?.length ? '<drawing r:id="rId1"/>' : ''}</worksheet>`);
    if (h.graficos?.length) {
      const dib = n + 1;
      zip.file(`xl/worksheets/_rels/sheet${n + 1}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${dib}.xml"/></Relationships>`);
      tiposExtra.push(`<Override PartName="/xl/drawings/drawing${dib}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
      const rels: string[] = []; const anclas: string[] = [];
      h.graficos.forEach((g, i) => {
        nGrafico++;
        zip.file(`xl/charts/chart${nGrafico}.xml`, graficoXml(h, g));
        tiposExtra.push(`<Override PartName="/xl/charts/chart${nGrafico}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
        rels.push(`<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${nGrafico}.xml"/>`);
        const { col: c0, fila: f0, ancho = 8, alto = 16 } = g.ancla;
        anclas.push(`<xdr:twoCellAnchor><xdr:from><xdr:col>${c0}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${f0}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${c0 + ancho}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${f0 + alto}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="${esc(g.titulo)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId${i + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`);
      });
      zip.file(`xl/drawings/drawing${dib}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${anclas.join('')}</xdr:wsDr>`);
      zip.file(`xl/drawings/_rels/drawing${dib}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`);
    }
  });
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${hojas.map((_, n) => `<Override PartName="/xl/worksheets/sheet${n + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}${tiposExtra.join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${hojas.map((h, n) => `<sheet name="${esc(h.nombre.slice(0, 31))}" sheetId="${n + 1}" r:id="rId${n + 1}"/>`).join('')}</sheets></workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas.map((_, n) => `<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${n + 1}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId${hojas.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`);
  zip.file('xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd\-mm\-yyyy"/></numFmts><fonts count="3"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="12"/><color rgb="FF1F3A68"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F3A68"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="5"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf numFmtId="164" applyNumberFormat="1"/><xf fontId="2" applyFont="1"/></cellXfs></styleSheet>`);
  zip.file('xl/sharedStrings.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${shared.length}" uniqueCount="${shared.length}">${shared.map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join('')}</sst>`);
  return zip;
};

export const crearXlsx = (hojas: Hoja[]): Promise<Blob> => armarXlsx(hojas).generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

export const descargar = (blob: Blob, nombre: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};

export const descargarXlsx = async (nombre: string, hojas: Hoja[]) => descargar(await crearXlsx(hojas), nombre);

const desdeSerial = (n: number) => new Date(Math.round((n - 25569) * 86400000)).toISOString().slice(0, 10);

/** Lee todas las hojas de un .xlsx (o una hoja Casos de un .csv) como filas de texto. */
export const leerLibro = async (file: File): Promise<Record<string, string[][]>> => {
  if (/\.csv$/i.test(file.name)) {
    const txt = (await file.text()).replace(/^﻿/, '');
    const sep = txt.split('\n')[0].includes(';') ? ';' : ',';
    return { Casos: txt.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split(sep).map((x) => x.replace(/^"|"$/g, '').trim())) };
  }
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const sst = await zip.file('xl/sharedStrings.xml')?.async('string');
  const shared: string[] = [];
  if (sst) { const doc = new DOMParser().parseFromString(sst, 'application/xml'); doc.querySelectorAll('si').forEach((si) => shared.push(Array.from(si.querySelectorAll('t')).map((t) => t.textContent ?? '').join(''))); }
  const stylesXml = await zip.file('xl/styles.xml')?.async('string');
  const fechaStyles = new Set<number>();
  if (stylesXml) {
    const doc = new DOMParser().parseFromString(stylesXml, 'application/xml');
    Array.from(doc.querySelectorAll('cellXfs xf')).forEach((xf, i) => { const id = Number(xf.getAttribute('numFmtId')); if ((id >= 14 && id <= 22) || (id >= 164 && /[dmy]/i.test(doc.querySelector(`numFmt[numFmtId="${id}"]`)?.getAttribute('formatCode') ?? ''))) fechaStyles.add(i); });
  }
  const normalizaRuta = (s: string) => {
    const partes: string[] = [];
    for (const p of s.replace(/^\//, '').split('/')) { if (p === '..') partes.pop(); else if (p && p !== '.') partes.push(p); }
    return partes.join('/');
  };
  const libroXml = await zip.file('xl/workbook.xml')?.async('string');
  const relsXml = await zip.file('xl/_rels/workbook.xml.rels')?.async('string');
  const relaciones = new Map<string, string>();
  if (relsXml) new DOMParser().parseFromString(relsXml, 'application/xml').querySelectorAll('Relationship').forEach((r) => {
    const target = r.getAttribute('Target') ?? '';
    relaciones.set(r.getAttribute('Id') ?? '', normalizaRuta(target.startsWith('/') || target.startsWith('xl/') ? target : `xl/${target}`));
  });
  const hojas = libroXml ? Array.from(new DOMParser().parseFromString(libroXml, 'application/xml').querySelectorAll('sheets sheet')).map((s) => ({ nombre: s.getAttribute('name') ?? `Hoja ${relaciones.size + 1}`, ruta: relaciones.get(s.getAttribute('r:id') ?? '') })) : [];
  if (!hojas.length) Object.keys(zip.files).filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/.test(p)).sort().forEach((ruta, i) => hojas.push({ nombre: `Hoja ${i + 1}`, ruta }));
  const salida: Record<string, string[][]> = {};
  for (const h of hojas) {
    if (!h.ruta || !zip.file(h.ruta)) continue;
    const xml = await zip.file(h.ruta)!.async('string');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const filas: string[][] = [];
    doc.querySelectorAll('sheetData row').forEach((row) => {
      const f: string[] = [];
      row.querySelectorAll('c').forEach((c) => {
        const ref = c.getAttribute('r') ?? ''; const letras = ref.replace(/\d+/g, '');
        let idx = 0; for (const ch of letras) idx = idx * 26 + (ch.charCodeAt(0) - 64); idx--;
        const t = c.getAttribute('t'); const v = c.querySelector('v')?.textContent ?? c.querySelector('is t')?.textContent ?? '';
        let val = t === 's' ? shared[Number(v)] ?? '' : v;
        if (!t && v && fechaStyles.has(Number(c.getAttribute('s')))) val = desdeSerial(Number(v));
        f[idx] = val.trim();
      });
      filas.push(Array.from(f, (x) => x ?? ''));
    });
    salida[h.nombre] = filas;
  }
  return salida;
};

/** Compatibilidad: lee la primera hoja del libro. */
export const leerHoja = async (file: File): Promise<string[][]> => Object.values(await leerLibro(file))[0] ?? [];

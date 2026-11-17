'use client';
import { prgActual } from '@/lib/inmuebles/dominio/motor';
import { useEffect, useMemo, useState } from 'react';
import { ACT, ETAPAS, ETAPA_CORTA } from '@/lib/inmuebles/dominio/actividades';
import { fmt } from '@/lib/inmuebles/dominio/calendario';
import { etapaAlcanzada, puedeCargar, puedeRevisar, TIPO_DOC, tiposDelCaso, ultimoDoc, type TipoDocumento } from '@/lib/inmuebles/dominio/documentos';
import type { Caso, Documento } from '@/lib/inmuebles/dominio/tipos';
import type { Prerevision } from '@/lib/inmuebles/dominio/prerevision';
import { EQUIPO_NOMBRE } from '@/lib/inmuebles/datos/catalogos';
import { nombreUsuario, useDatos } from '@/components/inmuebles/store';
import { Area, avisar, Boton, Campo, cx, Icon, Modal, Pildora } from './ui';

export const DOC_ESTILO: Record<Documento['estado'], string> = { 'POR REVISAR': 'bg-amber-50 text-amber-800', REVISADO: 'bg-green-50 text-green-700', FALTA: 'bg-red-50 text-red-700', RECHAZADO: 'bg-red-50 text-red-700' };
export const DOC_TXT: Record<Documento['estado'], string> = { 'POR REVISAR': 'Por revisar', REVISADO: 'Revisado', FALTA: 'Falta / incompleto', RECHAZADO: 'Rechazado' };
const quien = (q: string) => (q === 'LOCATARIO' ? 'Locatario (portal)' : EQUIPO_NOMBRE[q] ?? q);
const ARCHIVOS_DB = 'gpa-archivos-documentales';
const ARCHIVOS_STORE = 'archivos';
const abrirArchivos = () => new Promise<IDBDatabase>((ok, mal) => { const r = indexedDB.open(ARCHIVOS_DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ARCHIVOS_STORE); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
// En Nodex los documentos del locatario no se guardan en el navegador (el prototipo usaba IndexedDB):
// el archivo sube a Azure en la etapa 3; mientras tanto solo se registra el documento en el caso
const guardarArchivo = async (_key: string, _file: File) => {};
const obtenerArchivo = async (key: string) => { const db = await abrirArchivos(); return new Promise<Blob | undefined>((ok) => { const q = db.transaction(ARCHIVOS_STORE).objectStore(ARCHIVOS_STORE).get(key); q.onsuccess = () => ok(q.result as Blob | undefined); q.onerror = () => ok(undefined); }); };
export function EnlacesArchivo({ doc }: { doc: Documento }) {
  const [url, setUrl] = useState<string | null>(doc.dataUrl ?? null);
  useEffect(() => { let creada: string | null = null; let viva = true; if (doc.dataUrl) { setUrl(doc.dataUrl); return; } if (!doc.archivoKey) { setUrl(null); return; } void obtenerArchivo(doc.archivoKey).then((blob) => { if (!viva || !blob) return; creada = URL.createObjectURL(blob); setUrl(creada); }); return () => { viva = false; if (creada) URL.revokeObjectURL(creada); }; }, [doc.dataUrl, doc.archivoKey]);
  return url ? <span className="inline-flex items-center gap-2"><a href={url} target="_blank" rel="noreferrer" className="font-medium text-primario hover:underline">Previsualizar</a><a href={url} download={doc.nombreArchivo} className="font-medium text-primario hover:underline">Descargar</a></span> : <span className="text-[11px] text-tinta-tenue">Archivo de ejemplo sin contenido disponible</span>;
}

/** Guarda el archivo y lo registra como nueva versión del documento en el caso. */
export const subirArchivo = async (caso: Caso, tipo: string, file: File, usuarioId: string, hoy: string, subirDocumento: (codigo: string, doc: Omit<Documento, 'id'>) => Promise<boolean>) => {
  const archivoKey = `${caso.codigo}/${Date.now()}-${file.name}`;
  await guardarArchivo(archivoKey, file);
  return subirDocumento(caso.codigo, { tipo, nombreArchivo: file.name, tamanoKb: Math.round(file.size / 1024), origen: 'GPA', cargadoPor: usuarioId, fechaCarga: hoy, estado: TIPO_DOC[tipo]?.revisa ? 'POR REVISAR' : 'REVISADO', archivoKey });
};
/** La minuta se trabaja en Word: es el único documento que admite .doc y .docx. */
const CON_WORD = ['minuta', 'minuta-notaria', 'escritura-firmada', 'formato-buen-registro'];

/** Botón para cargar un archivo (PDF, JPG o PNG hasta 10 MB) como nueva versión del tipo de documento. */
export function CargarDocumento({ caso, tipo, etiqueta = 'Cargar', compacto = false }: { caso: Caso; tipo: string; etiqueta?: string; compacto?: boolean }) {
  const { subirDocumento, usuario, hoy } = useDatos();
  const subir = (file?: File | null) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return avisar('El archivo supera 10 MB.', 'error');
    const word = CON_WORD.includes(tipo);
    if (!(word ? /\.(pdf|jpe?g|png|docx?)$/i : /\.(pdf|jpe?g|png)$/i).test(file.name)) return avisar(word ? 'Solo Word, PDF, JPG o PNG.' : 'Solo PDF, JPG o PNG.', 'error');
    void subirArchivo(caso, tipo, file, usuario?.id ?? '', hoy, subirDocumento).then((ok) => { if (!ok) return; avisar(`${file.name} cargado${TIPO_DOC[tipo]?.revisa ? '; queda por revisar' : ''}.`); }).catch(() => avisar('No se pudo guardar el archivo en el repositorio del navegador.', 'error'));
  };
  return <label className={cx('inline-flex cursor-pointer items-center gap-1 rounded-md border border-borde font-medium text-primario hover:bg-primario-suave', compacto ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs')}><Icon n="upload" className="h-3.5 w-3.5" />{etiqueta}<input type="file" accept={CON_WORD.includes(tipo) ? '.doc,.docx,.pdf,.jpg,.jpeg,.png' : '.pdf,.jpg,.jpeg,.png'} className="hidden" onChange={(e) => { subir(e.target.files?.[0]); e.target.value = ''; }} /></label>;
}

/**
 * Documentos aportados por Banco (Mercurio). Se anexan y clasifican todos los archivos que hagan falta y se guarda UNA
 * sola vez: queda una línea en la trazabilidad y, si la revisión queda completa con faltantes, un aviso al banco que
 * nombra cada documento. Lo pendiente deja la alerta, pero nunca bloquea la llamada.
 */
function CargarMercurio({ caso, editable }: { caso: Caso; editable: boolean }) {
  const { subirDocumento, actualizarDatos, usuario, hoy } = useDatos();
  const cesionOriginal = caso.cesionAplica == null ? caso.mercurio?.cesion === true || caso.mercurio?.cesion === false ? 'SI' : 'PENDIENTE' : caso.cesionAplica ? 'SI' : 'NO';
  const [cesion, setCesion] = useState<'PENDIENTE' | 'NO' | 'SI'>(cesionOriginal);
  const [ocupado, setOcupado] = useState(false);
  const [anexos, setAnexos] = useState<{ file: File; tipo: string }[]>([]);
  const [noAportados, setNoAportados] = useState<Set<string>>(() => new Set(caso.mercurioNoAportado ?? []));
  const tiposBanco = [
    ['mercurio-contrato', 'Contrato (puede haber más de uno)'],
    ['mercurio-escritura', 'Escritura (puede haber más de una)'],
    ['mercurio-anexo', 'Anexo de iniciación'],
    ['mercurio-cesion', 'Cesión del contrato (solo cuando aplica)'],
  ];
  const nombreDe = (id: string) => (tiposBanco.find((t) => t[0] === `mercurio-${id}` || t[0] === id)?.[1] ?? id).split(' (')[0];
  const tipoSugerido = (nombre: string) => {
    const s = nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    if (s.includes('cesion')) return 'mercurio-cesion';
    if (s.includes('anexo') || s.includes('iniciacion')) return 'mercurio-anexo';
    if (s.includes('escrit')) return 'mercurio-escritura';
    if (s.includes('contrato')) return 'mercurio-contrato';
    return '';
  };
  const agregar = (fs: File[]) => {
    const malos = fs.filter((f) => f.size > 10 * 1024 * 1024 || !/\.(pdf|jpe?g|png)$/i.test(f.name));
    if (malos.length) avisar(`${malos.map((f) => f.name).join(', ')}: usa PDF, JPG o PNG de hasta 10 MB.`, 'error');
    setAnexos((a) => [...a, ...fs.filter((f) => !malos.includes(f)).map((file) => ({ file, tipo: tipoSugerido(file.name) }))]);
  };
  const aplica = (id: string) => id !== 'cesion' || cesion !== 'NO';
  const cargadoAntes = (id: string) => (id === 'cesion' ? caso.mercurio?.cesion === true : !!caso.mercurio?.[id as 'contrato' | 'escritura' | 'anexo']);
  const enAnexos = (id: string) => anexos.some((a) => a.tipo === `mercurio-${id}`);
  const estadoDe = (id: string): 'Cargado' | 'No aportado' | 'Pendiente' | 'No aplica' => (!aplica(id) ? 'No aplica' : cargadoAntes(id) || enAnexos(id) ? 'Cargado' : noAportados.has(id) ? 'No aportado' : 'Pendiente');
  const ids = ['contrato', 'escritura', 'anexo', 'cesion'];
  const pendientes = ids.filter((id) => estadoDe(id) === 'Pendiente' && (id !== 'cesion' || cesion === 'SI'));
  const cesionPorDefinir = cesion === 'PENDIENTE';
  const noAp = ids.filter((id) => estadoDe(id) === 'No aportado');
  const sinClasificar = anexos.filter((a) => !a.tipo).length;
  const completa = !pendientes.length && !cesionPorDefinir;
  const hayCambios = anexos.length > 0 || cesion !== cesionOriginal || [...noAportados].sort().join() !== [...(caso.mercurioNoAportado ?? [])].sort().join();
  const guardar = async () => {
    if (sinClasificar) return avisar('Clasifica cada archivo antes de guardar.', 'error');
    setOcupado(true);
    try {
      for (const [i, { file, tipo }] of anexos.entries()) {
        const archivoKey = `${caso.codigo}/${Date.now()}-${i}-${file.name}`;
        await guardarArchivo(archivoKey, file);
        if (!(await subirDocumento(caso.codigo, { tipo, nombreArchivo: file.name, tamanoKb: Math.round(file.size / 1024), origen: 'GPA', cargadoPor: usuario?.id ?? '', fechaCarga: hoy, estado: 'REVISADO', archivoKey }))) return;
      }
      const ant = caso.mercurio ?? { contrato: false, escritura: false, anexo: false, cesion: null };
      const m = { ...ant, contrato: ant.contrato || enAnexos('contrato'), escritura: ant.escritura || enAnexos('escritura'), anexo: ant.anexo || enAnexos('anexo'), cesion: enAnexos('cesion') ? true : cesion === 'PENDIENTE' ? ant.cesion : cesion === 'SI' ? (ant.cesion === true ? true : false) : null };
      const noEncontrados = noAp.filter((id) => id !== 'cesion' || cesion === 'SI');
      const cesionAplica = enAnexos('cesion') || cesion === 'SI' ? true : cesion === 'NO' ? false : caso.cesionAplica ?? null;
      const cargados = ids.filter((id) => estadoDe(id) === 'Cargado').map(nombreDe);
      const partes = [cargados.length && `cargados: ${cargados.join(', ')}`, noEncontrados.length && `no encontrados: ${noEncontrados.map(nombreDe).join(', ')}`, pendientes.length && `pendientes: ${pendientes.map(nombreDe).join(', ')}`, cesionPorDefinir && 'cesión por definir'].filter(Boolean);
      if (!(await actualizarDatos(caso.codigo, { mercurio: m, mercurioNoAportado: noEncontrados, cesionAplica, mercurioRevisionCompleta: completa }, `Revisión de Mercurio ${completa ? 'completada' : 'guardada'}: ${partes.join(' · ') || 'sin cambios'}.`))) return;
      avisar(completa ? (noEncontrados.length ? `Revisión guardada. Se avisó al banco que faltan: ${noEncontrados.map(nombreDe).join(', ')}.` : 'Revisión de Mercurio completa.') : 'Avance guardado. La alerta sigue hasta completar la revisión.');
      setAnexos([]);
    } finally { setOcupado(false); }
  };
  return <div className="rounded-lg border border-primario/30 bg-primario-suave/30 p-4">
    <div className="flex flex-wrap items-center gap-3"><div className="min-w-0 flex-1"><div className="font-semibold">1. Documentos aportados por Banco</div><p className="mt-0.5 text-xs text-tinta-suave">Anexa de una vez lo que descargaste de Mercurio, clasifica cada archivo y guarda al final. No bloquea la llamada al locatario.</p></div>
      {editable && <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-primario px-3 py-2 text-sm font-semibold text-white"><Icon n="upload" className="h-4 w-4" />Anexar archivos<input type="file" multiple accept=".pdf,.jpg,.jpeg,.png" className="hidden" disabled={ocupado} onChange={(e) => { agregar(Array.from(e.target.files ?? [])); e.target.value = ''; }} /></label>}
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs"><span className="font-medium">¿Aplica cesión?</span><select disabled={!editable} value={cesion} onChange={(e) => setCesion(e.target.value as 'PENDIENTE' | 'NO' | 'SI')} className="rounded-md border border-borde bg-white px-2 py-1"><option value="PENDIENTE">Por confirmar</option><option value="NO">No aplica</option><option value="SI">Sí, aplica</option></select></div>
    <div className="mt-3 overflow-x-auto rounded-md border border-borde bg-white">
      <table className="w-full text-xs">
        <thead className="bg-fondo text-left text-tinta-suave"><tr>{['Documento', 'Estado', 'Fecha de carga', 'Cargó', 'Archivo', ''].map((h) => <th key={h} className="px-3 py-1.5 font-medium">{h}</th>)}</tr></thead>
        <tbody>{tiposBanco.map(([tipo, nombre]) => {
          const id = tipo.replace('mercurio-', ''); const est = estadoDe(id); const doc = ultimoDoc(caso, tipo);
          return <tr key={tipo} className="border-t border-borde-suave">
            <td className="px-3 py-1.5">{nombre}</td>
            <td className="px-3 py-1.5"><span className={cx('rounded px-1.5 py-0.5 font-medium', est === 'Cargado' ? 'bg-green-50 text-green-700' : est === 'No aportado' ? 'bg-red-50 text-red-700' : est === 'Pendiente' ? 'bg-amber-50 text-amber-800' : 'bg-fondo text-tinta-tenue')}>{est}{enAnexos(id) && !cargadoAntes(id) ? ' · sin guardar' : ''}</span></td>
            <td className="px-3 py-1.5 tabular-nums">{doc ? fmt(doc.fechaCarga.slice(0, 10)) : '—'}</td>
            <td className="px-3 py-1.5">{doc ? nombreUsuario(doc.cargadoPor) : '—'}</td>
            <td className="px-3 py-1.5">{doc ? <EnlacesArchivo doc={doc} /> : '—'}</td>
            <td className="px-3 py-1.5 text-right">{editable && (est === 'Pendiente' || est === 'No aportado') && <label className="inline-flex items-center gap-1.5 whitespace-nowrap"><input type="checkbox" checked={noAportados.has(id)} onChange={(e) => setNoAportados((s) => { const n = new Set(s); e.target.checked ? n.add(id) : n.delete(id); return n; })} />No está en Mercurio</label>}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    {anexos.length > 0 && <div className="mt-3 space-y-1.5 rounded-md border border-borde bg-white p-3">
      <div className="text-xs font-semibold">Archivos por guardar ({anexos.length})</div>
      {anexos.map((a, i) => <div key={`${a.file.name}-${i}`} className="grid items-center gap-2 text-xs sm:grid-cols-[minmax(0,1fr)_minmax(220px,0.8fr)_auto]"><span className="truncate">{a.file.name} · {Math.round(a.file.size / 1024)} KB</span><select value={a.tipo} onChange={(e) => setAnexos((x) => x.map((y, j) => (j === i ? { ...y, tipo: e.target.value } : y)))} className={cx('rounded border px-2 py-1', a.tipo ? 'border-borde' : 'border-red-300 bg-red-50')}><option value="">¿Qué documento es?</option>{tiposBanco.map(([t, n]) => <option key={t} value={t}>{n}</option>)}</select><button type="button" onClick={() => setAnexos((x) => x.filter((_, j) => j !== i))} className="text-tinta-tenue hover:text-rojo" aria-label={`Quitar ${a.file.name}`}><Icon n="x" className="h-3.5 w-3.5" /></button></div>)}
    </div>}
    {editable && hayCambios && <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md bg-white p-2.5 text-xs">
      <span className="text-tinta-suave">{completa ? (noAp.length ? <>Al guardar se avisa a Marbel y Michael que faltan: <b className="text-rojo">{noAp.map(nombreDe).join(', ')}</b>.</> : 'Al guardar queda completa la revisión.') : <>Falta: <b>{[...pendientes.map(nombreDe), ...(cesionPorDefinir ? ['definir si aplica cesión'] : [])].join(', ')}</b>. Puedes guardar el avance; el aviso al banco sale cuando termines.</>}</span>
      <Boton disabled={ocupado || sinClasificar > 0} onClick={() => void guardar()}>{ocupado ? 'Guardando…' : completa ? 'Guardar revisión' : 'Guardar avance'}</Boton>
    </div>}
    {caso.mercurioRevisionCompleta ? <p className="mt-2 rounded-md bg-green-50 p-2 text-xs text-green-800">Revisión de Mercurio completada.</p> : <p className="mt-2 rounded-md bg-amber-50 p-2 text-xs text-amber-900">Revisión de Mercurio pendiente. La alerta sigue hasta completarla; no bloquea la llamada.</p>}
  </div>;
}

/**
 * Revisión con checklist: quien revisa marca cada criterio del tipo de documento.
 * Todos cumplidos → REVISADO. Si alguno no se cumple → Falta/incompleto o Rechazado, y la observación (que ve
 * el locatario en el portal cuando es un documento suyo) se arma con lo que no cumple.
 */
const PRE_ESTILO: Record<string, string> = { 'PRE-APROBADO': 'bg-green-50 text-green-700', DEVUELTO: 'bg-red-50 text-red-700', EXCEPCION: 'bg-amber-50 text-amber-800' };
/** Etiqueta corta del resultado de la pre-revisión automática. */
export const etiquetaPre = (p: Prerevision) => (p.resultado === 'PRE-APROBADO' ? (p.muestraControl ? 'Pre-aprobado · muestra de control' : 'Pre-aprobado (automático)') : p.resultado === 'DEVUELTO' ? 'Devuelto automáticamente' : 'Excepción: revisa la abogada');
export const PildoraPre = ({ p }: { p: Prerevision }) => <Pildora className={PRE_ESTILO[p.resultado]}><Icon n="sparkle" className="h-3 w-3" />{etiquetaPre(p)}</Pildora>;

/** Lo que encontró la pre-revisión automática: cada validación con ✓ o ✗ y su detalle. */
export function ResultadoPre({ p, compacto }: { p: Prerevision; compacto?: boolean }) {
  const lista = compacto ? p.hallazgos.filter((h) => !h.ok) : p.hallazgos;
  return (
    <div className={cx('rounded-lg border p-2.5 text-xs', p.resultado === 'PRE-APROBADO' ? 'border-green-200 bg-green-50/50' : p.resultado === 'DEVUELTO' ? 'border-red-200 bg-red-50/50' : 'border-amber-200 bg-amber-50/50')}>
      <div className="flex flex-wrap items-center gap-2"><PildoraPre p={p} /><span className="text-tinta-suave">{p.motivo}</span></div>
      {lista.length > 0 && <ul className="mt-1.5 space-y-0.5">{lista.map((h) => <li key={h.criterio} className={h.ok ? 'text-green-800' : h.tipo === 'objetivo' ? 'text-red-700' : 'text-amber-800'}>{h.ok ? '✓' : '✗'} <b className="font-medium">{h.criterio}:</b> {h.detalle}</li>)}</ul>}
      {p.lectura === 'SIMULADA' && <div className="mt-1 text-[10.5px] text-tinta-tenue">Versión de pruebas: la lectura del documento es simulada. En producción la hace el servicio de lectura de documentos en el servidor.</div>}
    </div>
  );
}

export function RevisionChecklist({ caso, doc, onCerrar }: { caso: Caso; doc: Documento; onCerrar: () => void }) {
  const { revisarDocumento } = useDatos();
  const t = TIPO_DOC[doc.tipo];
  const criterios = t?.criterios.length ? t.criterios : ['Documento legible y completo', 'Corresponde al caso'];
  const [marcas, setMarcas] = useState<Record<string, boolean>>(() => doc.checklist ?? {});
  const [estadoNo, setEstadoNo] = useState<'FALTA' | 'RECHAZADO'>('FALTA');
  const [obs, setObs] = useState(doc.observacion ?? '');
  const todos = criterios.every((c) => marcas[c]);
  const noCumple = criterios.filter((c) => !marcas[c]);
  const guardar = async () => {
    if (!(await revisarDocumento(caso.codigo, doc.id, todos ? 'REVISADO' : estadoNo, todos ? undefined : obs.trim() || `No cumple: ${noCumple.join('; ').toLowerCase()}.`, Object.fromEntries(criterios.map((c) => [c, !!marcas[c]]))))) return;
    avisar(todos ? 'Documento revisado: cumple el checklist.' : `Documento marcado como ${estadoNo === 'FALTA' ? 'faltante o incompleto' : 'rechazado'}.`);
    onCerrar();
  };
  return (
    <Modal abierto onCerrar={onCerrar} titulo={`Revisar: ${t?.nombre ?? doc.tipo}`} pie={<><Boton v="secundario" onClick={onCerrar}>Cancelar</Boton><Boton v={todos ? 'primario' : 'peligro'} icono={todos ? 'check' : 'x'} onClick={guardar}>{todos ? 'Marcar revisado' : estadoNo === 'FALTA' ? 'Guardar como faltante' : 'Rechazar'}</Boton></>}>
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-lg bg-fondo p-3 text-sm">
          <Icon n="file" className="h-5 w-5 text-tinta-tenue" />
          <div className="min-w-0 flex-1"><div className="truncate font-medium">{doc.nombreArchivo}</div><div className="text-xs text-tinta-tenue">Contrato {caso.contratos[0]} · {prgActual(caso)} · {doc.origen === 'PORTAL' ? 'cargado por el locatario' : `cargado por ${nombreUsuario(doc.cargadoPor)}`} el {fmt(doc.fechaCarga.slice(0, 10))}</div></div>
          <EnlacesArchivo doc={doc} />
        </div>
        {doc.prerevision && <div><div className="mb-1 text-xs font-semibold text-tinta-suave">Lo que encontró la pre-revisión automática</div><ResultadoPre p={doc.prerevision} /></div>}
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-tinta-suave"><span>Checklist de revisión</span><button className="font-medium text-primario hover:underline" onClick={() => setMarcas(Object.fromEntries(criterios.map((c) => [c, !todos])))}>{todos ? 'Desmarcar todo' : 'Marcar todo'}</button></div>
          <ul className="space-y-1.5">
            {criterios.map((c) => (
              <li key={c}><label className={cx('flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm', marcas[c] ? 'border-green-200 bg-green-50' : 'border-borde')}>
                <input type="checkbox" checked={!!marcas[c]} onChange={(e) => setMarcas({ ...marcas, [c]: e.target.checked })} className="h-4 w-4" />{c}
              </label></li>
            ))}
          </ul>
        </div>
        {!todos && (
          <div className="space-y-2 rounded-lg border border-red-200 bg-red-50/50 p-3">
            <div className="flex gap-2">{(['FALTA', 'RECHAZADO'] as const).map((e) => <button key={e} onClick={() => setEstadoNo(e)} className={cx('rounded-full px-3 py-1 text-xs font-medium', estadoNo === e ? 'bg-rojo text-white' : 'bg-white ring-1 ring-borde')}>{e === 'FALTA' ? 'Falta / incompleto' : 'Rechazado'}</button>)}</div>
            <Campo etiqueta={t?.carga.includes('LOCATARIO') ? '¿Qué debe corregir o enviar el locatario? (lo verá en el portal)' : '¿Qué debe corregirse?'} ayuda="Si no escribes nada, se usan los criterios no cumplidos.">
              <Area value={obs} onChange={(e) => setObs(e.target.value)} placeholder={`No cumple: ${noCumple.join('; ').toLowerCase()}.`} />
            </Campo>
                      </div>
        )}
      </div>
    </Modal>
  );
}

/** Fila de un tipo de documento en el repositorio del caso. */
function FilaDocumento({ caso, t, editable, destacar }: { caso: Caso; t: TipoDocumento; editable: boolean; destacar?: boolean }) {
  const { usuario } = useDatos();
  const [rev, setRev] = useState<Documento | null>(null);
  const [verVersiones, setVerVersiones] = useState(false);
  const versiones = caso.documentos.filter((d) => d.tipo === t.id).reverse();
  const doc = versiones[0];
  const cargar = editable && puedeCargar(t, usuario);
  const revisar = editable && doc && puedeRevisar(t, usuario);
  return (
    <div className={cx('px-4 py-3', destacar && 'bg-primario-suave/40')}>
      <div className="flex flex-wrap items-center gap-3">
        <Icon n="file" className={cx('h-5 w-5', doc ? 'text-primario' : 'text-tinta-tenue')} />
        <div className="min-w-[220px] flex-1">
          <div className="text-sm font-medium">{t.nombre}{t.obligatorio ? <span className="ml-1.5 text-[11px] font-normal text-rojo">obligatorio</span> : <span className="ml-1.5 text-[11px] font-normal text-tinta-tenue">opcional</span>}{t.vigencia && <span className="ml-1.5 rounded bg-amber-50 px-1 text-[10.5px] font-normal text-amber-800">vigencia: {t.vigencia}</span>}</div>
          <div className="text-[11px] text-tinta-tenue">Carga: {t.carga.map(quien).join(' o ')} · {t.revisa ? `Revisa: ${EQUIPO_NOMBRE[t.revisa]} con checklist` : 'Queda como soporte (sin revisión)'}{t.actividades.length > 0 && ` · en ${t.actividades.map((a) => ACT[a].nombre).slice(0, 2).join(', ')}`}</div>
          {doc && <div className="mt-0.5 text-xs text-tinta-suave">{doc.nombreArchivo} ({doc.tamanoKb} KB) · {doc.origen === 'PORTAL' ? 'locatario (portal)' : nombreUsuario(doc.cargadoPor)} · {fmt(doc.fechaCarga.slice(0, 10))}{doc.revisadoPor && ` · revisó ${nombreUsuario(doc.revisadoPor)} el ${fmt(doc.fechaRevision)}`}</div>}
          {t.id === 'boleta-registro' && !caso.escritura.turno && ['pago-rentas', 'programacion-funcionario'].includes(caso.actividadId) && <div className="mt-0.5 text-xs text-ambar">Registra el turno en el panel de gestión: sin turno no pasa a Seguimiento Registro EP.</div>}
          {doc?.observacion && doc.estado !== 'REVISADO' && <div className="mt-0.5 text-xs text-rojo">{doc.observacion}</div>}
          {doc?.prerevision && doc.estado === 'POR REVISAR' && <div className="mt-1"><ResultadoPre p={doc.prerevision} compacto /></div>}
          {doc?.checklist &&<div className="mt-1 flex flex-wrap gap-1">{Object.entries(doc.checklist).map(([c, v]) => <span key={c} className={cx('rounded px-1.5 py-0.5 text-[10.5px]', v ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700')}>{v ? '✓' : '✗'} {c}</span>)}</div>}
        </div>
        {doc ? (doc.prerevision && doc.revisadoPor === 'pre-revision' ? <PildoraPre p={doc.prerevision} /> : <Pildora className={DOC_ESTILO[doc.estado]}>{DOC_TXT[doc.estado]}</Pildora>) : <Pildora className={t.obligatorio ? 'bg-slate-100 text-slate-600' : 'bg-white text-tinta-tenue ring-1 ring-borde'}>Sin cargar</Pildora>}
        <div className="flex items-center gap-1.5">
          {doc && <EnlacesArchivo doc={doc} />}
          {revisar && <Boton v={doc.estado === 'POR REVISAR' ? 'primario' : 'fantasma'} icono="check" className="h-7 px-2.5 text-xs" onClick={() => setRev(doc)}>{doc.estado === 'POR REVISAR' ? 'Revisar' : 'Revisar de nuevo'}</Boton>}
          {cargar && <CargarDocumento caso={caso} tipo={t.id} etiqueta={doc ? 'Nueva versión' : 'Cargar'} />}
        </div>
      </div>
      {versiones.length > 1 && <button className="mt-1 pl-8 text-[11px] font-medium text-primario hover:underline" onClick={() => setVerVersiones(!verVersiones)}>{verVersiones ? 'Ocultar' : 'Ver'} {versiones.length - 1} {versiones.length === 2 ? 'versión anterior' : 'versiones anteriores'}</button>}
      {verVersiones && <ul className="mt-1 space-y-1 pl-8 text-[11px] text-tinta-suave">{versiones.slice(1).map((v) => <li key={v.id} className="flex flex-wrap items-center gap-x-2">{fmt(v.fechaCarga.slice(0, 10))} · {v.nombreArchivo} · {DOC_TXT[v.estado]}{v.observacion ? ` · ${v.observacion}` : ''}<EnlacesArchivo doc={v} /></li>)}</ul>}
      {rev && <RevisionChecklist caso={caso} doc={rev} onCerrar={() => setRev(null)} />}
    </div>
  );
}

/**
 * Repositorio documental del caso: todos los documentos del proceso agrupados por etapa. Arriba, los que pide
 * la actividad actual. Las etapas futuras se muestran plegadas («se cargan más adelante»).
 */
export function RepositorioCaso({ caso, editable }: { caso: Caso; editable: boolean }) {
  const tipos = tiposDelCaso(caso);
  const actuales = tipos.filter((t) => t.actividades.includes(caso.actividadId));
  const iActual = ETAPAS.indexOf(ACT[caso.actividadId].etapa);
  const [abiertas, setAbiertas] = useState<Set<string>>(() => new Set(ETAPAS.filter((_, i) => i <= iActual)));
  const resumen = useMemo(() => ETAPAS.map((e) => {
    const ts = tipos.filter((t) => t.etapa === e && t.obligatorio && t.id !== 'otro');
    return { e, total: ts.length, cargados: ts.filter((t) => ultimoDoc(caso, t.id)).length, ok: ts.filter((t) => { const d = ultimoDoc(caso, t.id); return d && (d.estado === 'REVISADO' || !t.revisa); }).length };
  }), [caso, tipos]);
  // En CONTACTO CON EL LOCATARIO solo se muestran los documentos que aporta el cliente en esta etapa (sin etapas futuras).
  // De Escrituración en adelante se ven todos los documentos del caso.
  if (ACT[caso.actividadId].etapa === 'CONTACTO CON EL LOCATARIO') {
    const delCliente = tipos.filter((t) => t.etapa === 'CONTACTO CON EL LOCATARIO' && t.carga.includes('LOCATARIO') && t.id !== 'otro');
    return (
      <div className="space-y-4">
        <CargarMercurio caso={caso} editable={editable} />
        <div className="overflow-hidden rounded-lg border border-borde">
          <div className="bg-fondo px-4 py-2 text-sm font-semibold">Documentos aportados por locatario <span className="font-normal text-tinta-tenue">· {delCliente.filter((t) => ultimoDoc(caso, t.id)).length} de {delCliente.length} recibidos</span></div>
          <div className="divide-y divide-borde-suave">{delCliente.map((t) => <FilaDocumento key={t.id} caso={caso} t={t} editable={editable} />)}</div>
        </div>
        <p className="text-xs text-tinta-tenue">PDF, JPG o PNG hasta 10 MB. Cada carga queda como una versión y pasa por la pre-revisión automática.</p>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        {resumen.map((r, i) => (
          <button key={r.e} onClick={() => { const s = new Set(abiertas); s.has(r.e) ? s.delete(r.e) : s.add(r.e); setAbiertas(s); }} className={cx('rounded-lg border px-3 py-2 text-left', i === iActual ? 'border-primario bg-primario-suave/50' : 'border-borde', i > iActual && 'opacity-60')}>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-tinta-suave">{ETAPA_CORTA[r.e]}</div>
            <div className="text-sm"><b className="tabular-nums">{r.ok}</b><span className="text-tinta-tenue"> / {r.total} obligatorios listos</span></div>
            <div className="mt-1 h-1 rounded-full bg-fondo"><div className="h-full rounded-full bg-green-600" style={{ width: `${r.total ? (r.ok / r.total) * 100 : 0}%` }} /></div>
          </button>
        ))}
      </div>
      {actuales.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-primario/40">
          <div className="bg-primario-suave px-4 py-2 text-sm font-semibold text-primario">Documentos de la actividad actual · {ACT[caso.actividadId].nombre}</div>
          <div className="divide-y divide-borde-suave">{actuales.map((t) => <FilaDocumento key={t.id} caso={caso} t={t} editable={editable} destacar />)}</div>
        </div>
      )}
      {ETAPAS.map((e, i) => {
        const ts = tipos.filter((t) => t.etapa === e && (t.id !== 'otro' || i === 0));
        const abierta = abiertas.has(e);
        return (
          <div key={e} className="rounded-lg border border-borde">
            <button className="flex w-full items-center justify-between px-4 py-2.5 text-left" onClick={() => { const s = new Set(abiertas); abierta ? s.delete(e) : s.add(e); setAbiertas(s); }}>
              <span className="text-sm font-semibold">{e}<span className="ml-2 text-xs font-normal text-tinta-tenue">{ts.length} tipos · {i > iActual ? 'se cargan más adelante' : `${ts.filter((t) => ultimoDoc(caso, t.id)).length} cargados`}</span></span>
              <Icon n={abierta ? 'up' : 'down'} className="h-4 w-4 text-tinta-tenue" />
            </button>
            {abierta && <div className="divide-y divide-borde-suave border-t border-borde-suave">{ts.map((t) => <FilaDocumento key={t.id} caso={caso} t={t} editable={editable && (etapaAlcanzada(caso, t) || t.id === 'otro')} />)}</div>}
          </div>
        );
      })}
      <p className="text-xs text-tinta-tenue">PDF, JPG o PNG hasta 10 MB. Cada carga queda como una versión; en producción el archivo se guarda en SharePoint y solo se descarga desde la plataforma.</p>
    </div>
  );
}

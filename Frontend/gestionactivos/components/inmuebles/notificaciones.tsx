'use client';
import { useState } from 'react';
import { ACT } from '@/lib/inmuebles/dominio/actividades';
import { fmt } from '@/lib/inmuebles/dominio/calendario';
import { armarCorreo, documentosPendientes, PLANTILLAS, plantillaPedirDocumentos, yaEnviada, type CorreoArmado, type DatosNotaria, type IdPlantilla } from '@/lib/inmuebles/dominio/notificaciones';
import { tiposDelCaso, ultimoDoc } from '@/lib/inmuebles/dominio/documentos';
import type { Caso } from '@/lib/inmuebles/dominio/tipos';
import { COM, NOTARIAS } from '@/lib/inmuebles/datos/catalogos';
import { descargar } from '@/lib/inmuebles/datos/excel';
import { generarAdjunto } from '@/lib/inmuebles/datos/formatos';
import { correoHtml } from '@/lib/inmuebles/datos/correo-html';
import { useDatos, usuarioRegistrado } from '@/components/inmuebles/store';
import { avisar, Boton, cx, Icon, Modal, Pildora } from './ui';

/** Datos de la notaría del caso para las plantillas (catálogo + lo registrado en la escritura). */
export const notariaDelCaso = (c: Caso): DatosNotaria => {
  const n = NOTARIAS.find((x) => x.id === c.escritura.notariaId);
  return { nombre: n?.nombre ?? c.escritura.notariaNombre, telefonos: c.escritura.notariaTelefonos ?? n?.telefonos, correo: c.escritura.notariaCorreo ?? n?.correo, protocolista: c.escritura.protocolista, direccion: c.escritura.notariaDireccion ?? n?.direccion };
};

export const correoDe = (id: IdPlantilla, c: Caso, extra: { matriculas?: string[]; anexos?: string[]; observacion?: string } = {}) => armarCorreo(id, c, notariaDelCaso(c), { comercial: c.comerciales.map((k) => COM[k]?.correo ?? ''), firma: firmaDe(c.analistaId), ...extra });
/** Firma de la analista del caso (nombre, cargo y correo), como en los correos reales. */
export const firmaDe = (id?: string | null) => { const u = usuarioRegistrado(id); return u ? { nombre: u.nombre, cargo: u.cargo, correo: u.correo } : undefined; };

/**
 * Cuerpo del correo tal cual lo recibe el cliente: la plantilla HTML original (logos, imágenes y formato) llena con
 * los datos del caso. Si no hay plantilla HTML (aviso al banco) o el registro es antiguo, muestra el texto.
 */
export function MarcoCorreo({ plantilla, valores, texto, alto = 520 }: { plantilla: string; valores?: Record<string, string | string[]>; texto?: string; alto?: number }) {
  const html = valores ? correoHtml(plantilla, valores) : null;
  const [h, setH] = useState(alto);
  if (!html) return texto ? <pre className="max-h-[260px] overflow-auto whitespace-pre-wrap px-3 font-sans text-[13px] leading-relaxed text-tinta">{texto}</pre> : null;
  return (
    <div className="overflow-auto bg-[#f4f4f4]" style={{ maxHeight: alto }}>
      <iframe title="Vista del correo" srcDoc={html} sandbox="allow-same-origin allow-popups" className="block w-full border-0 bg-white" style={{ height: h }} onLoad={(e) => { const d = e.currentTarget.contentDocument; if (d) setH(Math.max(200, d.documentElement.scrollHeight + 8)); }} />
    </div>
  );
}

/** Vista previa del correo: asunto, destinatarios, cuerpo y adjuntos (descargables, ya prediligenciados). */
export function VistaCorreo({ correo, caso }: { correo: CorreoArmado; caso: Caso }) {
  const bajar = async (nombre: string) => { const b = await generarAdjunto(nombre, caso); if (b) descargar(b, `Contrato ${caso.contratos[0] ?? caso.codigo} - ${nombre}`); };
  return (
    <div className="space-y-2 rounded-lg border border-borde bg-white text-sm">
      <div className="space-y-0.5 border-b border-borde-suave px-3 py-2 text-xs">
        <div><span className="text-tinta-tenue">De:</span> finalizacionesinmuebles@gomezpinedaabogados.com</div>
        <div><span className="text-tinta-tenue">Para:</span> {correo.para.join(', ') || <span className="text-rojo">sin correo</span>}</div>
        {correo.cc.length > 0 && <div><span className="text-tinta-tenue">CC:</span> {correo.cc.join(', ')}</div>}
        <div><span className="text-tinta-tenue">Asunto:</span> <b>{correo.asunto}</b></div>
      </div>
      <MarcoCorreo plantilla={correo.plantilla} valores={correo.valores} texto={correo.cuerpo} />
      {correo.adjuntos.length > 0 && <div className="flex flex-wrap gap-1.5 border-t border-borde-suave px-3 py-2">{correo.adjuntos.map((a) => <button key={a} onClick={() => bajar(a)} className="inline-flex items-center gap-1 rounded-md bg-fondo px-2 py-1 text-xs text-primario hover:underline"><Icon n="download" className="h-3.5 w-3.5" />{a}</button>)}</div>}
      {correo.faltan.length > 0 && <p className="mx-3 mb-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">Faltan datos en el caso: {correo.faltan.join(', ')}. Complétalos en «Datos del caso» antes de enviar, o se enviará con el espacio marcado.</p>}
    </div>
  );
}

/** Modal para enviar una plantilla (registra la notificación en la trazabilidad). */
export function EnviarNotificacion({ caso, id, onCerrar }: { caso: Caso; id: IdPlantilla; onCerrar: () => void }) {
  const { gestionar } = useDatos();
  const [plantilla, setPlantilla] = useState<IdPlantilla>(id);
  const correo = correoDe(plantilla, caso);
  const enviar = async () => {
    if (!correo.para.length) return avisar('El caso no tiene correo del locatario.', 'error');
    const r = await gestionar([caso.codigo], { comentario: `Notificación enviada al locatario: ${PLANTILLAS[plantilla].nombre}.`, notificacion: { plantilla: correo.plantilla, asunto: correo.asunto, para: correo.para, cc: correo.cc, adjuntos: correo.adjuntos, cuerpo: correo.cuerpo, valores: correo.valores, automatica: false } });
    if (r.errores.length) return avisar(r.errores[0].error, 'error');
    avisar('Correo registrado.'); onCerrar();
  };
  return (
    <Modal abierto onCerrar={onCerrar} titulo="Notificar al locatario" pie={<><Boton v="secundario" onClick={onCerrar}>Cancelar</Boton><Boton icono="mail" onClick={enviar}>Enviar correo</Boton></>}>
      <div className="space-y-3">
        <select value={plantilla} onChange={(e) => setPlantilla(e.target.value as IdPlantilla)} className="w-full rounded-lg border border-borde px-3 py-2 text-sm">
          {(Object.keys(PLANTILLAS) as IdPlantilla[]).map((k) => <option key={k} value={k}>{k} · {PLANTILLAS[k].nombre}{yaEnviada(caso, k) ? ' (ya enviada)' : ''}</option>)}
        </select>
        <VistaCorreo correo={correo} caso={caso} />
      </div>
    </Modal>
  );
}

/**
 * Solicitud de documentos al cliente: revisa sola cuáles de los documentos que pide Bancolombia ya están en el caso
 * y deja un botón para pedir los que faltan (notificación inicial, recordatorio o novedad, según el caso).
 */
export function PedirDocumentos({ caso, editable }: { caso: Caso; editable: boolean }) {
  const [abrir, setAbrir] = useState(false);
  const tipos = tiposDelCaso(caso).filter((t) => t.etapa === 'CONTACTO CON EL LOCATARIO' && t.carga.includes('LOCATARIO') && t.id !== 'otro' && (t.obligatorio || t.soloTercero));
  const pend = documentosPendientes(caso);
  const sugerida = plantillaPedirDocumentos(caso);
  const ultimaSol = [...caso.gestiones].reverse().find((g) => ['P1', 'P2', 'P4'].includes(g.notificacion?.plantilla ?? ''));
  return (
    <div className="rounded-lg border border-primario/40 bg-primario-suave/30 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-semibold">Documentos que pide Bancolombia · {tipos.length - pend.length} de {tipos.length} recibidos</div>
          <div className="text-xs text-tinta-suave">Se revisa solo con lo que hay cargado en el caso.{ultimaSol && ` Última solicitud: ${fmt(ultimaSol.fecha.slice(0, 10))} (${ultimaSol.notificacion!.plantilla}).`}</div>
        </div>
        {editable && pend.length > 0 && <Boton icono="mail" onClick={() => setAbrir(true)}>Pedir documentos faltantes ({pend.length})</Boton>}
        {pend.length === 0 && <Pildora className="bg-green-50 text-green-700">Todos recibidos</Pildora>}
      </div>
      <ul className="mt-2 grid gap-x-4 gap-y-0.5 text-xs sm:grid-cols-2">
        {tipos.map((t) => { const d = ultimoDoc(caso, t.id); const ok = d && d.estado !== 'FALTA' && d.estado !== 'RECHAZADO'; return <li key={t.id} className={cx('flex items-start gap-1.5', ok ? 'text-green-800' : d ? 'text-rojo' : 'text-tinta-suave')}><span className="mt-0.5">{ok ? '✓' : d ? '✗' : '○'}</span><span>{t.nombre}{d && !ok && ` · ${d.estado.toLowerCase()}`}</span></li>; })}
      </ul>
      {abrir && <EnviarNotificacion caso={caso} id={sugerida} onCerrar={() => setAbrir(false)} />}
    </div>
  );
}

export const nombreAct = (id: string) => ACT[id]?.nombre ?? id;

'use client';
/**
 * Gestión guiada por actividad: en vez de un formulario general, la persona ve solo lo que corresponde a la actividad
 * en que está el caso. Cada botón registra la gestión, el correo que corresponde, la siguiente llamada y el traslado.
 * Quedan por fuera las actividades de contacto, que tienen su propio bloque de llamada en «Registrar gestión».
 */
import { useMemo, useState } from 'react';
import { diasHabiles, esDiaDeFirma, esSabado, fmt, sumarHabiles } from '@/lib/inmuebles/dominio/calendario';
import { intentosSinContactoEfectivo } from '@/lib/inmuebles/dominio/contactabilidad';
import { TIPO_DOC, ultimoDoc } from '@/lib/inmuebles/dominio/documentos';
import { requiereSeguimiento } from '@/lib/inmuebles/dominio/indicadores';
import type { EntradaGestion } from '@/lib/inmuebles/dominio/motor';
import { plantillaANotaria, type IdPlantilla } from '@/lib/inmuebles/dominio/notificaciones';
import type { Caso, Escritura, ResultadoContacto } from '@/lib/inmuebles/dominio/tipos';
import { ABOGADOS_FIRMA, NOTARIAS, abogadoFirmaDe } from '@/lib/inmuebles/datos/catalogos';
import { nombreUsuario, useDatos } from '@/components/inmuebles/store';
import { CargarDocumento, EnlacesArchivo, subirArchivo } from './documentos';
import { correoDe, VistaCorreo } from './notificaciones';
import { Area, avisar, Boton, Buscable, Campo, cx, Entrada, Icon, Selector, Tarjeta } from './ui';

/** Actividades con gestión guiada: el formulario general queda plegado como «Otra gestión». */
export const ACTIVIDADES_GUIADAS = ['listas-control', 'elaboracion-minuta', 'seguimiento-entrega-minuta', 'primer-vobo', 'coordinacion-firmas', 'firma-locatario', 'segundo-vobo', 'firma-apoderado', 'legalizacion-notaria', 'pago-rentas', 'programacion-funcionario', 'registro-ep', 'buen-registro'];

const URL_SUPERNOTARIADO = 'https://estadotramiteciud.supernotariado.gov.co/Portal/EstadoTramiteCiud/';
const JORNADA = 'Durante la jornada';

const Aviso = ({ tono = 'info', children }: { tono?: 'info' | 'alerta' | 'ok'; children: React.ReactNode }) => <div className={cx('rounded-lg px-3 py-2 text-xs', tono === 'alerta' ? 'bg-amber-50 text-amber-900' : tono === 'ok' ? 'bg-green-50 text-green-800' : 'bg-fondo text-tinta-suave')}>{children}</div>;
const Bloque = ({ titulo, children }: { titulo: string; children: React.ReactNode }) => <div className="space-y-2 rounded-lg border border-borde p-3"><div className="text-xs font-semibold">{titulo}</div>{children}</div>;

/** Lo que ve quien revisa una versión: número, quién, cuándo y descarga. */
function Versiones({ caso, tipo, titulo }: { caso: Caso; tipo: string; titulo: string }) {
  const vs = caso.documentos.filter((d) => d.tipo === tipo);
  if (!vs.length) return <p className="text-[11px] text-tinta-tenue">{titulo}: aún no hay archivos.</p>;
  return (
    <div>
      <div className="text-[11px] font-medium text-tinta-tenue">{titulo}</div>
      <ul className="mt-1 space-y-1">{vs.map((v, i) => <li key={v.id} className={cx('flex flex-wrap items-center gap-x-2 rounded px-2 py-1 text-[11px]', i === vs.length - 1 ? 'bg-primario-suave/50 font-medium' : 'bg-fondo')}><b>V{i + 1}</b><span className="min-w-0 flex-1 truncate">{v.nombreArchivo}</span><span className="text-tinta-tenue">{nombreUsuario(v.cargadoPor)} · {fmt(v.fechaCarga.slice(0, 10))}</span><EnlacesArchivo doc={v} codigo={caso.codigo} /></li>)}</ul>
    </div>
  );
}

export function PanelGuiado({ caso, onGuardado }: { caso: Caso; onGuardado: () => void }) {
  const { gestionar, casos, hoy, usuario, subirDocumento, revisarDocumento } = useDatos();
  const a = caso.actividadId;
  const del = useMemo(() => casos.filter((c) => c.contratos[0] === caso.contratos[0] && c.estado !== 'DESISTIDO'), [casos, caso.contratos]);
  const hermanos = del.filter((c) => c.codigo !== caso.codigo && c.actividadId === a && requiereSeguimiento(c));
  const [todos, setTodos] = useState(true);
  const objetivos = [caso, ...(todos ? hermanos : [])];
  const matriculas = [...new Set(del.map((c) => c.matricula))];
  const [nota, setNota] = useState('');
  const [verCorreo, setVerCorreo] = useState(false);
  // Minuta y notaría
  const n0 = NOTARIAS.find((n) => n.id === caso.escritura.notariaId);
  const [notaria, setNotaria] = useState({ id: caso.escritura.notariaId ?? '', tel: caso.escritura.notariaTelefonos ?? n0?.telefonos ?? '', correo: caso.escritura.notariaCorreo ?? n0?.correo ?? '', dir: caso.escritura.notariaDireccion ?? n0?.direccion ?? '', protocolista: caso.escritura.protocolista ?? '' });
  const [negociacion, setNegociacion] = useState(caso.escritura.valorNegociacionPrivada ? String(caso.escritura.valorNegociacionPrivada) : '');
  const [apoyoPaz, setApoyoPaz] = useState(!!caso.escritura.notariaApoyaPazSalvos);
  const docsCaso = useMemo(() => [...new Map(caso.documentos.filter((d) => d.tipo !== 'minuta' && d.estado !== 'FALTA' && d.estado !== 'RECHAZADO').map((d) => [d.tipo, d])).values()], [caso.documentos]);
  const [anexos, setAnexos] = useState<string[]>([]);
  // Seguimiento a la notaría
  const [otroProto, setOtroProto] = useState('');
  // Firmas
  const [fechaFirma, setFechaFirma] = useState('');
  const [firmo, setFirmo] = useState(false);
  const [fechaFirmo, setFechaFirmo] = useState(hoy);
  // Vistos buenos
  const [fechaVb, setFechaVb] = useState(hoy);
  const [marcas, setMarcas] = useState<Record<string, boolean>>({});
  const [ajustes, setAjustes] = useState('');
  const [modoAjustes, setModoAjustes] = useState(false);
  // Apoderado
  const munNotaria = n0?.municipio;
  const abogadoGpa = abogadoFirmaDe(munNotaria);
  const [firmante, setFirmante] = useState<NonNullable<Escritura['firmanteTipo']> | ''>(caso.escritura.firmanteTipo ?? '');
  const [firmNombre, setFirmNombre] = useState(caso.escritura.firmanteNombre ?? '');
  const [firmTel, setFirmTel] = useState(caso.escritura.firmanteTelefono ?? '');
  const [fechaApod, setFechaApod] = useState(caso.escritura.fechaFirmaApoderado ?? '');
  // Registro
  const [turno, setTurno] = useState(caso.escritura.turno ?? '');
  const [boleta, setBoleta] = useState<File | null>(null);
  const [programar, setProgramar] = useState(false);
  const [corresponsal, setCorresponsal] = useState(caso.escritura.corresponsal ?? '');
  const [fechaProg, setFechaProg] = useState('');
  const [fechaBr, setFechaBr] = useState(hoy);
  const corresponsales = useMemo(() => [...new Set(casos.map((c) => c.escritura.corresponsal).filter((x): x is string => !!x?.trim()))], [casos]);

  const notif = (id: IdPlantilla, c: Caso, extra: { anexos?: string[]; observacion?: string; escritura?: Partial<Escritura> } = {}) => {
    const correo = correoDe(id, extra.escritura ? { ...c, escritura: { ...c.escritura, ...extra.escritura } } : c, { matriculas, anexos: extra.anexos, observacion: extra.observacion });
    return correo.para.length ? { plantilla: correo.plantilla, asunto: correo.asunto, para: correo.para, cc: correo.cc, adjuntos: correo.adjuntos, cuerpo: correo.cuerpo, valores: correo.valores, automatica: true } : undefined;
  };
  const registrar = async (e: (c: Caso) => EntradaGestion, mensaje: string, sinCerrar?: boolean): Promise<boolean> => {
    const r = await gestionar(objetivos.map((c) => c.codigo), e);
    if (!r.ok.length) { avisar(r.errores[0]?.error ?? 'No se pudo registrar la gestión.', 'error'); return false; }
    if (r.errores.length) avisar(`${r.errores.length} PRG no se pudieron gestionar: ${r.errores[0].error}`, 'error');
    if (!sinCerrar) { avisar(mensaje); onGuardado(); }
    return true;
  };
  const conNota = (t: string) => (nota.trim() ? `${t} ${nota.trim()}` : t);
  const agenda = (dias: number, texto: string, tipo: 'NOTARIA' | 'FIRMA' | 'VERIFICAR_FIRMA') => ({ fecha: sumarHabiles(hoy, dias), franja: JORNADA, nota: texto, tipo });
  const notaLibre = <Campo etiqueta="Comentario (opcional)"><Area value={nota} onChange={(e) => setNota(e.target.value)} /></Campo>;
  const alcance = hermanos.length > 0 && <label className="flex items-center gap-2 rounded-lg bg-fondo px-3 py-2 text-xs"><input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} />Aplicar a los {hermanos.length + 1} PRG de este contrato que están en esta actividad</label>;
  const avisoFecha = (f: string) => (!f ? null : !esDiaDeFirma(f) ? <Aviso tono="alerta">La firma no puede quedar en domingo ni festivo.</Aviso> : esSabado(f) ? <Aviso tono="alerta">Es sábado: confirma que la notaría atiende este sábado. La verificación queda para el siguiente día hábil.</Aviso> : null);

  /* ---------- Listas de control ---------- */
  if (a === 'listas-control') {
    const est = caso.escritura.listasEstado ?? 'EN_BANCO';
    return <Tarjeta titulo="Validación listas de control"><div className="space-y-3">
      {alcance}
      {est === 'POR_CARGAR' ? <>
        <Aviso tono="alerta"><b>Cargar Solicitud de listas a Bizagi</b>. El formato ya viene en el paquete del locatario.</Aviso>
        {notaLibre}
        <Boton className="w-full" icono="check" onClick={() => registrar(() => ({ comentario: conNota('Solicitud de listas cargada a Bizagi. Queda en el banco, con seguimiento al siguiente día hábil.'), listas: 'CARGADO' }), 'Registrado: queda en el banco.')}>Cargado a Bizagi</Boton>
      </> : <>
        {est === 'RECHAZADO' && <Aviso tono="alerta">El banco rechazó: el adquiriente gestiona con el banco. Registra la nueva respuesta cuando llegue.</Aviso>}
        <Versiones caso={caso} tipo="respuesta-listas" titulo="Respuesta del banco" />
        <CargarDocumento caso={caso} tipo="respuesta-listas" etiqueta="Cargar respuesta del banco" />
        {notaLibre}
        <div className="grid gap-2">
          <Boton icono="check" onClick={() => registrar((c) => ({ comentario: conNota('El banco aprobó las listas de control.'), listas: 'APROBADO', nuevaActividadId: 'elaboracion-minuta', notificacion: notif('P3', c) }), 'Aprobado: pasa a Elaboración minuta.')}>Aprobado</Boton>
          <Boton v="secundario" icono="mail" onClick={() => registrar((c) => ({ comentario: conNota('El banco rechazó en listas: el adquiriente debe gestionarlo con el banco. Sigue en esta actividad.'), listas: 'RECHAZADO', notificacion: notif('PLR1', c) }), 'Rechazo registrado y locatario informado.')}>Rechazado: gestión del adquiriente</Boton>
          <Boton v="secundario" icono="x" onClick={() => { const adq = caso.adquiriente || 'sin nombre'; registrar((c) => ({ comentario: conNota(`Rechazo definitivo del banco en listas. Adquiriente anterior: ${adq}. Se pide nuevo adquiriente con sus documentos y formato.`), listas: 'RECHAZO_DEFINITIVO', nuevaActividadId: 'contacto-ok', notificacion: notif('PLR2', c) }), 'Rechazo definitivo: vuelve a Contacto Ok.'); }}>Rechazo definitivo</Boton>
        </div>
        <p className="text-[11px] text-tinta-tenue">El ANS sigue corriendo mientras se cambia de adquiriente.</p>
      </>}
    </div></Tarjeta>;
  }

  /* ---------- Elaboración de la minuta ---------- */
  if (a === 'elaboracion-minuta') {
    const nVersiones = caso.documentos.filter((d) => d.tipo === 'minuta').length;
    const datos: Partial<Escritura> = { notariaId: notaria.id || undefined, notariaTelefonos: notaria.tel.trim(), notariaCorreo: notaria.correo.trim(), notariaDireccion: notaria.dir.trim(), protocolista: notaria.protocolista.trim(), notariaApoyaPazSalvos: apoyoPaz, valorNegociacionPrivada: caso.transferenciaTercero ? Number(negociacion) || undefined : undefined };
    const ultima = ultimoDoc(caso, 'minuta');
    const nombres = [ultima ? `Minuta V${nVersiones}` : '', ...anexos.map((t) => (TIPO_DOC[t]?.nombre ?? t).split(' (')[0])].filter(Boolean);
    const pl = plantillaANotaria(caso);
    const munCaso = NOTARIAS.find((x) => caso.municipio && x.municipio && caso.municipio.toUpperCase().startsWith(x.municipio.toUpperCase()))?.municipio;
    const correo = correoDe(pl, { ...caso, escritura: { ...caso.escritura, ...datos, notariaNombre: NOTARIAS.find((x) => x.id === notaria.id)?.nombre } }, { matriculas, anexos: nombres });
    const falta = !ultima ? 'Carga la minuta.' : !notaria.id ? 'Selecciona la notaría.' : !notaria.protocolista.trim() ? 'Registra el protocolista.' : !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(notaria.correo.trim()) ? 'Revisa el correo de la notaría.' : caso.transferenciaTercero && !Number(negociacion) ? 'Registra el valor de la negociación privada.' : null;
    return <Tarjeta titulo="Elaboración de la minuta y envío a notaría"><div className="space-y-3">
      {alcance}
      <Bloque titulo="1. Minuta elaborada">
        <Versiones caso={caso} tipo="minuta" titulo="Historial de versiones" />
        <CargarDocumento caso={caso} tipo="minuta" etiqueta={nVersiones ? `Cargar versión V${nVersiones + 1}` : 'Cargar minuta'} />
        <p className="text-[11px] text-tinta-tenue">Word o PDF. A la notaría va siempre la última versión.</p>
      </Bloque>
      <Bloque titulo="2. Notaría">
        <Campo etiqueta="Notaría" req><Buscable opciones={[...NOTARIAS].sort((p, q) => Number(q.municipio === munCaso) - Number(p.municipio === munCaso)).map((x) => ({ v: x.id, t: x.nombre }))} valor={notaria.id} placeholder="Escribe la notaría o la ciudad" onCambio={(id) => { const v = NOTARIAS.find((x) => x.id === id); setNotaria((x) => ({ ...x, id, tel: v?.telefonos ?? x.tel, correo: v?.correo ?? x.correo, dir: v?.direccion ?? x.dir })); }} /></Campo>
        <Campo etiqueta="Protocolista" req><Entrada value={notaria.protocolista} onChange={(e) => setNotaria((x) => ({ ...x, protocolista: e.target.value }))} /></Campo>
        <div className="grid gap-2 sm:grid-cols-2"><Campo etiqueta="Correo"><Entrada value={notaria.correo} onChange={(e) => setNotaria((x) => ({ ...x, correo: e.target.value }))} /></Campo><Campo etiqueta="Teléfono"><Entrada value={notaria.tel} onChange={(e) => setNotaria((x) => ({ ...x, tel: e.target.value }))} /></Campo></div>
        <Campo etiqueta="Dirección"><Entrada value={notaria.dir} onChange={(e) => setNotaria((x) => ({ ...x, dir: e.target.value }))} /></Campo>
      </Bloque>
      <Bloque titulo="3. Lo que va a la notaría">
        {caso.transferenciaTercero && <Campo etiqueta="Valor negociación privada (COP)" req><Entrada inputMode="numeric" value={negociacion} onChange={(e) => setNegociacion(e.target.value.replace(/\D/g, ''))} /></Campo>}
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={apoyoPaz} onChange={(e) => setApoyoPaz(e.target.checked)} />Pedir apoyo a la notaría con los paz y salvos</label>
        <div className="text-[11px] font-medium text-tinta-tenue">Anexos</div>
        <label className="flex items-center gap-2 text-xs font-medium"><input type="checkbox" checked disabled />{ultima ? `Minuta V${nVersiones}` : 'Minuta (falta cargarla)'}</label>
        {docsCaso.map((d) => <label key={d.tipo} className="flex items-center gap-2 text-xs"><input type="checkbox" checked={anexos.includes(d.tipo)} onChange={(e) => setAnexos((x) => (e.target.checked ? [...x, d.tipo] : x.filter((t) => t !== d.tipo)))} />{(TIPO_DOC[d.tipo]?.nombre ?? d.tipo).split(' (')[0]}</label>)}
        <button type="button" className="text-xs font-medium text-primario hover:underline" onClick={() => setVerCorreo(!verCorreo)}>{verCorreo ? 'Ocultar el correo' : 'Ver el correo'}</button>
        {verCorreo && <VistaCorreo correo={correo} caso={caso} />}
      </Bloque>
      {notaLibre}
      <Boton className="w-full" icono="send" disabled={!!falta} onClick={() => registrar((c) => ({ comentario: conNota(`Minuta V${nVersiones} finalizada y enviada a ${NOTARIAS.find((x) => x.id === notaria.id)?.nombre} (${notaria.protocolista.trim()}). Anexos: ${nombres.join(', ')}.`), nuevaActividadId: 'seguimiento-entrega-minuta', datos, notificacion: notif(pl, c, { anexos: nombres, escritura: { ...datos, notariaNombre: NOTARIAS.find((x) => x.id === notaria.id)?.nombre } }) }), 'Enviada a la notaría: pasa a Seguimiento entrega minuta.')}>Finalizar y enviar a notaría</Boton>
      {falta && <p className="text-center text-[11px] text-ambar">{falta}</p>}
    </div></Tarjeta>;
  }

  /* ---------- Seguimiento a la notaría por la minuta ---------- */
  if (a === 'seguimiento-entrega-minuta') {
    const confirmada = !!caso.escritura.recepcionMinutaConfirmada;
    const ultimoEnvio = [...caso.gestiones].reverse().find((g) => g.notificacion?.plantilla === 'PN1' || g.notificacion?.plantilla === 'PN2')?.notificacion;
    return <Tarjeta titulo="Seguimiento a la notaría"><div className="space-y-3">
      {alcance}
      {caso.llamadaAgendada && <Aviso><b>Llamada:</b> {fmt(caso.llamadaAgendada.fecha)} · {caso.llamadaAgendada.nota}</Aviso>}
      {!confirmada ? <>
        {notaLibre}
        <div className="grid gap-2">
          <Boton icono="check" onClick={() => registrar(() => ({ comentario: conNota('Primera llamada: la notaría confirmó que recibió la minuta. Seguimiento cada 3 días hábiles.'), llamadaRealizada: true, datos: { recepcionMinutaConfirmada: hoy }, agendarLlamada: agenda(3, 'Seguimiento a la revisión de la minuta', 'NOTARIA') }), 'Recepción confirmada.')}>Recibida</Boton>
          <div className="flex gap-2"><Entrada value={otroProto} placeholder="Nombre del protocolista" onChange={(e) => setOtroProto(e.target.value)} /><Boton v="secundario" disabled={!otroProto.trim()} onClick={() => registrar(() => ({ comentario: conNota(`Primera llamada: recibida. El protocolista es ${otroProto.trim()} (antes ${caso.escritura.protocolista || 'sin dato'}).`), llamadaRealizada: true, datos: { recepcionMinutaConfirmada: hoy, protocolista: otroProto.trim() }, agendarLlamada: agenda(3, 'Seguimiento a la revisión de la minuta', 'NOTARIA') }), 'Protocolista actualizado.')}>Otro protocolista</Boton></div>
          <Boton v="secundario" icono="mail" onClick={() => registrar(() => ({ comentario: conNota('Primera llamada: el correo no llegó o estaba en no deseados. Se reenvía con los mismos anexos.'), llamadaRealizada: true, notificacion: ultimoEnvio ? { ...ultimoEnvio, automatica: false } : undefined, agendarLlamada: agenda(1, 'Confirmar que la notaría recibió el reenvío', 'NOTARIA') }), 'Correo reenviado; llamada agendada.')}>No llegó o en no deseados: reenviar</Boton>
        </div>
      </> : <>
        {notaLibre}
        <Boton className="w-full" icono="mail" onClick={() => registrar((c) => ({ comentario: conNota('Seguimiento a la notaría: llamada y correo de seguimiento.'), llamadaRealizada: true, notificacion: notif('PNS', c), agendarLlamada: agenda(3, 'Seguimiento a la revisión de la minuta', 'NOTARIA') }), 'Seguimiento registrado; sigue en 3 días hábiles.')}>Llamé: registrar y enviar seguimiento</Boton>
        <Bloque titulo="¿La notaría devolvió la minuta?">
          <p className="text-[11px] text-tinta-tenue">Al cargarla pasa a Primer visto bueno con la misma abogada y se detienen los recordatorios.</p>
          <CargarDocumento caso={caso} tipo="minuta-notaria" etiqueta="Cargar minuta devuelta" />
        </Bloque>
      </>}
    </div></Tarjeta>;
  }

  /* ---------- Vistos buenos ---------- */
  if (a === 'primer-vobo' || a === 'segundo-vobo') {
    const primero = a === 'primer-vobo';
    const tipoDoc = primero ? 'minuta-notaria' : 'escritura-firmada';
    const doc = ultimoDoc(caso, tipoDoc);
    const criterios = TIPO_DOC[tipoDoc].criterios;
    const completos = criterios.every((c) => marcas[c]);
    const alertas: string[] = [];
    if (!doc) alertas.push(primero ? 'Falta cargar la minuta devuelta por la notaría.' : 'Falta cargar la escritura firmada.');
    if (!primero) {
      const pa = ultimoDoc(caso, 'paz-administracion'), pp = ultimoDoc(caso, 'paz-predial');
      if (!pa) alertas.push('Falta el paz y salvo de administración.'); else if (pa.fechaCarga.slice(0, 7) < hoy.slice(0, 7)) alertas.push(`Paz y salvo de administración del ${fmt(pa.fechaCarga.slice(0, 10))}: verifica la vigencia (hasta el último día del mes de la firma).`);
      if (!pp) alertas.push('Falta el paz y salvo predial.'); else if (pp.fechaCarga.slice(0, 4) < hoy.slice(0, 4)) alertas.push('El paz y salvo predial no es del año en curso.');
    }
    const dar = async () => {
      if (doc && doc.estado !== 'REVISADO' && !(await revisarDocumento(caso.codigo, doc.id, 'REVISADO', undefined, marcas))) return;
      const ok = await registrar((c) => ({ comentario: conNota(`${primero ? 'Primer' : 'Segundo'} visto bueno dado el ${fmt(fechaVb)}. Aviso a la notaría con copia a Finalizaciones.`), notificacion: notif(primero ? 'PV1' : 'PV2', c) }), '', true);
      if (ok) registrar((c) => ({ comentario: primero ? 'Con el visto bueno, pasa a Coordinación para firmas de locatario.' : 'Con el visto bueno, pasa a Seguimiento firma apoderado.', nuevaActividadId: primero ? 'coordinacion-firmas' : 'firma-apoderado', notificacion: primero ? notif('P5', c) : undefined }), `Visto bueno registrado: pasa a ${primero ? 'Coordinación para firmas' : 'Seguimiento firma apoderado'}.`);
    };
    return <Tarjeta titulo={primero ? 'Primer visto bueno de la minuta' : 'Segundo visto bueno de la escritura'}><div className="space-y-3">
      {alcance}
      <Versiones caso={caso} tipo="minuta" titulo="Minuta enviada" />
      <Versiones caso={caso} tipo={tipoDoc} titulo={primero ? 'Minuta devuelta por la notaría' : 'Escritura firmada'} />
      <CargarDocumento caso={caso} tipo={tipoDoc} etiqueta={doc ? 'Nueva versión' : 'Cargar'} />
      {alertas.map((t) => <Aviso key={t} tono="alerta">{t}</Aviso>)}
      {!modoAjustes ? <>
        <Bloque titulo="Revisión">{criterios.map((c) => <label key={c} className="flex items-center gap-2 text-xs"><input type="checkbox" checked={!!marcas[c]} onChange={(e) => setMarcas({ ...marcas, [c]: e.target.checked })} />{c}</label>)}</Bloque>
        <Campo etiqueta="Fecha del visto bueno"><Entrada type="date" max={hoy} value={fechaVb} onChange={(e) => setFechaVb(e.target.value)} /></Campo>
        {notaLibre}
        <button type="button" className="text-xs font-medium text-primario hover:underline" onClick={() => setVerCorreo(!verCorreo)}>{verCorreo ? 'Ocultar el aviso' : 'Ver el aviso a la notaría'}</button>
        {verCorreo && <VistaCorreo correo={correoDe(primero ? 'PV1' : 'PV2', caso, { matriculas })} caso={caso} />}
        <Boton className="w-full" icono="check" disabled={!completos || !doc} onClick={dar}>Dar visto bueno</Boton>
        <Boton className="w-full" v="secundario" icono="edit" onClick={() => setModoAjustes(true)}>Solicitar ajustes</Boton>
      </> : <>
        <Campo etiqueta="Ajustes que debe hacer la notaría" req><Area value={ajustes} onChange={(e) => setAjustes(e.target.value)} /></Campo>
        <Boton className="w-full" icono="send" disabled={!ajustes.trim()} onClick={() => registrar((c) => ({ comentario: `Ajustes solicitados a la notaría: ${ajustes.trim()}`, notificacion: notif('PAJ', c, { observacion: ajustes.trim() }), ...(primero ? { nuevaActividadId: 'seguimiento-entrega-minuta', agendarLlamada: agenda(3, 'Seguimiento a los ajustes de la minuta', 'NOTARIA') } : { proximaGestion: sumarHabiles(hoy, 1) }) }), primero ? 'Ajustes enviados: vuelve a Seguimiento entrega minuta.' : 'Ajustes enviados.')}>Enviar ajustes a la notaría</Boton>
        <Boton className="w-full" v="secundario" onClick={() => setModoAjustes(false)}>Volver</Boton>
      </>}
    </div></Tarjeta>;
  }

  /* ---------- Firma del locatario ---------- */
  if (a === 'coordinacion-firmas' || a === 'firma-locatario') {
    const intento = intentosSinContactoEfectivo(caso) + 1;
    const conFecha = !!caso.escritura.fechaFirmaAcordada && caso.escritura.fechaFirmaAcordada >= hoy;
    const ultimoCorreo = [...caso.gestiones].reverse().find((g) => g.notificacion?.plantilla === 'P5' || g.notificacion?.plantilla === 'P6')?.fecha.slice(0, 10);
    const tocaP6 = !conFecha && (!ultimoCorreo || diasHabiles(ultimoCorreo, hoy) >= 5);
    const contacto = (resultado: ResultadoContacto) => ({ resultado, intento, franja: caso.llamadaAgendada?.franja ?? JORNADA });
    const reiterar = (texto: string, resultado: ResultadoContacto) => registrar((c) => ({ comentario: conNota(`${texto}${tocaP6 ? ' Se reitera la Plantilla 6.' : ''} Seguimiento en 5 días hábiles.`), llamadaRealizada: true, contacto: contacto(resultado), notificacion: tocaP6 ? notif('P6', c) : undefined, datos: { fechaFirmaAcordada: undefined }, agendarLlamada: agenda(5, 'Llamar al locatario para coordinar la firma', 'FIRMA') }), 'Seguimiento registrado: nueva llamada en 5 días hábiles.');
    const porPortal = caso.llamadaAgendada?.origen === 'PORTAL' || caso.gestiones.slice(-3).some((g) => g.origen === 'PORTAL' && g.comentario.includes('agendó por el portal'));
    const puedeFecha = !!fechaFirma && fechaFirma >= hoy && esDiaDeFirma(fechaFirma);
    return <Tarjeta titulo={a === 'coordinacion-firmas' ? 'Coordinar la firma con el locatario' : 'Seguimiento a la firma del locatario'} sub={caso.escritura.fechaFirmaAcordada ? `Fecha confirmada: ${fmt(caso.escritura.fechaFirmaAcordada)}` : 'Sin fecha confirmada.'}><div className="space-y-3">
      {alcance}
      {porPortal && <Aviso tono="ok"><b>El locatario agendó por el portal.</b></Aviso>}
      {caso.llamadaAgendada && <Aviso><b>Llamada:</b> {fmt(caso.llamadaAgendada.fecha)} · {caso.llamadaAgendada.nota}</Aviso>}
      <Bloque titulo="Locatario firmó">
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={firmo} onChange={(e) => setFirmo(e.target.checked)} />Sí, ya firmó</label>
        {firmo && <><Campo etiqueta="Fecha en que firmó" req><Entrada type="date" max={hoy} value={fechaFirmo} onChange={(e) => setFechaFirmo(e.target.value)} /></Campo>
          <Boton className="w-full" icono="check" disabled={!fechaFirmo} onClick={() => registrar(() => ({ comentario: conNota(`El locatario firmó el ${fmt(fechaFirmo)}. Pasa a Segundo visto bueno.`), nuevaActividadId: 'segundo-vobo', datos: { fechaFirmaLocatario: fechaFirmo } }), 'Firma registrada: pasa a Segundo visto bueno.')}>Registrar firma</Boton></>}
      </Bloque>
      {!firmo && <>
        <Bloque titulo={a === 'firma-locatario' ? 'No firmó: nueva fecha' : 'Fecha que confirmó el locatario'}>
          <Entrada type="date" min={hoy} value={fechaFirma} onChange={(e) => setFechaFirma(e.target.value)} />
          {avisoFecha(fechaFirma)}
          <Boton className="w-full" icono="calendar" disabled={!puedeFecha} onClick={() => registrar(() => ({ comentario: conNota(`${a === 'firma-locatario' ? 'No firmó en la fecha acordada. Nueva fecha' : 'El locatario confirmó fecha de firma'}: ${fmt(fechaFirma)}. Aviso a la notaría.`), nuevaActividadId: a === 'coordinacion-firmas' ? 'firma-locatario' : null, llamadaRealizada: true, contacto: contacto('CONTACTO_EFECTIVO'), datos: { fechaFirmaAcordada: fechaFirma } }), 'Fecha registrada y notaría avisada.')}>Confirmar fecha y avisar a la notaría</Boton>
        </Bloque>
        {notaLibre}
        <div className="grid gap-2 sm:grid-cols-2">
          <Boton v="secundario" onClick={() => reiterar('Contacto con el locatario, sin fecha de firma todavía.', 'CONTACTO_EFECTIVO')}>Contacto, sin fecha</Boton>
          <Boton v="secundario" onClick={() => reiterar('Llamada sin contacto con el locatario.', 'NO_CONTESTA')}>Sin contacto</Boton>
        </div>
        <p className="text-[11px] text-tinta-tenue">{tocaP6 ? 'Al registrar se envía la reiteración (Plantilla 6).' : conFecha ? 'La reiteración está en pausa mientras haya una fecha confirmada.' : `La próxima reiteración sale a los 5 días hábiles del último correo.`}</p>
      </>}
    </div></Tarjeta>;
  }

  /* ---------- Firma del apoderado ---------- */
  if (a === 'firma-apoderado') {
    const nombreFirmante = firmante === 'ABOGADO_GPA' ? abogadoGpa ?? '' : firmante === 'CORRESPONSAL' ? firmNombre.trim() : '';
    const datos: Partial<Escritura> = { firmanteTipo: firmante || undefined, firmanteNombre: nombreFirmante || undefined, firmanteTelefono: firmante === 'CORRESPONSAL' ? firmTel.trim() || undefined : undefined, fechaFirmaApoderado: fechaApod || undefined };
    const etiquetaFirmante = firmante === 'APODERADO_BANCO' ? 'Apoderado Banco' : firmante === 'CORRESPONSAL' ? `Corresponsal ${firmNombre.trim()}` : firmante === 'ABOGADO_GPA' ? `Abogado GPA ${abogadoGpa ?? ''}` : '';
    const antes = caso.escritura.firmanteTipo && caso.escritura.firmanteTipo !== firmante ? ` Cambia el firmante (antes ${caso.escritura.firmanteTipo === 'APODERADO_BANCO' ? 'Apoderado Banco' : caso.escritura.firmanteTipo === 'CORRESPONSAL' ? `Corresponsal ${caso.escritura.firmanteNombre ?? ''}` : `Abogado GPA ${caso.escritura.firmanteNombre ?? ''}`}).` : '';
    const faltaF = !firmante ? 'Indica quién firma.' : firmante === 'CORRESPONSAL' && !firmNombre.trim() ? 'Indica el nombre del corresponsal.' : null;
    return <Tarjeta titulo="Seguimiento a la firma del apoderado"><div className="space-y-3">
      {alcance}
      <Campo etiqueta="¿Quién firma?" req>
        <Selector value={firmante} onChange={(e) => setFirmante(e.target.value as typeof firmante)}><option value="">Selecciona</option><option value="APODERADO_BANCO">Apoderado Banco</option><option value="CORRESPONSAL">Corresponsal</option>{abogadoGpa && <option value="ABOGADO_GPA">Abogado GPA ({abogadoGpa})</option>}</Selector>
      </Campo>
      {firmante === 'APODERADO_BANCO' && <Aviso>La notaría se encarga de llevarla a firma: llama a la notaría para el seguimiento.</Aviso>}
      {firmante === 'CORRESPONSAL' && <><div className="grid gap-2 sm:grid-cols-2"><Campo etiqueta="Nombre" req><Entrada value={firmNombre} list="lista-corresponsales" onChange={(e) => setFirmNombre(e.target.value)} /></Campo><Campo etiqueta="Teléfono"><Entrada inputMode="tel" value={firmTel} onChange={(e) => setFirmTel(e.target.value)} /></Campo></div><datalist id="lista-corresponsales">{corresponsales.map((x) => <option key={x} value={x} />)}</datalist><Aviso>Llama al corresponsal y a la notaría.</Aviso></>}
      {firmante === 'ABOGADO_GPA' && <Aviso>Firma {abogadoGpa}: llama al abogado y a la notaría.</Aviso>}
      {!abogadoGpa && <p className="text-[11px] text-tinta-tenue">Abogado GPA solo aplica en {Object.keys(ABOGADOS_FIRMA).join(' y ')}.</p>}
      {notaLibre}
      <Boton className="w-full" v="secundario" icono="clock" disabled={!!faltaF} onClick={() => registrar(() => ({ comentario: conNota(`Seguimiento a la firma · ${etiquetaFirmante}.${antes}`), llamadaRealizada: !!caso.llamadaAgendada, datos, proximaGestion: sumarHabiles(hoy, 3) }), 'Seguimiento registrado; sigue en 3 días hábiles.')}>Registrar seguimiento</Boton>
      <Bloque titulo="¿Ya firmó?">
        <Campo etiqueta="Fecha de firma" req><Entrada type="date" max={hoy} value={fechaApod} onChange={(e) => setFechaApod(e.target.value)} /></Campo>
        <Boton className="w-full" icono="check" disabled={!!faltaF || !fechaApod} onClick={() => registrar((c) => ({ comentario: conNota(`Firmó ${etiquetaFirmante} el ${fmt(fechaApod)}.${antes} Pasa a Seguimiento firma y legalización de notaría.`), nuevaActividadId: 'legalizacion-notaria', datos, notificacion: notif('P7', c) }), 'Firma registrada: pasa a legalización de notaría.')}>Registrar firma</Boton>
      </Bloque>
      {faltaF && <p className="text-center text-[11px] text-ambar">{faltaF}</p>}
    </div></Tarjeta>;
  }

  /* ---------- Legalización ---------- */
  if (a === 'legalizacion-notaria') return <Tarjeta titulo="Legalización de notaría"><div className="space-y-3">
    {alcance}{notaLibre}
    <Boton className="w-full" icono="check" onClick={() => registrar(() => ({ comentario: conNota('La notaría confirmó la legalización. Pasa a Seguimiento Pago de Rentas y Registro.'), nuevaActividadId: 'pago-rentas' }), 'Pasa a Seguimiento Pago de Rentas y Registro.')}>La notaría confirmó: pasar a Pago de Rentas</Boton>
  </div></Tarjeta>;

  /* ---------- Registro ---------- */
  if (a === 'pago-rentas' || a === 'programacion-funcionario') {
    const ingresar = async () => (await registrar((c) => ({ comentario: conNota(`Escritura ingresada a registro. Turno ${turno.trim()}.`), nuevaActividadId: 'registro-ep', llamadaRealizada: !!caso.llamadaAgendada, datos: { turno: turno.trim() }, notificacion: notif('P8', c, { escritura: { turno: turno.trim() } }) }), 'Pasa a Seguimiento Registro EP.')) && boleta && objetivos.forEach((c) => void subirArchivo(c, 'boleta-registro', boleta, usuario?.id ?? '', hoy, subirDocumento));
    return <Tarjeta titulo={a === 'pago-rentas' ? 'Seguimiento Pago de Rentas y Registro' : 'Corresponsal programado'} sub={a === 'programacion-funcionario' ? `${caso.escritura.corresponsal ?? ''}${caso.escritura.fechaProgramacion ? ` · ${fmt(caso.escritura.fechaProgramacion)}` : ''}` : 'La notaría ingresa la escritura a registro.'}><div className="space-y-3">
      {alcance}
      <Bloque titulo="Ingresó a registro">
        <Campo etiqueta="Número de turno" req><Entrada value={turno} onChange={(e) => setTurno(e.target.value)} /></Campo>
        <label className={cx('flex cursor-pointer items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-xs', boleta ? 'border-primario' : 'border-borde text-tinta-tenue')}><Icon n="upload" className="h-4 w-4 shrink-0" /><span className="truncate">{boleta ? boleta.name : 'Adjuntar la boleta de registro (PDF, JPG o PNG)'}</span><input type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" onChange={(e) => setBoleta(e.target.files?.[0] ?? null)} /></label>
        {notaLibre}
        <Boton className="w-full" icono="check" disabled={!turno.trim()} onClick={ingresar}>Pasar a Seguimiento Registro EP</Boton>
      </Bloque>
      {a === 'pago-rentas' && (!programar ? <Boton className="w-full" v="secundario" icono="users" onClick={() => setProgramar(true)}>Programar corresponsal</Boton> : <Bloque titulo="Programar corresponsal: la notaría no puede ingresarla">
        <Campo etiqueta="Corresponsal" req><Entrada value={corresponsal} list="lista-corresponsales" onChange={(e) => setCorresponsal(e.target.value)} /></Campo>
        <datalist id="lista-corresponsales">{corresponsales.map((x) => <option key={x} value={x} />)}</datalist>
        <Campo etiqueta="Fecha programada" req><Entrada type="date" min={hoy} value={fechaProg} onChange={(e) => setFechaProg(e.target.value)} /></Campo>
        <Boton className="w-full" disabled={!corresponsal.trim() || !fechaProg} onClick={() => registrar(() => ({ comentario: conNota(`Se programa a ${corresponsal.trim()} para ingresar la escritura a registro el ${fmt(fechaProg)}.`), nuevaActividadId: 'programacion-funcionario', datos: { corresponsal: corresponsal.trim(), fechaProgramacion: fechaProg }, proximaGestion: fechaProg }), 'Corresponsal programado.')}>Programar</Boton>
      </Bloque>)}
    </div></Tarjeta>;
  }
  if (a === 'registro-ep') return <Tarjeta titulo="Seguimiento Registro EP"><div className="space-y-3">
    <Aviso><b>Turno:</b> {caso.escritura.turno || 'sin registrar'} · <a className="font-medium text-primario hover:underline" href={URL_SUPERNOTARIADO} target="_blank" rel="noreferrer">Consultar en Supernotariado</a></Aviso>
    <div className="flex flex-wrap gap-2"><CargarDocumento caso={caso} tipo="escritura-registrada" etiqueta="Cargar escritura registrada" /><CargarDocumento caso={caso} tipo="nota-devolutiva" etiqueta="Cargar nota devolutiva" /></div>
    <p className="text-[11px] text-tinta-tenue">Al cargar la escritura registrada pasa a Recuperación EP; con la nota devolutiva, a Novedades de registro.</p>
  </div></Tarjeta>;

  /* ---------- Buen registro ---------- */
  if (a === 'buen-registro') {
    const doc = ultimoDoc(caso, 'formato-buen-registro');
    return <Tarjeta titulo="Elaboración Buen Registro"><div className="space-y-3">
      {alcance}
      <Versiones caso={caso} tipo="escritura-registrada" titulo="Escritura registrada" />
      <Versiones caso={caso} tipo="formato-buen-registro" titulo="Buen registro" />
      <CargarDocumento caso={caso} tipo="formato-buen-registro" etiqueta={doc ? 'Nueva versión' : 'Cargar buen registro'} />
      <Campo etiqueta="Fecha de envío"><Entrada type="date" max={hoy} value={fechaBr} onChange={(e) => setFechaBr(e.target.value)} /></Campo>
      {notaLibre}
      <Boton className="w-full" icono="check" disabled={!doc} onClick={async () => { const er = ultimoDoc(caso, 'escritura-registrada'); if (er?.estado === 'POR REVISAR' && !(await revisarDocumento(caso.codigo, er.id, 'REVISADO'))) return; void registrar(() => ({ comentario: conNota(`Buen registro enviado el ${fmt(fechaBr)} y guardado en la carpeta del caso. Pasa a Pendiente Radicación Mutación Catastral.`), nuevaActividadId: 'pendiente-radicacion', fechaReal: fechaBr }), 'Pasa a Pendiente Radicación Mutación Catastral.'); }}>Finalizar buen registro</Boton>
      {!doc && <p className="text-center text-[11px] text-ambar">Carga el buen registro.</p>}
    </div></Tarjeta>;
  }
  return null;
}

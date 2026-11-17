'use client';
import { PASOS_ETAPA, TIEMPOS } from '@/lib/inmuebles/dominio/parametros';
import { useMemo, useRef, useState } from 'react';
import { avisar, Area, Boton, Campo, cx, EtiquetaResponsable, Entrada, Icon, Modal, Pildora, Selector, Tarjeta, Vacio, pesos } from './ui';
import { correoDe, VistaCorreo } from './notificaciones';
import { ACT, ACTIVIDADES, etapaBizagi, ETAPA_CORTA, ETAPAS, ETAPAS_BIZAGI, GUIA, PASOS_PORTAL, RESPONSABLES, RESPONSABLE_NOMBRE, TIEMPO_PASO_PORTAL, UNIDAD_PASO_PORTAL } from '@/lib/inmuebles/dominio/actividades';
import { fmt } from '@/lib/inmuebles/dominio/calendario';
import { fechaHora12 } from '@/lib/inmuebles/dominio/tipificacion';
import { META_CONTRACTUAL, META_GPA } from '@/lib/inmuebles/dominio/indicadores';
import { CAMPOS_PLANTILLA, MOLDE_TEXTO, moldeAsunto, PLANTILLA_AL_ENTRAR, PLANTILLA_RECORDATORIO, PLANTILLAS, versionPlantilla, type IdPlantilla } from '@/lib/inmuebles/dominio/notificaciones';
import { nuevoId } from '@/lib/inmuebles/dominio/motor';
import type { Etapa, Grupo, Responsable, Usuario } from '@/lib/inmuebles/dominio/tipos';
import { APODERADOS, CANALES, COMERCIALES, EQUIPO_NOMBRE, GESTIONES_A_REALIZAR, META_DOCS_MES, NOTARIAS, TARIFAS_HONORARIOS, TB_VERBATIM } from '@/lib/inmuebles/datos/catalogos';
import type { AreaConfig, Catalogo } from '@/lib/inmuebles/datos/configuracion';
import { empacarHtml, htmlEditable, tieneHtml } from '@/lib/inmuebles/datos/correo-html';
import { nombreUsuario, useDatos } from '@/components/inmuebles/store';

const GRUPOS: Grupo[] = ['CONTACTO', 'ESCRITURACION', 'JURIDICO', 'CATASTRO'];
const fechaCambio = (f: string) => (f.length > 10 ? fechaHora12(f) : fmt(f));

/** Quién cambió qué y cuándo en esta pestaña. */
export function HistorialConfig({ area }: { area: AreaConfig }) {
  const { cambiosConfig } = useDatos();
  const lista = cambiosConfig.filter((c) => c.area === area).reverse();
  if (!lista.length) return null;
  return (
    <div className="border-t border-borde-suave px-4 py-3 text-xs text-tinta-suave">
      <b className="text-tinta">Historial de cambios</b>
      <ul className="mt-1 max-h-44 space-y-0.5 overflow-auto">{lista.map((c, i) => <li key={i}><span className="tabular-nums">{fechaCambio(c.fecha)}</span> · {nombreUsuario(c.porId)}: {c.resumen}</li>)}</ul>
    </div>
  );
}

const nombrePlantilla = (p: string) => (p ? `${p} · ${PLANTILLAS[p as IdPlantilla]?.nombre ?? ''}` : 'Sin correo');
const OTRA = '__otra';

function ModalActividad({ id, onCerrar }: { id: string | null; onCerrar: () => void }) {
  const { guardarConfig } = useDatos();
  const a = id ? ACT[id] : null;
  const ordenadas = [...ACTIVIDADES].sort((x, y) => x.orden - y.orden);
  const inicial = {
    nombre: a?.nombre ?? '', etapa: (a?.etapa ?? ETAPAS[0]) as Etapa, bizagi: a ? etapaBizagi(a.id) as string : ETAPAS_BIZAGI[0] as string, bizagiNueva: '', actividadBanco: a?.actividadBanco ?? '',
    grupo: (a ? a.grupo ?? '' : 'CONTACTO') as string, responsable: (a?.responsable ?? 'GPA') as Responsable, seguimiento: a?.seguimiento == null ? '' : String(a.seguimiento), ansDias: a?.ansDias == null ? '' : String(a.ansDias),
    guia: (a && GUIA[a.id]) || '', correoEntrar: (a && PLANTILLA_AL_ENTRAR[a.id]) || '', correoRecordatorio: (a && PLANTILLA_RECORDATORIO[a.id]) || '', despuesDe: ordenadas[0].id, portal: '',
  };
  const [f, setF] = useState(inicial);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const bancos = [...new Set(ACTIVIDADES.map((x) => x.actividadBanco))];
  const guardar = async () => {
    const nombre = f.nombre.trim();
    const bizagi = (f.bizagi === OTRA ? f.bizagiNueva : f.bizagi).trim();
    if (!nombre) return avisar('Escribe el nombre de la actividad.', 'error');
    if (!bizagi) return avisar('Escribe la etapa de Bizagi.', 'error');
    if (ACTIVIDADES.some((x) => x.id !== id && x.etapa === f.etapa && x.nombre.toLowerCase() === nombre.toLowerCase())) return avisar('Ya hay una actividad con ese nombre en la etapa.', 'error');
    const comun = { nombre, etapa: f.etapa, actividadBanco: f.actividadBanco.trim() || bizagi.toUpperCase(), grupo: (f.grupo || null) as Grupo | null, responsable: f.responsable, seguimiento: f.seguimiento === '' ? null : Number(f.seguimiento), ansDias: f.ansDias === '' ? null : Number(f.ansDias) };
    const correos = { correoEntrar: f.correoEntrar as IdPlantilla | '', correoRecordatorio: f.correoRecordatorio as IdPlantilla | '' };
    if (!a) {
      if (!(await guardarConfig({ c: 'actividad-nueva', a: { id: nuevoId('act'), ...comun, ...correos, bizagi, despuesDe: f.despuesDe, guia: f.guia.trim() || undefined, portal: f.portal.trim() || undefined } }, 'asignaciones', `Actividad nueva: «${nombre}» en ${f.etapa}, después de «${ACT[f.despuesDe].nombre}».`))) return;
      avisar(`Actividad «${nombre}» creada. Ya se puede usar en los casos.`);
      return onCerrar();
    }
    const antes: Record<string, unknown> = { nombre: a.nombre, etapa: a.etapa, 'etapa Bizagi': etapaBizagi(a.id), 'actividad banco': a.actividadBanco, equipo: a.grupo, responsable: a.responsable, 'próxima gestión': a.seguimiento, ANS: a.ansDias, 'correo al entrar': PLANTILLA_AL_ENTRAR[a.id] ?? '', recordatorio: PLANTILLA_RECORDATORIO[a.id] ?? '' };
    const despues: Record<string, unknown> = { nombre, etapa: f.etapa, 'etapa Bizagi': bizagi, 'actividad banco': comun.actividadBanco, equipo: comun.grupo, responsable: f.responsable, 'próxima gestión': comun.seguimiento, ANS: comun.ansDias, 'correo al entrar': f.correoEntrar, recordatorio: f.correoRecordatorio };
    const cambios = Object.keys(antes).filter((k) => antes[k] !== despues[k]).map((k) => `${k}: ${antes[k] ?? '—'} → ${despues[k] ?? '—'}`);
    if ((GUIA[a.id] ?? '') !== f.guia) cambios.push('guía de la actividad');
    if (!cambios.length) { avisar('No hay cambios para guardar.'); return onCerrar(); }
    if (!(await guardarConfig({ c: 'actividad', id: a.id, patch: { ...comun, ...correos, bizagi, guia: f.guia } }, 'asignaciones', `«${a.nombre}» · ${cambios.join(' · ')}.`))) return;
    avisar('Actividad guardada. Aplica a los movimientos de ahora en adelante.');
    onCerrar();
  };
  return (
    <Modal abierto onCerrar={onCerrar} titulo={a ? `Editar · ${a.nombre}` : 'Nueva actividad'} pie={<><Boton v="secundario" onClick={onCerrar}>Cancelar</Boton><Boton icono="check" onClick={guardar}>Guardar</Boton></>}>
      <div className="space-y-3">
        <Campo etiqueta="Nombre de la actividad" req><Entrada value={f.nombre} onChange={(e) => set('nombre', e.target.value)} /></Campo>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo etiqueta="Etapa" req><Selector value={f.etapa} onChange={(e) => set('etapa', e.target.value as Etapa)}>{ETAPAS.map((e) => <option key={e} value={e}>{e}</option>)}</Selector></Campo>
          <Campo etiqueta="Etapa de Bizagi" req><Selector value={f.bizagi} onChange={(e) => set('bizagi', e.target.value)}>{ETAPAS_BIZAGI.map((e) => <option key={e} value={e}>{e}</option>)}<option value={OTRA}>Otra etapa…</option></Selector></Campo>
        </div>
        {f.bizagi === OTRA && <Campo etiqueta="Nueva etapa de Bizagi" req ayuda="Queda disponible para las demás actividades."><Entrada value={f.bizagiNueva} onChange={(e) => set('bizagiNueva', e.target.value)} /></Campo>}
        <Campo etiqueta="Actividad banco" ayuda="Elige una de la lista o escribe otra."><Entrada list="actividades-banco" value={f.actividadBanco} onChange={(e) => set('actividadBanco', e.target.value)} /><datalist id="actividades-banco">{bancos.map((b) => <option key={b} value={b} />)}</datalist></Campo>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo etiqueta="Equipo GPA que gestiona"><Selector value={f.grupo} onChange={(e) => set('grupo', e.target.value)}><option value="">Sin equipo (cierre)</option>{GRUPOS.map((g) => <option key={g} value={g}>{EQUIPO_NOMBRE[g]}</option>)}</Selector></Campo>
          <Campo etiqueta="Responsable"><Selector value={f.responsable} onChange={(e) => set('responsable', e.target.value as Responsable)}>{RESPONSABLES.map((r) => <option key={r} value={r}>{RESPONSABLE_NOMBRE[r]}</option>)}</Selector></Campo>
          <Campo etiqueta="Próxima gestión (días hábiles)"><Entrada inputMode="numeric" value={f.seguimiento} onChange={(e) => set('seguimiento', e.target.value.replace(/\D/g, ''))} /></Campo>
          <Campo etiqueta="ANS (días hábiles)" ayuda="Vacío si el Anexo no fija plazo."><Entrada inputMode="numeric" value={f.ansDias} onChange={(e) => set('ansDias', e.target.value.replace(/\D/g, ''))} /></Campo>
          <Campo etiqueta="Correo al entrar a la actividad"><Selector value={f.correoEntrar} onChange={(e) => set('correoEntrar', e.target.value)}><option value="">Sin correo</option>{(Object.keys(PLANTILLAS) as IdPlantilla[]).map((p) => <option key={p} value={p}>{nombrePlantilla(p)}</option>)}</Selector></Campo>
          <Campo etiqueta="Recordatorio en seguimientos"><Selector value={f.correoRecordatorio} onChange={(e) => set('correoRecordatorio', e.target.value)}><option value="">Sin recordatorio</option>{(Object.keys(PLANTILLAS) as IdPlantilla[]).map((p) => <option key={p} value={p}>{nombrePlantilla(p)}</option>)}</Selector></Campo>
        </div>
        <Campo etiqueta="Qué debe hacer el analista" ayuda="Se muestra en la ficha del caso."><Area value={f.guia} onChange={(e) => set('guia', e.target.value)} /></Campo>
        {!a && <>
          <Campo etiqueta="Ubicarla después de"><Selector value={f.despuesDe} onChange={(e) => set('despuesDe', e.target.value)}>{ordenadas.map((x) => <option key={x.id} value={x.id}>{x.nombre} ({x.etapa})</option>)}</Selector></Campo>
          <Campo etiqueta="Lo que ve el locatario en el portal" ayuda="Vacío: «Nuestro equipo está revisando tu trámite». Se puede cambiar en Catálogos."><Area value={f.portal} onChange={(e) => set('portal', e.target.value)} /></Campo>
        </>}
        <p className="rounded-lg bg-fondo p-2.5 text-xs text-tinta-suave">Esto cambia la plataforma y sus informes. En Bizagi el cambio se hace aparte, en Bizagi.</p>
      </div>
    </Modal>
  );
}

export function Asignaciones() {
  const { usuarios, casos, guardarConfig, cambiosConfig } = useDatos();
  const [editar, setEditar] = useState<string | null | 'nueva'>(null);
  void cambiosConfig;
  const equipo = (g: Grupo | null) => (g ? usuarios.filter((u) => u.activo && u.grupo === g).map((u) => u.nombre.split(' ').slice(0, 2).join(' ')).join(', ') : 'Cierre (sin seguimiento)');
  const filas = [...ACTIVIDADES].sort((x, y) => x.orden - y.orden);
  const retirar = async (id: string) => {
    const n = ACT[id].nombre;
    if (!(await guardarConfig({ c: 'actividad-retirar', id }, 'asignaciones', `Actividad retirada: «${n}».`))) return;
    avisar(`Actividad «${n}» retirada.`);
  };
  return (
    <Tarjeta titulo="Tabla de asignaciones" acciones={<Boton icono="plus" onClick={() => setEditar('nueva')}>Nueva actividad</Boton>} cuerpo="p-0">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-fondo text-left text-xs text-tinta-suave"><tr>{['#', 'Etapa', 'Etapa de Bizagi', 'Actividad', 'Actividad banco', 'Responsable', 'Equipo GPA que gestiona', 'Próx. gestión (días háb.)', 'ANS (días háb.)', 'Correo al entrar', ''].map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {filas.map((a, i) => {
              const creada = a.id.startsWith('act');
              const enUso = casos.filter((c) => c.actividadId === a.id).length;
              return (
                <tr key={a.id} className="border-t border-borde-suave align-top">
                  <td className="px-3 py-2 tabular-nums text-tinta-tenue">{i + 1}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-tinta-suave">{a.etapa}</td>
                  <td className="px-3 py-2 text-xs font-medium text-primario">{etapaBizagi(a.id)}</td>
                  <td className="px-3 py-2 font-medium">{a.nombre}</td>
                  <td className="px-3 py-2 text-xs text-tinta-suave">{a.actividadBanco}</td>
                  <td className="px-3 py-2"><EtiquetaResponsable r={a.responsable} /></td>
                  <td className="px-3 py-2 text-xs">{equipo(a.grupo)}</td>
                  <td className="px-3 py-2 tabular-nums">{a.seguimiento ?? '—'}</td>
                  <td className="px-3 py-2 tabular-nums">{a.ansDias ?? '—'}</td>
                  <td className="px-3 py-2 text-xs">{PLANTILLA_AL_ENTRAR[a.id] ?? '—'}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <Boton v="fantasma" className="h-7 px-2 text-xs" icono="edit" onClick={() => setEditar(a.id)}>Editar</Boton>
                    {creada && <Boton v="fantasma" className="h-7 px-2 text-xs" disabled={enUso > 0} title={enUso ? `Tiene ${enUso} casos` : undefined} onClick={() => retirar(a.id)}>Retirar</Boton>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-borde-suave px-4 py-3 text-xs text-tinta-suave">Contacto: cada contrato queda con una sola analista (se conserva la distribución anterior; los contratos nuevos se alternan por posición). Ver «Asignación por contrato». Jurídico: se reparte entre las abogadas según la carga. La coordinación puede reasignar en cualquier momento.</p>
      <HistorialConfig area="asignaciones" />
      {editar && <ModalActividad id={editar === 'nueva' ? null : editar} onCerrar={() => setEditar(null)} />}
    </Tarjeta>
  );
}

type CampoCat = { k: string; t: string; req?: boolean; area?: boolean };
const CAMPOS_CAT: Record<Catalogo, CampoCat[]> = {
  notarias: [{ k: 'nombre', t: 'Notaría', req: true }, { k: 'municipio', t: 'Municipio' }, { k: 'departamento', t: 'Departamento' }, { k: 'regional', t: 'Regional' }, { k: 'telefonos', t: 'Teléfonos' }, { k: 'correo', t: 'Correo' }, { k: 'direccion', t: 'Dirección' }],
  comerciales: [{ k: 'nombre', t: 'Gerente comercial', req: true }, { k: 'correo', t: 'Correo' }],
  apoderados: [{ k: 'nombre', t: 'Apoderado que firma por el banco', req: true }],
  gestiones: [{ k: 'nombre', t: 'Gestión a realizar', req: true }],
  verbatim: [{ k: 'queSignifica', t: 'Qué significa', area: true }, { k: 'queOcurre', t: 'Lo que ve el locatario en el portal', area: true }, { k: 'accionCliente', t: 'Acción del locatario', area: true }],
};
const NOMBRE_CAT: Record<Catalogo, string> = { notarias: 'Notarías', comerciales: 'Gerentes comerciales', apoderados: 'Apoderados banco', gestiones: 'Gestiones a realizar', verbatim: 'Textos del portal' };
const sinAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function Catalogos() {
  const { guardarConfig, cambiosConfig } = useDatos();
  const [cat, setCat] = useState<Catalogo>('notarias');
  const [q, setQ] = useState('');
  const [editar, setEditar] = useState<{ id: string | null; datos: Record<string, string> } | null>(null);
  const filas: { id: string; datos: Record<string, string> }[] = useMemo(() => {
    const t = sinAcento(q);
    const base = cat === 'notarias' ? NOTARIAS.map((x) => ({ id: x.id, datos: { nombre: x.nombre, municipio: x.municipio, departamento: x.departamento, regional: x.regional, telefonos: x.telefonos, correo: x.correo, direccion: x.direccion ?? '' } }))
      : cat === 'comerciales' ? COMERCIALES.map((x) => ({ id: x.id, datos: { nombre: x.nombre, correo: x.correo } }))
        : cat === 'apoderados' ? APODERADOS.map((x) => ({ id: x.id, datos: { nombre: x.nombre } }))
          : cat === 'gestiones' ? GESTIONES_A_REALIZAR.map((x) => ({ id: x, datos: { nombre: x } }))
            : TB_VERBATIM.filter((x) => ACT[x.actividadId]).map((x) => ({ id: x.actividadId, datos: { queSignifica: x.queSignifica, queOcurre: x.queOcurre, accionCliente: x.accionCliente, requiereAccion: x.requiereAccion ? 'si' : 'no' } }));
    return t ? base.filter((r) => sinAcento(`${Object.values(r.datos).join(' ')} ${ACT[r.id]?.nombre ?? ''}`).includes(t)) : base;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat, q, cambiosConfig.length]);
  const campos = CAMPOS_CAT[cat];
  const titulo = (id: string | null, d: Record<string, string>) => (cat === 'verbatim' && id ? ACT[id].nombre : d.nombre || '');
  const guardar = async () => {
    if (!editar) return;
    const d = Object.fromEntries(Object.entries(editar.datos).map(([k, v]) => [k, v.trim()]));
    const falta = campos.find((c) => c.req && !d[c.k]);
    if (falta) return avisar(`Escribe ${falta.t.toLowerCase()}.`, 'error');
    if (d.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.correo)) return avisar('El correo no es válido.', 'error');
    const accion = editar.id ? 'editar' : 'nuevo';
    if (!(await guardarConfig({ c: 'catalogo', cat, accion, id: editar.id ?? nuevoId(cat.slice(0, 3)), datos: d }, 'catalogos', `${NOMBRE_CAT[cat]}: ${accion === 'nuevo' ? 'se agregó' : 'se editó'} «${titulo(editar.id, d)}».`))) return;
    avisar('Catálogo guardado.');
    setEditar(null);
  };
  const retirar = async (id: string, d: Record<string, string>) => {
    if (!(await guardarConfig({ c: 'catalogo', cat, accion: 'retirar', id }, 'catalogos', `${NOMBRE_CAT[cat]}: se retiró «${d.nombre}».`))) return;
    avisar(`«${d.nombre}» retirado del catálogo. Los casos que ya lo tienen no cambian.`);
    setEditar(null);
  };
  return (
    <Tarjeta cuerpo="p-0">
      <div className="flex flex-wrap items-center gap-2 border-b border-borde-suave p-4">
        {(Object.keys(NOMBRE_CAT) as Catalogo[]).map((id) => <button key={id} onClick={() => { setCat(id); setQ(''); }} className={cx('rounded-full px-3 py-1.5 text-sm font-medium', cat === id ? 'bg-primario text-white' : 'bg-fondo text-tinta-suave hover:text-tinta')}>{NOMBRE_CAT[id]}</button>)}
        <div className="relative ml-auto w-64"><Icon n="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-tenue" /><Entrada value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar" className="pl-9" /></div>
        {cat !== 'verbatim' && <Boton icono="plus" onClick={() => setEditar({ id: null, datos: Object.fromEntries(campos.map((c) => [c.k, ''])) })}>Agregar</Boton>}
      </div>
      <div className="max-h-[560px] overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-fondo text-left text-xs text-tinta-suave"><tr>{cat === 'verbatim' && <th className="px-4 py-2 font-medium">Actividad</th>}{campos.map((c) => <th key={c.k} className="px-4 py-2 font-medium">{c.t}</th>)}<th /></tr></thead>
          <tbody>{filas.slice(0, 300).map((r) => <tr key={r.id} className="border-t border-borde-suave align-top">{cat === 'verbatim' && <td className="px-4 py-2 font-medium">{ACT[r.id].nombre}</td>}{campos.map((c, j) => <td key={c.k} className={cx('px-4 py-2', j === 0 && cat !== 'verbatim' ? 'font-medium' : 'text-tinta-suave')}>{r.datos[c.k]}</td>)}<td className="px-3 py-2 text-right"><Boton v="fantasma" className="h-7 px-2 text-xs" icono="edit" onClick={() => setEditar({ id: r.id, datos: { ...r.datos } })}>Editar</Boton></td></tr>)}</tbody>
        </table>
        {!filas.length && <Vacio titulo="Sin resultados" icono="search" />}
        {filas.length > 300 && <p className="px-4 py-2 text-xs text-tinta-tenue">Mostrando 300 de {filas.length}. Usa el buscador.</p>}
      </div>
      <HistorialConfig area="catalogos" />
      {editar && (
        <Modal abierto onCerrar={() => setEditar(null)} titulo={`${editar.id ? 'Editar' : 'Agregar'} · ${NOMBRE_CAT[cat]}`} pie={<>{editar.id && cat !== 'verbatim' && <Boton v="peligro" className="mr-auto" onClick={() => retirar(editar.id!, editar.datos)}>Retirar</Boton>}<Boton v="secundario" onClick={() => setEditar(null)}>Cancelar</Boton><Boton icono="check" onClick={guardar}>Guardar</Boton></>}>
          <div className="space-y-3">
            {cat === 'verbatim' && editar.id && <p className="text-sm font-medium">{ACT[editar.id].nombre}</p>}
            {campos.map((c) => <Campo key={c.k} etiqueta={c.t} req={c.req}>{c.area ? <Area value={editar.datos[c.k] ?? ''} onChange={(e) => setEditar({ ...editar, datos: { ...editar.datos, [c.k]: e.target.value } })} /> : <Entrada value={editar.datos[c.k] ?? ''} onChange={(e) => setEditar({ ...editar, datos: { ...editar.datos, [c.k]: e.target.value } })} />}</Campo>)}
            {cat === 'verbatim' && <Campo etiqueta="¿El locatario debe hacer algo?"><Selector value={editar.datos.requiereAccion} onChange={(e) => setEditar({ ...editar, datos: { ...editar.datos, requiereAccion: e.target.value } })}><option value="si">Sí</option><option value="no">No</option></Selector></Campo>}
          </div>
        </Modal>
      )}
    </Tarjeta>
  );
}

export function Parametros() {
  const { guardarConfig, hoy, cambiosConfig } = useDatos();
  void cambiosConfig;
  const actuales = (): Record<string, string> => ({
    metaContractual: String(META_CONTRACTUAL), metaGpa: String(META_GPA), metaDocs: String(META_DOCS_MES),
    ...Object.fromEntries(Object.entries(TARIFAS_HONORARIOS).map(([a, v]) => [`tarifa:${a}`, String(v)])),
    ...Object.fromEntries(TIEMPO_PASO_PORTAL.slice(0, 4).map((v, i) => (v == null ? null : [`tiempoPaso:${i}`, String(v)])).filter((x): x is [string, string] => !!x)),
    riesgoAns: String(TIEMPOS.riesgoAns), mutacion: String(TIEMPOS.mutacion), unidadMutacion: TIEMPOS.unidadMutacion, avisoMutacion: String(TIEMPOS.avisoMutacion), porVencerMutacion: String(TIEMPOS.porVencerMutacion), plazoCompromiso: String(TIEMPOS.plazoCompromiso), estacionadoRegistro: String(TIEMPOS.estacionadoRegistro), franjaAtraso1: String(TIEMPOS.franjaAtraso1), franjaAtraso2: String(TIEMPOS.franjaAtraso2),
    ...Object.fromEntries(ETAPAS.flatMap((e) => PASOS_ETAPA[e].map((p, i) => [`paso|${e}|${i}`, String(p.dias)]))),
    celular: CANALES.celular, correo: CANALES.correo, horarioSemana: CANALES.horario[0], horarioViernes: CANALES.horario[1],
  });
  const [f, setF] = useState(actuales);
  const [anioNuevo, setAnioNuevo] = useState('');
  const base = actuales();
  const NOMBRES: Record<string, string> = { metaContractual: 'ANS contractual', metaGpa: 'Meta interna GPA', metaDocs: 'Meta de documentos recibidos', celular: 'Celular de atención', correo: 'Correo de atención', horarioSemana: 'Horario lunes a jueves', horarioViernes: 'Horario viernes', riesgoAns: 'ANS contractual en riesgo desde', mutacion: 'Tiempo de catastro', unidadMutacion: 'Unidad del tiempo de catastro', avisoMutacion: 'Catastro: contar lo que falta desde', porVencerMutacion: 'Catastro: en ámbar cuando falten', plazoCompromiso: 'Plazo que acepta el analista', estacionadoRegistro: 'Registro: estacionado desde', franjaAtraso1: 'Primera franja de atraso, hasta', franjaAtraso2: 'Segunda franja de atraso, hasta' };
  const nombre = (k: string) => (k.startsWith('tarifa:') ? `Tarifa ${k.slice(7)}` : k.startsWith('tiempoPaso:') ? `Tiempo informado · ${PASOS_PORTAL[Number(k.slice(11))]}` : k.startsWith('paso|') ? `Tiempo de etapa · ${PASOS_ETAPA[k.split('|')[1] as Etapa][Number(k.split('|')[2])].t}` : NOMBRES[k]);
  const cambios = Object.keys(f).filter((k) => f[k] !== (base[k] ?? ''));
  const guardar = async () => {
    if (cambios.some((k) => !f[k].trim())) return avisar('Hay un parámetro vacío.', 'error');
    if (Number(f.franjaAtraso2) <= Number(f.franjaAtraso1)) return avisar('La segunda franja de atraso debe ser mayor que la primera.', 'error');
    if (cambios.some((k) => /^\d+$/.test(f[k].trim()) && Number(f[k]) <= 0 && !['celular', 'correo'].includes(k))) return avisar('Los tiempos y valores deben ser mayores que cero.', 'error');
    for (const k of cambios) if (!(await guardarConfig({ c: 'parametro', clave: k, valor: f[k].trim() }, 'parametros', `${nombre(k)}: ${base[k] ?? '—'} → ${f[k].trim()}.`))) return;
    avisar(`${cambios.length === 1 ? 'Parámetro guardado' : `${cambios.length} parámetros guardados`}. Los indicadores se recalcularon.`);
  };
  const numero = (k: string) => <Entrada inputMode="numeric" className="w-40" value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value.replace(/\D/g, '') })} />;
  const texto = (k: string) => <Entrada className="max-w-md" value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} />;
  const fila = (t: string, v: React.ReactNode, d: string) => (
    <div className="grid gap-1 border-b border-borde-suave py-3 sm:grid-cols-[280px_1fr]"><div className="text-sm font-medium">{t}</div><div><div className="text-sm">{v}</div><div className="mt-0.5 text-xs text-tinta-tenue">{d}</div></div></div>
  );
  const botonGuardar = <Boton icono="check" disabled={!cambios.length} onClick={guardar}>Guardar{cambios.length ? ` (${cambios.length})` : ''}</Boton>;
  return (
    <div className="space-y-5">
      <Tarjeta titulo="Parámetros de la operación" acciones={botonGuardar}>
        {fila('ANS contractual Bancolombia (días calendario)', numero('metaContractual'), 'Desde la fecha de asignación hasta la radicación de la mutación catastral. Ahí cierra; lo que tarda catastro no suma.')}
        {fila('ANS contractual en riesgo desde (días calendario)', numero('riesgoAns'), 'Desde este día el caso sale en ámbar y entra a la alerta «En riesgo».')}
        {fila('Meta interna GPA (días hábiles)', numero('metaGpa'), 'Solo el tiempo atribuible a GPA (excluye locatario, banco, notaría y registro).')}
        {fila('Meta de documentos recibidos (casos por analista al mes)', numero('metaDocs'), 'Indicador del equipo de contacto.')}
        {Object.keys(f).filter((k) => k.startsWith('tarifa:')).sort().map((k) => <div key={k}>{fila(`Tarifa día a día por caso ${k.slice(7)}`, <div className="flex items-center gap-2">{numero(k)}<span className="text-xs text-tinta-tenue">{pesos(Number(f[k]))} antes de IVA</span></div>, 'Se causa y se factura al llegar a «Seguimiento registro EP». Cambia cada año con el IPC.')}</div>)}
        {fila('Agregar tarifa de otro año', <div className="flex items-center gap-2"><Entrada inputMode="numeric" className="w-28" placeholder={String(Number(hoy.slice(0, 4)) + 1)} value={anioNuevo} onChange={(e) => setAnioNuevo(e.target.value.replace(/\D/g, '').slice(0, 4))} /><Boton v="secundario" disabled={anioNuevo.length !== 4 || `tarifa:${anioNuevo}` in f} onClick={() => { setF({ ...f, [`tarifa:${anioNuevo}`]: '' }); setAnioNuevo(''); }}>Agregar año</Boton></div>, 'Escribe el año, agrégalo y digita su tarifa arriba.')}
        {fila('Celular de atención', texto('celular'), 'Portal y correos al locatario.')}
        {fila('Correo de atención', texto('correo'), 'Portal, correos al locatario y copia de todos los envíos.')}
        {fila('Horario lunes a jueves', texto('horarioSemana'), 'Portal y correos al locatario.')}
        {fila('Horario viernes', texto('horarioViernes'), 'Portal y correos al locatario.')}
        {PASOS_PORTAL.slice(0, 4).map((p, i) => (TIEMPO_PASO_PORTAL[i] == null ? null : <div key={p}>{fila(`Tiempo informado · ${p} (días ${UNIDAD_PASO_PORTAL[i]})`, numero(`tiempoPaso:${i}`), 'Lo que se le informa al locatario en el portal. Los dos pasos de la mutación salen de los tiempos de abajo.')}</div>))}
        <div className="flex justify-end pt-3">{botonGuardar}</div>
      </Tarjeta>
      <Tarjeta titulo="Tiempo de catastro" acciones={botonGuardar}>
        {fila('Lo que tarda catastro en finalizar la mutación', <div className="flex flex-wrap items-center gap-2">{numero('mutacion')}<Selector aria-label="Unidad del tiempo de catastro" className="w-40" value={f.unidadMutacion} onChange={(e) => setF({ ...f, unidadMutacion: e.target.value })}><option value="calendario">días calendario</option><option value="hábiles">días hábiles</option></Selector></div>, 'Se cuenta desde la radicación. Cambia aquí el número o la unidad si catastro confirma otra cosa.')}
        {fila('Contar lo que falta desde (días radicada)', numero('avisoMutacion'), 'Antes de este día la ficha solo dice «En plazo».')}
        {fila('En ámbar cuando falten (días)', numero('porVencerMutacion'), 'Mutaciones radicadas que están por vencer.')}
      </Tarjeta>
      <Tarjeta titulo="Orden de gestión" acciones={botonGuardar}>
        {fila('Primera franja: vencido hasta (días hábiles)', numero('franjaAtraso1'), 'De 1 día a este número. Es la que se atiende de última.')}
        {fila('Segunda franja: vencido hasta (días hábiles)', numero('franjaAtraso2'), 'Desde el día siguiente a la primera franja hasta este número. Lo que pase de aquí es la franja más vencida y se atiende primero.')}
      </Tarjeta>
      <Tarjeta titulo="Tiempos de las etapas" acciones={botonGuardar}>
        {ETAPAS.map((e) => <div key={e}><div className="pt-3 text-xs font-semibold uppercase tracking-wide text-tinta-tenue">{ETAPA_CORTA[e]}</div>{PASOS_ETAPA[e].map((p, i) => <div key={p.t}>{fila(p.t, numero(`paso|${e}|${i}`), e === 'MUTACIÓN CATASTRAL' ? 'Es el ANS de radicación: se cuenta desde el buen registro y se informa en el portal.' : e === 'CONTACTO CON EL LOCATARIO' && i === 0 ? 'También es el máximo para el primer contacto.' : 'Días hábiles.')}</div>)}</div>)}
        <div className="pt-3 text-xs font-semibold uppercase tracking-wide text-tinta-tenue">Otros tiempos</div>
        {fila('Registro: estacionado desde (días hábiles)', numero('estacionadoRegistro'), 'El Anexo no lo fija: es el promedio general del registro.')}
        {fila('Plazo que acepta el analista (días hábiles)', numero('plazoCompromiso'), 'Si el locatario pide más, el caso pasa a Escalado al banco con aviso.')}
        {fila('Seguimiento y ANS de cada actividad', 'Tabla de asignaciones → Editar actividad', 'Allí se edita cada cuántos días se hace seguimiento y el ANS de cada actividad.')}
        <div className="flex justify-end pt-3">{botonGuardar}</div>
      </Tarjeta>
      <Tarjeta titulo="Reglas del proceso">
        {fila('Estado FINALIZADO', 'Al radicar la mutación catastral', 'Igual que en Bizagi. El caso sigue en gestión hasta recibir la mutación finalizada.')}
        {fila('Casos suspendidos', 'Siguen generando alertas', 'Se mide cuánto tiempo pasa cada caso en suspendido.')}
        {fila('Reparto de contacto', 'Por contrato, por turnos según el orden de llegada', 'El primer contrato que llega va a la primera persona, el segundo a la segunda, y así. No importa el número del contrato. Cada contrato se puede cambiar en «Asignación por contrato».')}
      </Tarjeta>
      <div className="overflow-hidden rounded-xl border border-borde bg-white empty:hidden"><HistorialConfig area="parametros" /></div>
    </div>
  );
}

function EditorPlantilla({ id, onCerrar }: { id: IdPlantilla; onCerrar: () => void }) {
  const { guardarConfig } = useDatos();
  const conFormato = tieneHtml(id);
  const version = versionPlantilla(id);
  const [asunto, setAsunto] = useState(version?.asunto ?? moldeAsunto(id));
  const [nombre, setNombre] = useState(PLANTILLAS[id].nombre);
  const [cuando, setCuando] = useState(PLANTILLAS[id].cuando);
  const [texto, setTexto] = useState(version?.texto ?? MOLDE_TEXTO[id] ?? '');
  const marco = useRef<HTMLIFrameElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const [inicial] = useState(() => (conFormato ? htmlEditable(id) : ''));
  const insertar = (campo: string) => {
    const t = `{{${campo}}}`;
    if (conFormato) { const d = marco.current?.contentDocument; marco.current?.contentWindow?.focus(); d?.execCommand('insertText', false, t); return; }
    const a = area.current; if (!a) return;
    const i = a.selectionStart ?? texto.length, j = a.selectionEnd ?? i;
    setTexto(texto.slice(0, i) + t + texto.slice(j));
  };
  const guardar = async () => {
    if (!asunto.trim()) return avisar('Escribe el asunto.', 'error');
    if (!conFormato && !texto.trim()) return avisar('Escribe el texto del correo.', 'error');
    const d = marco.current?.contentDocument;
    const v = conFormato ? { asunto: asunto.trim(), html: `<!doctype html>${empacarHtml(id, d?.documentElement.outerHTML ?? inicial)}` } : { asunto: asunto.trim(), texto };
    if (!(await guardarConfig({ c: 'plantilla', id, v, nombre: nombre.trim() || undefined, cuando: cuando.trim() || undefined }, 'plantillas', `Plantilla ${id} editada (${nombre.trim()}).`))) return;
    avisar('Plantilla guardada. Los próximos envíos salen así; lo ya enviado no cambia.');
    onCerrar();
  };
  const restaurar = async () => {
    if (!(await guardarConfig({ c: 'plantilla', id, v: {} }, 'plantillas', `Plantilla ${id}: se volvió a la original.`))) return;
    avisar('Plantilla original restaurada.');
    onCerrar();
  };
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Nombre de la plantilla"><Entrada value={nombre} onChange={(e) => setNombre(e.target.value)} /></Campo>
        <Campo etiqueta="Cuándo se envía"><Entrada value={cuando} onChange={(e) => setCuando(e.target.value)} /></Campo>
      </div>
      <Campo etiqueta="Asunto" req><Entrada value={asunto} onChange={(e) => setAsunto(e.target.value)} /></Campo>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_230px]">
        <div>
          <div className="mb-1 text-xs font-medium text-tinta-suave">Cuerpo del correo{conFormato ? ': haz clic en el texto y escribe' : ''}</div>
          {conFormato
            ? <iframe ref={marco} title="Editar correo" srcDoc={inicial} sandbox="allow-same-origin" className="h-[520px] w-full rounded-lg border border-borde bg-white" onLoad={(e) => { const d = e.currentTarget.contentDocument; if (d) d.designMode = 'on'; }} />
            : <Area ref={area} rows={14} value={texto} onChange={(e) => setTexto(e.target.value)} />}
        </div>
        <div>
          <div className="mb-1 text-xs font-medium text-tinta-suave">Datos que se llenan solos</div>
          <p className="mb-2 text-[11px] text-tinta-tenue">Ubica el cursor en el correo y elige el dato. Se llena con la información de cada caso; no lo escribas a mano.</p>
          <ul className="max-h-[470px] space-y-1 overflow-auto">{CAMPOS_PLANTILLA.map((c) => <li key={c.campo}><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertar(c.campo)} className="w-full rounded-md border border-borde px-2 py-1 text-left text-xs hover:border-primario hover:bg-primario-suave/40"><b className="block">{c.nombre}</b><span className="text-[11px] text-tinta-tenue">{c.origen}</span></button></li>)}</ul>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-borde-suave pt-3">
        {version?.asunto && <Boton v="fantasma" className="mr-auto" onClick={restaurar}>Volver a la original</Boton>}
        <Boton v="secundario" onClick={onCerrar}>Cancelar</Boton>
        <Boton icono="check" onClick={guardar}>Guardar</Boton>
      </div>
    </div>
  );
}

export function Plantillas() {
  const { casos, cambiosConfig } = useDatos();
  void cambiosConfig;
  const ids = Object.keys(PLANTILLAS) as IdPlantilla[];
  const [id, setId] = useState<IdPlantilla>(ids[0]);
  const [editando, setEditando] = useState(false);
  // Para la vista previa, primero los casos que ya tienen los datos de la notaría.
  const ejemplos = useMemo(() => casos.filter((c) => c.contactos.some((x) => x.correo) && c.estado === 'EN TRÁMITE').sort((a, b) => Number(!!b.escritura.protocolista) - Number(!!a.escritura.protocolista)).slice(0, 30), [casos]);
  const [cod, setCod] = useState('');
  const caso = ejemplos.find((c) => c.codigo === cod) ?? ejemplos[0];
  const cuando = (pid: IdPlantilla) => [...Object.entries(PLANTILLA_AL_ENTRAR).filter(([k, v]) => v === pid && ACT[k]).map(([k]) => `Automática al entrar a «${ACT[k].nombre}»`), ...Object.entries(PLANTILLA_RECORDATORIO).filter(([k, v]) => v === pid && ACT[k]).map(([k]) => `Recordatorio en «${ACT[k].nombre}»`)];
  const editada = (p: IdPlantilla) => !!versionPlantilla(p)?.asunto;
  return (
    <div className="grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
      <Tarjeta titulo="Plantillas" cuerpo="p-2">
        <ul>{ids.map((p) => <li key={p}><button onClick={() => { setId(p); setEditando(false); }} className={cx('w-full rounded-lg px-3 py-2 text-left text-sm', id === p ? 'bg-primario-suave text-primario' : 'hover:bg-fondo')}><b>{p.replace('P', 'Plantilla ')}</b> · {PLANTILLAS[p].nombre}{editada(p) && <Pildora className="ml-1 bg-amber-50 text-amber-800">Editada</Pildora>}<span className="block text-[11px] text-tinta-tenue">{PLANTILLAS[p].cuando}</span></button></li>)}</ul>
      </Tarjeta>
      <div className="min-w-0 space-y-5">
        <Tarjeta titulo={`${id.replace('P', 'Plantilla ')} · ${PLANTILLAS[id].nombre}`} sub={cuando(id).join(' · ') || PLANTILLAS[id].cuando} acciones={!editando && <div className="flex flex-wrap items-center gap-2">{caso && <Selector value={caso.codigo} onChange={(e) => setCod(e.target.value)} className="w-64" aria-label="Caso de ejemplo">{ejemplos.map((c) => <option key={c.codigo} value={c.codigo}>Ejemplo: contrato {c.contratos[0]} · {c.locatario}</option>)}</Selector>}<Boton icono="edit" onClick={() => setEditando(true)}>Editar plantilla</Boton></div>}>
          {editando ? <EditorPlantilla key={id} id={id} onCerrar={() => setEditando(false)} /> : caso ? <VistaCorreo correo={correoDe(id, caso)} caso={caso} /> : <p className="text-sm text-tinta-suave">Cuando haya casos cargados con correo verás aquí la vista previa. Ya puedes editar la plantilla.</p>}
          {!editando && <p className="mt-3 text-xs text-tinta-tenue">Notaría, protocolista, teléfono y correo de la notaría se toman de la base (columnas Y, AD, AC y AB) o de la ficha del caso. Cada envío queda en la línea de tiempo y en la pestaña Notificaciones del caso.</p>}
        </Tarjeta>
        <div className="overflow-hidden rounded-xl border border-borde bg-white empty:hidden"><HistorialConfig area="plantillas" /></div>
      </div>
    </div>
  );
}

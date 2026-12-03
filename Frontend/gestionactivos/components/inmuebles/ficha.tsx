'use client';
import { TramitesGastos } from './tramites-gastos';
import { diasMutacion, textoPlazoMutacion, TIEMPOS } from '@/lib/inmuebles/dominio/parametros';
import { flujoDe } from '@/lib/inmuebles/dominio/actividades';
import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ACT, ACTIVIDADES, actividadesPermitidas, esEscalado, ETAPAS, ETAPA_CORTA, etapaBizagi, GUIA, RESPONSABLE_NOMBRE, SIGUIENTES } from '@/lib/inmuebles/dominio/actividades';
import { analistaDeContrato, esElegible, historialContrato, contratoClave } from '@/lib/inmuebles/dominio/asignacion';
import { aDia, deDia, diasCalendario, diasHabiles, fmt, fmtHora, sumarHabiles } from '@/lib/inmuebles/dominio/calendario';
import { ETAPA_CONTACTO, estadoEtapa, NIVEL_ETAPA, planEtapa } from '@/lib/inmuebles/dominio/plazos';
import { fechaUltimaGestion, META_CONTRACTUAL, META_GPA, periodosSuspension, proximaGestion, relacionados, requiereSeguimiento } from '@/lib/inmuebles/dominio/indicadores';
import { analistaPara, cargaPorUsuario, MAX_DIAS_AGENDA, prgActual, ultimaFechaBizagi, ultimaFechaCaso } from '@/lib/inmuebles/dominio/motor';

/** Valor especial del «preset» del panel de gestión: abre el agendamiento de llamada (botón de la Situación). */
export const AGENDAR = '__agendar';
/** Preset de «Registrar llamada realizada» (llamada agendada del día o vencida). */
export const LLAMADA = '__llamada';
/** Preset de «Registrar llamada o seguimiento» en contacto: abre el panel con la llamada ya marcada. */
export const LLAMAR = '__llamar';
import type { Caso, Documento, Estado, Etapa, Hito, ResultadoContacto } from '@/lib/inmuebles/dominio/tipos';
import type { Diagnostico } from '@/lib/inmuebles/dominio/prioridad';
import { agendaDeLlamada, clasificarLlamada, opcionesManuales } from '@/lib/inmuebles/dominio/clasificacion';
import { esSinContacto, etiquetaResultadoContacto, intentosSinContactoEfectivo, llamadasDelTramoActual, RESULTADOS_CONTACTO } from '@/lib/inmuebles/dominio/contactabilidad';
import { APODERADOS, CHECKLIST, CHK, COM, COMERCIALES, MUNICIPIOS, NOTARIAS, ORIP, regionalDe, TIPOS_CORRECCION, TIPOS_INMUEBLE, etiquetaMunicipio } from '@/lib/inmuebles/datos/catalogos';
import { actividadNombre, api, nombreUsuario, rolDe, useDatos, type Derivados } from '@/components/inmuebles/store';
import { TablaCasos } from './casos';
import { TipificarDocs, TipificarEscalado, TipificarIlocalizado } from './tipificaciones';
import { errorEscalamiento, escalamientoSugerido, faltantesDeVarios, ilocalizadoSugerido, MOTIVOS_ESCALADO, observacionAutomatica, type Escalamiento } from '@/lib/inmuebles/dominio/tipificacion';
import { correoDe, EnviarNotificacion, MarcoCorreo, VistaCorreo } from './notificaciones';
import { A_NOTARIA, CONTEXTO_PLANTILLA, PLANTILLA_AL_ENTRAR, PLANTILLA_RECORDATORIO, PLANTILLAS, type IdPlantilla } from '@/lib/inmuebles/dominio/notificaciones';
import { RepositorioCaso } from './documentos';
import { ACTIVIDADES_GUIADAS, PanelGuiado } from './gestion-guiada';
import { faltanParaPasar, ultimoDoc } from '@/lib/inmuebles/dominio/documentos';
import { BarraCola, pasoSiguiente, Situacion } from './situacion';
import { ACTOR_COLOR, Segmentos } from './graficos';
import { avisar, Boton, Buscable, Campo, Copiar, cx, DatoContacto, Entrada, Area, EtiquetaAlerta, EtiquetaEstado, EtiquetaResponsable, Icon, Modal, ModalTrabajo, Pestanas, pesos, Pildora, Selector, Tarjeta, Vacio } from './ui';

type Modo = 'gpa' | 'banco';

// El panel de gestión vive en la dirección (?gestion=1), como los modales de Trámites (src/lib/modalesDetalle.ts):
// «Atrás» lo cierra y se abre al instante, sin volver a pedir la página.
const conGestion = (abrir: boolean) => {
  const u = new URL(window.location.href);
  if (abrir) { u.searchParams.set('gestion', '1'); window.history.pushState(null, '', u); }
  else { u.searchParams.delete('gestion'); window.history.replaceState(null, '', u); }
};

const tituloGestion = (act: string) => (act === LLAMADA ? 'Registrar la llamada agendada' : act === LLAMAR ? 'Registrar llamada' : act === AGENDAR ? 'Agendar llamada' : act ? `Pasar a ${ACT[act]?.nombre ?? act}` : 'Registrar gestión');

export function FichaCaso({ codigo, modo = 'gpa', modoCola = false, tabInicial }: { codigo: string; modo?: Modo; modoCola?: boolean; tabInicial?: string | null }) {
  const { porCodigo, derivados, casos, usuario, diag, cola, acceso, esContingencia, modo: modoApp, tieneCoordinacion, asegurarCompleto } = useDatos();
  const caso = porCodigo.get(codigo);
  // La lista trae el caso sin la trazabilidad de la base: al abrir la ficha se pide completo
  useEffect(() => { if (codigo) void asegurarCompleto(codigo); }, [codigo, asegurarCompleto]);
  type TabFicha = 'resumen' | 'historial' | 'notif' | 'docs' | 'tg' | 'rel';
  // Enlaces viejos: «traza» quedó en Historial; «datos» se edita desde Resumen
  const inicial = (tabInicial === 'traza' ? 'historial' : ['historial', 'notif', 'docs', 'tg', 'rel'].includes(tabInicial ?? '') ? tabInicial : 'resumen') as TabFicha;
  const [tab, setTab] = useState<TabFicha>(inicial);
  const [preset, setPreset] = useState<{ act: string; n: number }>({ act: '', n: 0 });
  const [notif, setNotif] = useState(false);
  const sp = useSearchParams();
  const panelAbierto = sp.get('gestion') === '1';
  useEffect(() => { setPreset({ act: '', n: 0 }); setTab(inicial); }, [codigo]);
  const cerrarPanel = useCallback(() => conGestion(false), []);
  if (!caso) return <Tarjeta><Vacio titulo={`No existe el caso ${codigo}`} texto="Revisa el código o búscalo en la bandeja." icono="search" /></Tarjeta>;
  const d = derivados.get(codigo)!;
  const rel = relacionados(caso, casos);
  const a = ACT[caso.actividadId];
  const soloConsulta = modo === 'gpa' && acceso(caso) === 'consulta';
  const editable = modo === 'gpa' && usuario?.rol !== 'BANCO' && !soloConsulta;
  const docsPend = caso.documentos.filter((x) => x.estado === 'POR REVISAR').length;
  const sigCola = cola.find((c) => c.codigo !== caso.codigo && (!caso.contratos[0] || c.contratos[0] !== caso.contratos[0]));
  const abrir = (act: string) => { setPreset((p) => ({ act, n: p.n + 1 })); if (!panelAbierto) conGestion(true); };
  const alGuardar = () => {
    conGestion(false);
    setPreset({ act: '', n: 0 });
    // El siguiente pendiente sale en el aviso (antes era una franja verde encima de la ficha)
    if (!modoCola && sigCola) avisar(`Tu siguiente pendiente: contrato ${sigCola.contratos[0] ?? sigCola.codigo}`, 'info', { t: 'Ir', href: `/inmuebles/caso?id=${sigCola.codigo}&cola=1` });
  };
  return (
    <div className="space-y-4">
      {modo === 'gpa' && modoCola && <BarraCola codigo={caso.codigo} />}
      {soloConsulta && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
          <Icon n="eye" className="h-4 w-4" />Este caso ya pasó a <b>{ACT[caso.actividadId].nombre}</b> y ahora lo gestiona <b>{nombreUsuario(caso.analistaId)}</b>. Puedes consultarlo, pero no registrar gestiones.
          {!modoCola && sigCola && <Link href={`/inmuebles/caso?id=${sigCola.codigo}&cola=1`} className="ml-auto font-semibold text-sky-800 hover:underline">Ir a tu siguiente pendiente →</Link>}
        </div>
      )}
      {modo === 'gpa' && esContingencia(caso) && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <Icon n="users" className="h-4 w-4" />Gestionas este caso por <b>contingencia</b>: sigue asignado a <b>{nombreUsuario(caso.analistaId)}</b> y tu gestión queda a tu nombre.
        </div>
      )}
      <Cabecera caso={caso} d={d} modo={modo}>
        {editable && <Situacion caso={caso} dg={diag.get(caso.codigo)!} onActividad={abrir} onComentar={() => abrir(ACT[caso.actividadId].grupo === 'CONTACTO' ? LLAMAR : '')} onDocs={() => setTab('docs')} onNotificar={(PLANTILLA_AL_ENTRAR[caso.actividadId] || PLANTILLA_RECORDATORIO[caso.actividadId]) && !(caso.actividadId === 'contacto-inicial' && (caso.hitos.notificacionInicial || caso.validacionDatosContacto === 'SIN_VALIDACION_DATOS_CONTACTO')) ? () => setNotif(true) : undefined} onAgendar={() => abrir(AGENDAR)} onLlamada={() => abrir(LLAMADA)} />}
      </Cabecera>
      {notif && <EnviarNotificacion caso={caso} id={PLANTILLA_AL_ENTRAR[caso.actividadId] ?? PLANTILLA_RECORDATORIO[caso.actividadId] ?? 'P2'} onCerrar={() => setNotif(false)} />}
      <Tarjeta cuerpo="p-0">
        <Pestanas
          className="px-3"
          activa={tab}
          onCambio={setTab}
          items={[
            { id: 'resumen', t: 'Resumen', icono: 'home' },
            { id: 'historial', t: 'Historial', icono: 'clock', n: caso.gestiones.filter((g) => modo === 'gpa' || !g.interno).length },
            // Pestaña propia de los correos enviados, como en el prototipo (pedido del usuario, 2026-12-03)
            { id: 'notif', t: 'Notificaciones', icono: 'mail', n: caso.gestiones.filter((g) => (g.notificacion || g.avisoBanco) && (modo === 'gpa' || !g.interno)).length || undefined },
            { id: 'docs', t: 'Documentos', icono: 'file', n: docsPend || undefined },
            // Trámites, gastos y anticipos creados desde el caso (etapa 4); el banco no los ve
            ...(modo === 'gpa' ? [{ id: 'tg' as const, t: 'Trámites y gastos', icono: 'layers' }] : []),
            { id: 'rel', t: 'Relacionados', icono: 'link', n: rel.length },
          ]}
        />
        <div className="p-5">
          {tab === 'resumen' && <Resumen caso={caso} d={d} editable={editable} />}
          {tab === 'historial' && <Historial caso={caso} modo={modo} />}
          {tab === 'notif' && <Historial caso={caso} modo={modo} soloCorreos />}
          {tab === 'docs' && <RepositorioCaso caso={caso} editable={modo === 'gpa' && usuario?.rol !== 'BANCO' && (editable || usuario?.rol === 'ABOGADO' || usuario?.rol === 'COORDINADOR')} />}
          {tab === 'tg' && modo === 'gpa' && <TramitesGastos caso={caso} editable={editable && usuario?.rol !== 'ABOGADO'} />}
          {tab === 'rel' && (
            <div className="space-y-3">
              {rel.length > 0 && editable && !(tieneCoordinacion && modoApp === 'supervision') && <Link href={`/inmuebles/masiva?codigos=${[caso.codigo, ...rel.map((r) => r.codigo)].join(',')}`}><Boton v="secundario" icono="users">Gestionar los {rel.length + 1} casos juntos</Boton></Link>}
              <div className="-mx-5"><TablaCasos comentariosInternos={modo === 'gpa'} casos={rel} columnas={['codigo', 'prg', 'matricula', 'locatario', 'estado', 'actividad', 'analista', 'alerta']} hrefCaso={modo === 'gpa' ? (c) => `/inmuebles/caso?id=${c.codigo}` : null} vacio={<Vacio titulo="Sin casos relacionados" />} /></div>
            </div>
          )}
        </div>
      </Tarjeta>
      {editable && (
        <ModalTrabajo abierto={panelAbierto} onCerrar={cerrarPanel} titulo={tituloGestion(preset.act)} sub={<>Contrato {caso.contratos[0] ?? caso.codigo} · {prgActual(caso)} · {a.nombre}</>}>
          <PanelGestion caso={caso} key={`${caso.codigo}|${caso.actividadId}|${caso.gestiones.filter((g) => !g.automatica).length}`} preset={preset} onGuardado={alGuardar} />
        </ModalTrabajo>
      )}
      {modo === 'banco' && <p className="text-xs text-tinta-tenue">Responsable actual: {RESPONSABLE_NOMBRE[a.responsable]}.</p>}
    </div>
  );
}

/** Dos iniciales para el círculo de la persona a cargo. */
const iniciales = (nombre: string) => nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '—';

function Cabecera({ caso, d, modo, children }: { caso: Caso; d: Derivados; modo: Modo; children?: React.ReactNode }) {
  const { usuario, reasignar, actualizarDatos, usuarios, asignaciones, casos, diag } = useDatos();
  const [reas, setReas] = useState(false);
  // «Eliminar caso» (quien lo creó) del prototipo: pendiente en el servidor, por ahora no se ofrece
  const [prg, setPrg] = useState<string | null>(null);
  const [nuevoAn, setNuevoAn] = useState('');
  const [motivo, setMotivo] = useState('');
  const a = ACT[caso.actividadId];
  // Reasignación manual: la coordinación siempre; la persona que tiene el caso, para entregarlo (con motivo).
  const esCoord = modo === 'gpa' && (usuario?.rol === 'COORDINADOR' || (!!usuario && caso.analistaId === usuario.id));
  const porContrato = esElegible(caso.estado, caso.actividadId);
  const clave = porContrato ? contratoClave(caso.contratos, asignaciones) : '';
  const asig = porContrato ? analistaDeContrato(asignaciones, caso.contratos) : null;
  const hist = clave ? historialContrato(asignaciones, clave) : [];
  const delContrato = clave ? casos.filter((c) => c.contratos.some((k) => k.replace(/\D/g, '') === clave) && esElegible(c.estado, c.actividadId)) : [];
  const candidatos = usuarios.filter((u) => u.activo && u.grupo && u.id !== caso.analistaId && (usuario?.rol === 'COORDINADOR' || u.grupo === a.grupo));
  const ORIGEN: Record<string, string> = { HISTORICO: 'Distribución anterior', AUTOMATICA: 'Automática', MANUAL: 'Manual' };
  const prgsContrato = casos.filter((c) => c.contratos[0] && c.contratos[0] === caso.contratos[0] && requiereSeguimiento(c)).length;
  const dg = diag.get(caso.codigo);
  // Rediseño 2026-11-17 (decisión del usuario): quién, en qué etapa va, tres relojes con nombre propio (solo se
  // resalta la próxima gestión, que es lo que controla la analista) y debajo la barra de acciones.
  return (
    // Sin overflow-hidden: recortaba los menús de «Más acciones» y de alertas de la barra de abajo.
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      {/* Franja con el degradado turquesa de la app (el mismo del saludo) */}
      <div className="h-1.5 rounded-t-xl bg-gradient-to-r from-[#5eead4] via-[#06b6d4] to-[#0e7490]" />
      <div className="space-y-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
          <div className="flex min-w-0 items-start gap-4">
            <span className="hidden h-12 w-12 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#5eead4] via-[#06b6d4] to-[#0e7490] text-white shadow-lg shadow-cyan-200/60 sm:grid"><Icon n="building" className="h-6 w-6" /></span>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-700">Contrato</div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-slate-800 tabular-nums">{caso.contratos.join(' · ') || '—'}</h1>
                {caso.estado !== 'EN TRÁMITE' && <EtiquetaEstado e={caso.estado} />}
                {caso.validacionDatosContacto === 'SIN_VALIDACION_DATOS_CONTACTO' && <Pildora className="bg-amber-50 text-amber-900">Sin validación de datos de contacto</Pildora>}
                {caso.transferenciaTercero && <Pildora className="bg-violet-50 text-violet-800">Transferencia a tercero</Pildora>}
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-2 text-sm">
                <span className="font-semibold text-slate-700">{caso.locatario}</span>
                <span className="text-xs text-slate-400">{caso.tipoDocumento} {caso.documento}</span>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="inline-flex items-center gap-1 rounded-md bg-cyan-50 px-2 py-1 font-semibold text-cyan-800 ring-1 ring-cyan-100" title={caso.prgs.map((x) => x.prg).join(' → ')}>
                  <span className="tabular-nums">{prgActual(caso)}</span>
                  {prgsContrato > 1 && <span className="font-normal text-cyan-700">· {prgsContrato} PRG en el contrato</span>}
                  {modo === 'gpa' && caso.prgs.length < 5 && <button onClick={() => setPrg('')} className="ml-0.5 rounded text-cyan-700 hover:bg-cyan-100" title="Agregar PRG nuevo"><Icon n="plus" className="h-3.5 w-3.5" /></button>}
                </span>
                <span className="inline-flex items-center gap-1 rounded-md bg-slate-50 px-2 py-1 text-slate-600 ring-1 ring-slate-200"><span className="text-slate-400">Matrícula</span><b className="font-semibold tabular-nums">{caso.matricula || '—'}</b></span>
                <span className="inline-flex items-center gap-1 rounded-md bg-slate-50 px-2 py-1 text-slate-600 ring-1 ring-slate-200"><Icon n="map" className="h-3 w-3 text-slate-400" />{caso.municipio.split(',')[0] || '—'}</span>
              </div>
              {caso.motivoEstado && (caso.estado === 'SUSPENDIDO' || caso.estado === 'DESISTIDO') && <p className="mt-2 text-xs text-ambar">Motivo: {caso.motivoEstado}</p>}
            </div>
          </div>
          <div className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 sm:w-auto sm:min-w-[260px] sm:max-w-sm">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Actividad actual</div>
            <div className="mt-0.5 text-sm font-semibold leading-snug text-slate-800">{a.nombre}</div>
            <div className="mt-1 text-[11px] text-slate-500"><span className="text-slate-400">Etapa Bizagi:</span> {etapaBizagi(caso.actividadId)}</div>
            <div className="mt-2.5 flex items-center gap-2 border-t border-slate-200 pt-2.5 text-xs text-slate-500">
              {modo === 'gpa' ? (
                <>
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-cyan-600 text-[10px] font-bold text-white">{iniciales(nombreUsuario(caso.analistaId))}</span>
                  <span className="min-w-0 leading-tight"><span className="block text-[10.5px] text-slate-400">A cargo de</span><b className="block truncate font-semibold text-slate-700">{nombreUsuario(caso.analistaId)}</b></span>
                </>
              ) : <span>En manos de <b className="font-semibold text-slate-700">{RESPONSABLE_NOMBRE[a.responsable]}</b></span>}
              {esCoord && <button onClick={() => { setNuevoAn(''); setMotivo(''); setReas(true); }} className="ml-auto shrink-0 rounded-md px-2 py-1 font-semibold text-primario hover:bg-cyan-50">Reasignar</button>}
            </div>
          </div>
        </div>
        <Etapas caso={caso} />
        <Relojes caso={caso} d={d} dg={modo === 'gpa' ? dg : undefined} />
      </div>
      {children}
      <Modal abierto={reas} onCerrar={() => setReas(false)} titulo={`Reasignar contrato ${caso.contratos[0] ?? caso.codigo}`} pie={<><Boton v="secundario" onClick={() => setReas(false)}>Cancelar</Boton><Boton disabled={!nuevoAn || !motivo.trim()} onClick={async () => { if (!(await reasignar(caso.codigo, nuevoAn, motivo.trim()))) return; setReas(false); avisar(porContrato && delContrato.length > 1 ? `Contrato ${clave} reasignado a ${nombreUsuario(nuevoAn)} (${delContrato.length} casos).` : `${caso.codigo} reasignado a ${nombreUsuario(nuevoAn)}.`); }}>Reasignar</Boton></>}>
        <div className="space-y-3">
          {porContrato ? (
            <div className="rounded-lg bg-fondo p-3 text-xs text-tinta-suave">
              Se reasigna el contrato <b className="text-tinta">{clave || 'sin número'}</b>{delContrato.length > 1 && <> y sus <b className="text-tinta">{delContrato.length} casos</b> ({delContrato.map((c) => prgActual(c)).join(', ')})</>}.
              {asig && <div className="mt-1 text-xs">Asignación actual: {nombreUsuario(asig.analistaId)} · {ORIGEN[asig.origen]} · {fmt(asig.fecha)}{asig.posicion ? ` · posición ${asig.posicion}` : ''}</div>}
            </div>
          ) : null}
          <Campo etiqueta="Nueva persona responsable" req><Selector value={nuevoAn} onChange={(e) => setNuevoAn(e.target.value)}><option value="">Selecciona…</option>{candidatos.map((u) => <option key={u.id} value={u.id}>{u.nombre}{u.grupo === a.grupo ? '' : ` — ${u.grupo} (otro equipo)`}</option>)}</Selector></Campo>
          <Campo etiqueta="Motivo" req ayuda="Queda en la trazabilidad del caso y en el historial de asignaciones."><Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: equilibrar carga, cambio de equipo…" /></Campo>
          {hist.length > 0 && (
            <div>
              <div className="mb-1 text-xs font-semibold text-tinta-suave">Historial de asignación del contrato</div>
              <ul className="space-y-1 text-xs text-tinta-suave">{hist.map((r, i) => <li key={i}>{fmt(r.fecha)} · <b className="text-tinta">{nombreUsuario(r.analistaId)}</b> · {ORIGEN[r.origen]} · {r.regla}{r.usuarioId !== 'sistema' && ` · por ${nombreUsuario(r.usuarioId)}`}{r.motivo && ` · «${r.motivo}»`}</li>)}</ul>
            </div>
          )}
        </div>
      </Modal>
      <Modal abierto={prg !== null} onCerrar={() => setPrg(null)} titulo="Agregar PRG" pie={<><Boton v="secundario" onClick={() => setPrg(null)}>Cancelar</Boton><Boton disabled={!prg?.trim()} onClick={async () => { if (!(await actualizarDatos(caso.codigo, { prgs: [...caso.prgs, { prg: prg!.trim().toUpperCase(), fecha: new Date().toISOString().slice(0, 10) }] }, `PRG nuevo ${prg!.trim().toUpperCase()} (queda como actual)`))) return; setPrg(null); avisar('PRG agregado; queda como PRG actual.'); }}>Agregar</Boton></>}>
        <Campo etiqueta="Nuevo PRG asignado por el banco" ayuda="El último PRG agregado queda como actual. Los anteriores se conservan para las búsquedas."><Entrada value={prg ?? ''} onChange={(e) => setPrg(e.target.value)} placeholder="PRG_2026_1234567" /></Campo>
      </Modal>
    </section>
  );
}

/** Las cinco etapas con la fecha en que el caso entró a cada una. */
function Etapas({ caso }: { caso: Caso }) {
  const a = ACT[caso.actividadId];
  const iActual = ETAPAS.indexOf(a.etapa);
  const fin = caso.actividadId === 'mutacion-finalizada';
  const entrada = (e: string) => caso.historial.find((t) => ACT[t.actividadId].etapa === e)?.entrada;
  return (
    <ol className="grid grid-cols-5 gap-2">
      {ETAPAS.map((e, i) => {
        const hecho = i < iActual || fin, actual = i === iActual && !fin;
        const desde = entrada(e);
        return (
          <li key={e} className="min-w-0" title={desde ? `${ETAPA_CORTA[e]} · desde el ${fmt(desde)}` : `${ETAPA_CORTA[e]} · pendiente`}>
            <div className={cx('h-1.5 rounded-full', hecho ? 'bg-emerald-500' : actual ? 'bg-primario' : 'bg-slate-200')} />
            <div className={cx('mt-1.5 truncate text-[11px] font-semibold', actual ? 'text-cyan-700' : hecho ? 'text-slate-600' : 'text-slate-400')}>{ETAPA_CORTA[e]}</div>
            <div className="hidden truncate text-[10.5px] tabular-nums text-slate-400 sm:block">{desde && (hecho || actual) ? `desde ${fmt(desde).slice(0, 5)}` : ''}</div>
          </li>
        );
      })}
    </ol>
  );
}

const TONO_RELOJ = {
  rojo: { caja: 'border-red-200 bg-red-50', valor: 'text-red-700', barra: '#dc2626' },
  ambar: { caja: 'border-amber-200 bg-amber-50', valor: 'text-amber-800', barra: '#d97706' },
  azul: { caja: 'border-cyan-200 bg-cyan-50', valor: 'text-cyan-800', barra: '#0891b2' },
  verde: { caja: 'border-emerald-200 bg-emerald-50', valor: 'text-emerald-700', barra: '#059669' },
  neutro: { caja: 'border-slate-200 bg-white', valor: 'text-slate-800', barra: '#0891b2' },
} as const;
type TonoReloj = keyof typeof TONO_RELOJ;

/**
 * Los tres relojes del caso, cada uno con su nombre (antes había cuatro cifras de tiempo que se contradecían):
 * la próxima gestión (lo que controla la analista, resaltado), el ANS de 90 días de Bancolombia y el plazo de la
 * etapa según el Anexo Operativo. Los dos últimos van en blanco salvo que estén en riesgo o vencidos.
 */
function Relojes({ caso, d, dg, compacto }: { caso: Caso; d: Derivados; dg?: Diagnostico; compacto?: boolean }) {
  const { hoy: hoyIso, normasEtapa } = useDatos();
  const ans = caso.estado === 'DESISTIDO' ? null : d.ans.diasCalendario;
  const cerradoAns = !!caso.hitos.solicitudMutacion;
  const tonoAns: TonoReloj = ans == null || cerradoAns ? 'neutro' : ans > META_CONTRACTUAL ? 'rojo' : ans >= TIEMPOS.riesgoAns ? 'ambar' : 'neutro';
  const et = requiereSeguimiento(caso) && caso.actividadId !== 'mutacion-finalizada' ? estadoEtapa(caso, hoyIso, normasEtapa) : null;
  const etapa = et && !et.cerrada ? et : null;
  const tonoEt: TonoReloj = !etapa ? 'neutro' : etapa.nivel === 'ESTACIONADO' ? 'rojo' : etapa.nivel === 'EXCEDIDO' ? 'ambar' : 'neutro';
  const pr = d.pronostico;
  const conGestion = !!dg && dg.nivel !== 'sin-seguimiento';
  const tonoG: TonoReloj = !dg ? 'neutro' : dg.nivel === 'vencido' ? 'rojo' : dg.nivel === 'hoy' ? 'ambar' : dg.nivel === 'pronto' ? 'azul' : 'verde';
  const reloj = (tono: TonoReloj, etiqueta: string, valor: React.ReactNode, pie?: React.ReactNode, avance?: number, titulo?: string) => (
    <div className={cx('min-w-0 rounded-lg border px-3.5 py-2.5', TONO_RELOJ[tono].caja)} title={titulo}>
      <div className="text-[11px] font-semibold text-slate-500">{etiqueta}</div>
      <div className={cx('mt-0.5 text-sm font-bold tabular-nums', TONO_RELOJ[tono].valor)}>{valor}</div>
      {avance != null && <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200/70"><div className="h-full rounded-full" style={{ width: `${Math.min(100, avance * 100)}%`, background: TONO_RELOJ[tono].barra }} /></div>}
      {pie && <div className="mt-1 text-xs leading-snug text-slate-600">{pie}</div>}
    </div>
  );
  return (
    <div className={cx('grid gap-2.5', compacto ? '' : conGestion ? 'md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)]' : 'md:grid-cols-2')}>
      {conGestion && reloj(tonoG, 'Próxima gestión', dg!.titular, pasoSiguiente(caso, dg!))}
      {ans != null && reloj(tonoAns, `ANS Bancolombia · ${META_CONTRACTUAL} días`, cerradoAns ? `Cerró en el día ${ans}` : `Día ${ans} de ${META_CONTRACTUAL}`,
        cerradoAns ? `Radicó la mutación el ${fmt(caso.hitos.solicitudMutacion)}` : ans > META_CONTRACTUAL ? `${ans - META_CONTRACTUAL} días por encima` : `Quedan ${META_CONTRACTUAL - ans} días calendario`, cerradoAns ? undefined : ans / META_CONTRACTUAL)}
      {etapa && reloj(tonoEt, `Etapa de ${ETAPA_CORTA[etapa.etapa].toLowerCase()}`, `${etapa.lleva} de ${etapa.total} días hábiles`,
        etapa.quedan < 0 ? `Excedida ${-etapa.quedan} ${-etapa.quedan === 1 ? 'día' : 'días'}${pr?.radicacionProbable ? ` · radicaría hacia el ${fmt(pr.radicacionProbable)}` : ''}` : `Quedan ${etapa.quedan}${etapa.finProyectado ? ` · termina hacia el ${fmt(etapa.finProyectado)}` : ''}`,
        etapa.lleva / Math.max(1, etapa.total),
        `${etapa.pasos.map((x) => `${x.t} ${x.dias}`).join(' · ')}. Se estaciona después del día ${etapa.umbral}${etapa.media != null ? ` (media de ${etapa.n} casos: ${etapa.media})` : ''}.`)}
    </div>
  );
}

const HITOS: [Hito | 'asignacion', string][] = [
  ['asignacion', 'Asignación (Bizagi)'], ['notificacionInicial', 'Notificación inicial'], ['segundaNotificacion', 'Segunda notificación'], ['contactoEfectivo', 'Contacto efectivo'],
  ['notifBancoContactabilidad', 'Notificación al banco (contactabilidad)'], ['finEntregaDocs', 'Fin entrega documentos'], ['finValidacionDocs', 'Fin validación documentos'],
  ['notifBancoTransferencia', 'Solicitud listas de control'], ['entregaListas', 'Entrega listas de control'], ['finElaboracionMinuta', 'Fin elaboración minuta'], ['envioMinutaNotaria', 'Envío minuta a notaría'],
  ['finEntregaMinutaNotaria', 'Minuta devuelta por notaría'], ['finVoboMinuta', 'Visto bueno minuta'], ['finFirmaLocatario', 'Firma locatario'], ['finFirmaBanco', 'Firma banco'],
  ['finProtocolizacion', 'Protocolización'], ['ingresoRegistro', 'Ingreso a registro'], ['notifInadmision', 'Inadmisión de registro'], ['finSubsanacion', 'Subsanación'],
  ['finRegistro', 'Escritura registrada'], ['notifClienteRegistro', 'Notificación al cliente'], ['envioBuenRegistro', 'Buen registro'], ['solicitudMutacion', 'Radicación mutación (fin ANS banco)'], ['finMutacion', 'Mutación finalizada'],
];

/** Contactos del caso: locatario (todos sus contactos) y gerente comercial, con teléfono y correo copiables. */
export function TarjetaContactos({ caso, compacta = false }: { caso: Caso; compacta?: boolean }) {
  const ESTILO: Record<string, string> = { Locatario: 'bg-primario-suave text-primario', 'Contacto del locatario': 'bg-blue-50 text-blue-800', Adquiriente: 'bg-purple-50 text-purple-800', 'Comercial del banco': 'bg-amber-50 text-amber-800' };
  const persona = (k: string, nombre: string, rol: string, tel?: string, correo?: string) => (
    <div key={k} className="min-w-0 rounded-lg border border-borde-suave bg-fondo/60 px-3 py-2">
      <div className="flex items-center gap-1.5 text-xs font-medium"><span className="truncate">{nombre || '—'}</span><Copiar valor={nombre} /></div>
      <span className={cx('mt-0.5 inline-block rounded px-1.5 py-0.5 text-[10.5px] font-medium', ESTILO[rol])}>{rol}</span>
      <div className="mt-1 flex flex-col gap-0.5"><DatoContacto tipo="tel" valor={tel} /><DatoContacto tipo="correo" valor={correo} /></div>
    </div>
  );
  return (
    <div className={cx('grid gap-2', compacta ? 'sm:grid-cols-2 lg:grid-cols-3' : 'sm:grid-cols-2 lg:grid-cols-3')}>
      {caso.contactos.map((c, i) => persona('c' + i, c.nombre, c.rol === 'ADQUIRIENTE' ? 'Adquiriente' : c.nombre.trim().toUpperCase() === caso.locatario.trim().toUpperCase() ? 'Locatario' : 'Contacto del locatario', [c.telefono && `Cel. ${c.telefono}`, c.telefonoFijo && `Fijo ${c.telefonoFijo}`].filter(Boolean).join(' · '), c.correo))}
      {caso.adquiriente && !caso.contactos.some((c) => c.rol === 'ADQUIRIENTE') && persona('adq', caso.adquiriente, 'Adquiriente')}
      {caso.comerciales.map((id) => persona('g' + id, COM[id]?.nombre ?? id, 'Comercial del banco', undefined, COM[id]?.correo))}
    </div>
  );
}

/**
 * Recorrido del caso en vertical: solo las etapas por las que ya pasó (con sus fechas), dónde está hoy y el
 * siguiente paso explicado. El detalle de cada gestión está en Trazabilidad.
 */
function Recorrido({ caso, d }: { caso: Caso; d: Derivados }) {
  const { hoy: hoyIso } = useDatos();
  const etapas: { etapa: Etapa; desde: string; hasta?: string | null; acts: string[]; ids: string[] }[] = [];
  for (const t of caso.historial) {
    const e = ACT[t.actividadId].etapa;
    const ult = etapas[etapas.length - 1];
    if (ult && ult.etapa === e) { ult.hasta = t.salida; if (!ult.ids.includes(t.actividadId)) { ult.ids.push(t.actividadId); ult.acts.push(ACT[t.actividadId].nombre); } }
    else etapas.push({ etapa: e, desde: t.entrada, hasta: t.salida, acts: [ACT[t.actividadId].nombre], ids: [t.actividadId] });
  }
  // Tiempo que debería durar la etapa: suma de los ANS de las actividades por las que pasó (las de GPA tienen ANS;
  // las que dependen del cliente, la notaría o registro no suman).
  const fin = caso.actividadId === 'mutacion-finalizada' || caso.estado === 'DESISTIDO';
  const a = ACT[caso.actividadId];
  const sig = (SIGUIENTES[caso.actividadId] ?? []).map((id) => ACT[id].nombre);
  return (
    <div>
      <h4 className="mb-3 text-sm font-semibold text-slate-700">Recorrido del caso</h4>
      <ol className="relative ml-2 border-l-2 border-borde">
        {etapas.map((e, i) => {
          const actual = i === etapas.length - 1 && !fin;
          const dias = diasHabiles(e.desde, e.hasta ?? hoyIso);
          return (
            <li key={i} className="relative mb-4 ml-5">
              <span className={cx('absolute -left-[29px] top-0.5 grid h-4 w-4 place-items-center rounded-full text-[9px] font-bold text-white ring-4 ring-white', actual ? 'bg-primario' : 'bg-green-600')}>{actual ? '●' : '✓'}</span>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className={cx('text-xs', actual ? 'font-semibold text-primario' : 'font-medium')}>{ETAPA_CORTA[e.etapa] ?? e.etapa}</span>
                <span className="text-xs tabular-nums text-tinta-suave">{fmt(e.desde)}{actual ? ' → hoy' : e.hasta ? ` → ${fmt(e.hasta)}` : ''} · {dias} {dias === 1 ? 'día hábil' : 'días hábiles'}</span>
              </div>
              <div className="text-[11px] text-tinta-tenue">{e.acts.join(' → ')}</div>
              {!actual && (() => { const pl = planEtapa(caso, hoyIso, e.etapa); const dif = pl.lleva - pl.total; return <div className={cx('mt-1 inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium', dif > 0 ? 'bg-red-50 text-red-700' : actual && dif >= -1 ? 'bg-amber-50 text-amber-800' : 'bg-green-50 text-green-700')}>Plazo {pl.total} {pl.total === 1 ? 'día hábil' : 'días hábiles'} · {actual ? 'lleva' : 'duró'} {pl.lleva}{dif > 0 ? ` · excedido ${dif} ` + (dif === 1 ? 'día' : 'días') : actual ? ` · le quedan ${-dif}` : ' · a tiempo'}</div>; })()}
            </li>
          );
        })}
        <li className="relative ml-5">
          <span className={cx('absolute -left-[29px] top-0.5 grid h-4 w-4 place-items-center rounded-full ring-4 ring-white', fin ? 'bg-green-600 text-[9px] font-bold text-white' : 'border-2 border-dashed border-primario bg-white')}>{fin ? '✓' : ''}</span>
          {fin ? <div className="text-sm font-semibold text-green-800">{caso.estado === 'DESISTIDO' ? 'Caso desistido' : 'Trámite finalizado'}</div> : (
            <div className="rounded-lg border border-primario/30 bg-primario-suave/50 px-3 py-2">
              {sig.length > 0 && <div className="text-xs text-tinta-suave">Después pasa a: <b className="text-tinta">{sig.join(' o ')}</b>{d.proxima && <> · próxima gestión: <b className="text-tinta">{fmt(d.proxima)}</b></>}</div>}
            </div>
          )}
        </li>
      </ol>
    </div>
  );
}

function Resumen({ caso, d, editable }: { caso: Caso; d: Derivados; editable: boolean }) {
  const t = d.tiempos;
  const { hoy: hoyIso, usuario } = useDatos();
  // «Datos del caso» dejó de ser pestaña: se consultan aquí y se editan en un modal
  const [editar, setEditar] = useState(false);
  const susp = periodosSuspension(caso, hoyIso);
  const hitos = HITOS.map(([k, n]) => ({ n, f: k === 'asignacion' ? caso.fechaAsignacion : caso.hitos[k] })).filter((h) => h.f);
  const barra = (v: number, meta: number, unidad: string, titulo: string, sub: string) => {
    const ok = v <= meta;
    return (
      <div className="rounded-lg border border-borde p-3">
        <div className="flex items-baseline justify-between"><span className="text-xs font-medium text-tinta-suave">{titulo}</span><Pildora className={ok ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}>{ok ? (caso.hitos.solicitudMutacion ? 'Cumplió' : 'En tiempo') : 'Fuera de meta'}</Pildora></div>
        <div className="mt-1 text-2xl font-semibold tabular-nums">{v}<span className="ml-1 text-xs font-normal text-tinta-tenue">/ {meta} {unidad}</span></div>
        <div className="mt-2 h-1.5 rounded-full bg-fondo"><div className="h-full rounded-full" style={{ width: `${Math.min(100, (v / meta) * 100)}%`, background: ok ? '#0ca30c' : '#d03b3b' }} /></div>
        <div className="mt-1.5 text-[11px] text-tinta-tenue">{sub}</div>
      </div>
    );
  };
  const dato = (t: string, v: React.ReactNode) => (
    <div className="min-w-0"><dt className="text-xs text-tinta-tenue">{t}</dt><dd className="mt-0.5 truncate text-xs font-medium text-tinta">{v || '—'}</dd></div>
  );
  return (
    <div className="space-y-6">
      <section>
        <h4 className="mb-2 text-sm font-semibold text-slate-700">Contactos</h4>
        <TarjetaContactos caso={caso} compacta />
      </section>
      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-slate-700">Datos del caso</h4>
          <Boton v="secundario" icono={editable ? 'edit' : 'eye'} className="h-8 px-3" onClick={() => setEditar(true)}>{editable ? 'Editar datos' : 'Ver todos los datos'}</Boton>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-3">
          {dato('Matrícula', caso.matricula)}
          {dato('Inmueble', caso.tipoInmueble)}
          {dato('Ciudad', caso.municipio.split(',')[0])}
          {dato('Regional', caso.regional)}
          {dato('Opción de compra', pesos(caso.opcionCompra))}
          {dato('Tipo de contrato', caso.tipoContrato)}
          {dato('Flujo de asignación', flujoDe(caso))}
          {dato('Asignación Bizagi', fmt(caso.fechaAsignacion))}
          {dato('Próxima gestión', fmt(d.proxima))}
          {dato('Etapa Bizagi', etapaBizagi(caso.actividadId))}
          {caso.descripcionInmueble && dato('Descripción del inmueble', caso.descripcionInmueble)}
          {caso.prgs.length > 1 && dato('PRG anteriores', caso.prgs.slice(0, -1).map((p) => `${p.prg} (${fmt(p.fecha)})`).join(' · '))}
        </dl>
      </section>
      <Recorrido caso={caso} d={d} />
      <Modal abierto={editar} onCerrar={() => setEditar(false)} titulo={`Datos del caso · contrato ${caso.contratos[0] ?? caso.codigo}`} ancho="max-w-4xl">
        <Datos key={caso.gestiones.length} caso={caso} editable={editable} />
      </Modal>
      {caso.estado !== 'DESISTIDO' && usuario?.rol === 'COORDINADOR' && (
        <div className="grid gap-3 md:grid-cols-2">
          {barra(t.GPA, META_GPA, 'días hábiles', 'Desempeño operativo GPA', 'Solo el tiempo atribuible a GPA (excluye cliente, banco, notaría y registro). Visible para coordinación.')}
        </div>
      )}
      <SeguimientoMutacion caso={caso} />
      {susp.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
          <div className="font-medium">Tiempo en suspendido: {susp.reduce((s, p) => s + p.dias, 0)} días calendario</div>
          <ul className="mt-1 text-xs text-tinta-suave">{susp.map((p, i) => <li key={i}>Del {fmt(p.desde)} {p.hasta ? `al ${fmt(p.hasta)}` : 'a hoy (sigue suspendido)'} · {p.dias} días</li>)}</ul>
        </div>
      )}
      <details className="group rounded-lg border border-borde-suave px-3 py-2">
        <summary className="cursor-pointer text-sm font-semibold">Más detalle de tiempos <span className="font-normal text-tinta-tenue">· días por actor y fechas hito del informe ({hitos.length})</span></summary>
        <div className="mt-3 space-y-4">
          <div>
            <h4 className="mb-2 text-sm font-semibold">Días hábiles por actor <span className="font-normal text-tinta-tenue">· total {t.total}{t.CATASTRO ? ` + ${t.CATASTRO} de catastro` : ''}</span></h4>
            <Segmentos datos={(['LOCATARIO', 'BANCO', 'NOTARIA', 'REGISTRO', 'GPA', 'CATASTRO'] as const).map((k) => ({ nombre: RESPONSABLE_NOMBRE[k], valor: t[k], color: ACTOR_COLOR[k] }))} />
            {t.total > 0 && <p className="mt-2 text-xs text-tinta-suave">Mayor concentración: <b>{RESPONSABLE_NOMBRE[d.ans.concentracion.actor]}</b> con {d.ans.concentracion.dias} días hábiles.</p>}
          </div>
          <ol className="grid gap-x-6 sm:grid-cols-2">
            {hitos.map((h) => <li key={h.n} className="flex justify-between gap-3 border-b border-borde-suave py-1.5 text-xs"><span className="text-tinta-suave">{h.n}</span><span className="tabular-nums font-medium">{fmt(h.f)}</span></li>)}
          </ol>
        </div>
      </details>
    </div>
  );
}

/**
 * Mutación catastral: ANS de radicación (5 días hábiles desde el buen registro) y, ya radicada,
 * el conteo de los 90 días calendario hasta la mutación finalizada (desde 30 días cuenta lo que falta).
 */
function SeguimientoMutacion({ caso }: { caso: Caso }) {
  const { hoy: hoyIso } = useDatos();
  const enRadicacion = caso.actividadId === 'pendiente-radicacion';
  const radicado = caso.hitos.solicitudMutacion;
  if (!enRadicacion && !radicado) return null;
  if (enRadicacion) {
    const desde = caso.hitos.envioBuenRegistro ?? caso.historial[caso.historial.length - 1].entrada;
    const dias = diasHabiles(desde, hoyIso);
    const ok = dias <= TIEMPOS.ansRadicacion;
    return (
      <div className={cx('rounded-lg border p-3', ok ? 'border-borde' : 'border-red-200 bg-red-50')}>
        <div className="flex items-baseline justify-between"><span className="text-xs font-medium text-tinta-suave">Radicación de la mutación · ANS</span><Pildora className={ok ? 'bg-green-50 text-green-700' : 'bg-red-100 text-red-700'}>{ok ? 'En tiempo' : 'Vencida'}</Pildora></div>
        <div className="mt-1 text-2xl font-semibold tabular-nums">{dias}<span className="ml-1 text-xs font-normal text-tinta-tenue">/ {TIEMPOS.ansRadicacion} días hábiles desde el buen registro ({fmt(desde)})</span></div>
      </div>
    );
  }
  const fin = caso.hitos.finMutacion;
  const dias = diasMutacion(radicado!, fin ?? hoyIso);
  const faltan = TIEMPOS.mutacion - dias;
  const tono = fin ? (dias <= TIEMPOS.mutacion ? 'verde' : 'rojo') : faltan < 0 ? 'rojo' : faltan <= TIEMPOS.porVencerMutacion ? 'ambar' : 'neutro';
  return (
    <div className={cx('rounded-lg border p-3', tono === 'rojo' ? 'border-red-200 bg-red-50' : tono === 'ambar' ? 'border-amber-200 bg-amber-50' : 'border-borde')}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-tinta-suave">Mutación catastral · radicado {caso.escritura.numeroRadicadoMutacion ?? 's/n'} del {fmt(radicado)}</span>
        <Pildora className={tono === 'rojo' ? 'bg-red-100 text-red-700' : tono === 'verde' ? 'bg-green-50 text-green-700' : tono === 'ambar' ? 'bg-amber-100 text-amber-800' : 'bg-blue-50 text-blue-700'}>{fin ? (dias <= TIEMPOS.mutacion ? 'Finalizada a tiempo' : 'Finalizada fuera de plazo') : faltan < 0 ? 'Seguimiento urgente' : dias >= TIEMPOS.avisoMutacion ? `Faltan ${faltan} días` : 'En plazo'}</Pildora>
      </div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{dias}<span className="ml-1 text-xs font-normal text-tinta-tenue">/ {TIEMPOS.mutacion} días {TIEMPOS.unidadMutacion} con catastro {fin ? `(finalizada el ${fmt(fin)})` : 'a hoy'}</span></div>
      <div className="mt-2 h-1.5 rounded-full bg-white"><div className="h-full rounded-full" style={{ width: `${Math.min(100, (dias / TIEMPOS.mutacion) * 100)}%`, background: tono === 'rojo' ? '#d03b3b' : tono === 'ambar' ? '#eda100' : '#0ca30c' }} /></div>
    </div>
  );
}


/** «Mensaje automático · Plantilla N · nombre · fecha», con el correo completo desplegable. */
function EtiquetaMensaje({ g }: { g: Caso['gestiones'][number] }) {
  const [ver, setVer] = useState(false);
  const n = g.notificacion!;
  const p = PLANTILLAS[n.plantilla as IdPlantilla];
  const destinatarios = n.plantilla === 'PM' ? 'Marbel y Michael · Bancolombia' : A_NOTARIA.includes(n.plantilla as never) ? 'Notaría' : ['P1', 'P2', 'P4'].includes(n.plantilla) ? 'Locatario y gerente comercial' : 'Locatario';
  return (
    <div className="mt-1">
      <button onClick={() => setVer(!ver)} className="inline-flex flex-wrap items-center gap-1 rounded bg-primario-suave px-1.5 py-0.5 text-left text-[11px] text-primario hover:underline">
        <Icon n="mail" className="h-3 w-3" /><b>{n.automatica ? 'Correo automático' : 'Correo enviado'}</b> · {p ? p.nombre : `Plantilla ${n.plantilla}`} · {destinatarios} · {fmt(g.fecha.slice(0, 10))}{n.adjuntos.length > 0 && ` · ${n.adjuntos.length} adj.`} · {ver ? 'ocultar' : 'ver'}
      </button>
      {ver && (
        <div className="mt-1 rounded-lg border border-borde bg-white p-3 text-xs">
          <div><b>Para:</b> {n.para.join(', ') || '—'}</div>
          {n.cc?.length ? <div><b>CC:</b> {n.cc.join(', ')}</div> : null}
          <div><b>Asunto:</b> {n.asunto}</div>
          {n.cuerpo || n.valores ? <div className="-mx-3 mt-2"><MarcoCorreo plantilla={n.plantilla} valores={n.valores} texto={n.cuerpo} alto={460} /></div> : <div className="mt-2 text-tinta-tenue">El texto no quedó guardado en este registro.</div>}
          {n.adjuntos.length > 0 && <div className="mt-2 text-tinta-suave"><b>Adjuntos:</b> {n.adjuntos.join(' · ')}</div>}
        </div>
      )}
    </div>
  );
}

/** Vista del correo a Bancolombia por un dato de contacto faltante o errado. */
function AvisoBanco({ g }: { g: Caso['gestiones'][number] }) {
  const [ver, setVer] = useState(false);
  const n = g.avisoBanco!;
  return <div className="mt-1 rounded-md border border-amber-200 bg-amber-50/70 p-2 text-xs text-amber-950">
    <button type="button" onClick={() => setVer(!ver)} className="font-semibold hover:underline">Aviso automático · Bancolombia · <span className="inline-block max-w-[420px] truncate align-bottom">{n.detalle ?? (n.tipo === 'ACTUALIZACION_CONTACTO' ? 'actualizar datos de contacto' : 'solicitud al banco')}</span> · {fmt(g.fecha.slice(0, 10))} · {ver ? 'ocultar' : 'ver'}</button>
    {ver && <div className="mt-2 space-y-1 border-t border-amber-200 pt-2"><div><b>Para:</b> {n.para.join(', ')}</div><div><b>Asunto:</b> {n.asunto}</div><div className="whitespace-pre-wrap">{n.cuerpo}</div><div className="font-medium">Vista de versión de pruebas: queda registrada, no se transmite desde esta versión.</div></div>}
  </div>;
}

type Gest = Caso['gestiones'][number];
type TipoEvento = 'llamada' | 'correo' | 'cambio' | 'estado' | 'portal' | 'base' | 'seguimiento';
const tipoEvento = (g: Gest): TipoEvento =>
  g.notificacion || g.avisoBanco ? 'correo' : g.actividadNueva ? 'cambio' : g.estadoNuevo ? 'estado' : g.contacto ? 'llamada'
    : g.origen === 'PORTAL' ? 'portal' : g.origen === 'MIGRACION' ? 'base' : 'seguimiento';
const EVENTO: Record<TipoEvento, { icono: string; c: string }> = {
  llamada: { icono: 'phone', c: 'bg-cyan-50 text-cyan-700' },
  correo: { icono: 'mail', c: 'bg-sky-50 text-sky-700' },
  cambio: { icono: 'arrow', c: 'bg-emerald-50 text-emerald-700' },
  estado: { icono: 'flag', c: 'bg-amber-50 text-amber-700' },
  portal: { icono: 'upload', c: 'bg-violet-50 text-violet-700' },
  base: { icono: 'inbox', c: 'bg-slate-100 text-slate-500' },
  seguimiento: { icono: 'edit', c: 'bg-slate-100 text-slate-600' },
};
const FILTROS: { id: 'todo' | 'llamada' | 'correo' | 'cambio' | 'portal'; t: string }[] = [
  { id: 'todo', t: 'Todo' }, { id: 'llamada', t: 'Llamadas' }, { id: 'correo', t: 'Correos' }, { id: 'cambio', t: 'Cambios' }, { id: 'portal', t: 'Portal' },
];
const MES_LARGO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** Estado real de cada correo (cola de envío y rebotes de SendGrid). */
type EnvioCorreo = { id: number; gestionClave: string | null; plantilla: string | null; para: string[]; estado: string; error: string | null; enviadoEn: string | null };
const ESTADO_ENVIO: Record<string, { t: string; c: string }> = {
  EN_COLA: { t: 'En cola', c: 'bg-slate-100 text-slate-600' },
  ENVIADO: { t: 'Enviado', c: 'bg-emerald-50 text-emerald-700' },
  REBOTADO: { t: 'Rebotó', c: 'bg-red-50 text-red-700' },
  ERROR: { t: 'No salió', c: 'bg-red-50 text-red-700' },
  NO_ENVIADO_ENSAYO: { t: 'Ensayo: no enviado', c: 'bg-amber-50 text-amber-800' },
};

/**
 * Historial del caso (rediseño del 2026-11-17, decisión del usuario): une la trazabilidad y las notificaciones.
 * Agrupado por día, con un ícono por tipo y, en cada correo, su estado de entrega. Lo que vino en la base del
 * cargue inicial queda plegado.
 */
function Historial({ caso, modo, soloCorreos }: { caso: Caso; modo: Modo; soloCorreos?: boolean }) {
  const { hoy } = useDatos();
  const [f, setF] = useState<(typeof FILTROS)[number]['id']>(soloCorreos ? 'correo' : 'todo');
  const [verBase, setVerBase] = useState(false);
  const [envios, setEnvios] = useState<EnvioCorreo[]>([]);
  useEffect(() => {
    if (modo !== 'gpa') return;
    let vivo = true;
    void api<EnvioCorreo[]>(`/casos/${encodeURIComponent(caso.codigo)}/notificaciones`).then((r) => { if (vivo) setEnvios(r); }).catch(() => undefined);
    return () => { vivo = false; };
  }, [caso.codigo, caso.gestiones.length, modo]);
  const todas = [...caso.gestiones].sort((a, b) => b.fecha.localeCompare(a.fecha)).filter((g) => modo === 'gpa' || !g.interno);
  const pasa = (g: Gest) => { const t = tipoEvento(g); return f === 'todo' || t === f || (f === 'cambio' && t === 'estado'); };
  const filtradas = todas.filter(pasa);
  // Lo de la base se pliega, salvo el registro más reciente (para no dejar el historial vacío en casos sin gestión)
  const base = filtradas.filter((g) => tipoEvento(g) === 'base');
  const ocultas = !verBase && f === 'todo' && base.length > 1 ? new Set(base.slice(1).map((g) => g.id)) : new Set<string>();
  const lista = filtradas.filter((g) => !ocultas.has(g.id));
  const dia = (g: Gest) => g.fecha.slice(0, 10);
  const ayer = deDia(aDia(hoy) - 1);
  const nombreDia = (iso: string) => (iso === hoy ? 'Hoy' : iso === ayer ? 'Ayer' : `${Number(iso.slice(8))} de ${MES_LARGO[Number(iso.slice(5, 7)) - 1]}${iso.slice(0, 4) !== hoy.slice(0, 4) ? ` de ${iso.slice(0, 4)}` : ''}`);
  const quien = (g: Gest) => (g.origen === 'SISTEMA' || g.usuarioId === 'sistema' ? 'Plataforma' : g.origen === 'MIGRACION' ? 'Base del cargue' : g.origen === 'PORTAL' ? 'Locatario (portal)' : nombreUsuario(g.usuarioId));
  const titulo = (g: Gest, t: TipoEvento) => {
    if (t === 'llamada') return `Llamada · ${etiquetaResultadoContacto(g.contacto!.resultado)}`;
    if (t === 'correo') return g.avisoBanco ? 'Aviso a Bancolombia' : `Correo · ${PLANTILLAS[g.notificacion!.plantilla as IdPlantilla]?.nombre ?? `Plantilla ${g.notificacion!.plantilla}`}`;
    if (t === 'cambio') return `Pasó a ${actividadNombre(g.actividadNueva!)}`;
    if (t === 'estado') return `Estado: ${g.estadoNuevo}`;
    if (t === 'portal') return 'Desde el portal del locatario';
    if (t === 'base') return 'Registro de la base';
    return 'Seguimiento';
  };
  let diaAnterior = '';
  return (
    <div>
      {soloCorreos ? null : <div className="mb-4 flex flex-wrap gap-1.5">
        {FILTROS.map((x) => {
          const n = x.id === 'todo' ? todas.length : todas.filter((g) => { const t = tipoEvento(g); return t === x.id || (x.id === 'cambio' && t === 'estado'); }).length;
          return <button key={x.id} type="button" onClick={() => setF(x.id)} className={cx('rounded-full px-3 py-1 text-xs font-semibold transition', f === x.id ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-500 hover:text-slate-700')}>{x.t}{n > 0 && <span className={cx('ml-1.5 tabular-nums', f === x.id ? 'text-white/70' : 'text-slate-400')}>{n}</span>}</button>;
        })}
      </div>}
      {!lista.length && <Vacio titulo={soloCorreos ? 'Aún no se han enviado notificaciones' : 'Sin registros con este filtro'} icono={soloCorreos ? 'mail' : 'clock'} />}
      <ol>
        {lista.map((g, k) => {
          const t = tipoEvento(g);
          const nuevoDia = dia(g) !== diaAnterior;
          diaAnterior = dia(g);
          const ultimoDelDia = k === lista.length - 1 || dia(lista[k + 1]) !== dia(g);
          const susEnvios = envios.filter((e) => e.gestionClave === g.id);
          const sinTexto = g.origen === 'SISTEMA' && (g.notificacion || g.avisoBanco);
          return (
            <React.Fragment key={g.id}>
              {nuevoDia && <li className={cx('mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-400', k > 0 && 'mt-2')}>{nombreDia(dia(g))}</li>}
              <li className="relative grid grid-cols-[32px_minmax(0,1fr)] gap-3 pb-4">
                {!ultimoDelDia && <span className="absolute bottom-0 left-[15px] top-9 w-0.5 bg-slate-100" aria-hidden />}
                <span className={cx('grid h-8 w-8 place-items-center rounded-full', EVENTO[t].c)}><Icon n={EVENTO[t].icono} className="h-4 w-4" /></span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-xs font-semibold text-slate-800">{titulo(g, t)}</span>
                    <span className="text-[11px] text-slate-400">{fmtHora(g.fecha).slice(11)} · {quien(g)}{g.contacto ? ` · intento ${g.contacto.intento}` : ''}</span>
                    {susEnvios.map((e) => <Pildora key={e.id} className={ESTADO_ENVIO[e.estado]?.c ?? 'bg-slate-100 text-slate-600'}>{ESTADO_ENVIO[e.estado]?.t ?? e.estado}</Pildora>)}
                    {g.lote && <Pildora className="bg-violet-50 text-violet-700">Gestión masiva</Pildora>}
                    {g.clasificadaSola && <Pildora className="bg-sky-50 text-sky-800">Clasificación automática</Pildora>}
                    {g.interno && <Pildora className="bg-slate-100 text-slate-600">Interno</Pildora>}
                    {g.creacion && <Pildora className="bg-slate-100 text-slate-600">{g.creacion === 'MASIVO' ? 'Cargue masivo' : 'Creación individual'}</Pildora>}
                  </div>
                  {t === 'cambio' && g.actividadAnterior && <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]"><span className="text-slate-400 line-through decoration-slate-300">{actividadNombre(g.actividadAnterior)}</span><Icon n="arrow" className="h-3 w-3 text-slate-300" /><b className="text-cyan-700">{actividadNombre(g.actividadNueva!)}</b></div>}
                  {g.contacto?.fechaCompromiso && <div className="mt-0.5 text-[11px] text-slate-500">Fecha acordada: {fmt(g.contacto.fechaCompromiso)}{g.contacto.franja ? ` · ${g.contacto.franja}` : ''}</div>}
                  {susEnvios.filter((e) => e.error).map((e) => <div key={e.id} className="mt-0.5 text-[11px] text-red-700">{e.error}</div>)}
                  {!sinTexto && g.comentario && <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-700">{g.comentario}</p>}
                  {g.notificacion && <EtiquetaMensaje g={g} />}
                  {g.avisoBanco && <AvisoBanco g={g} />}
                  {(g.proximaGestion || g.fechaBizagi) && <p className="mt-0.5 text-[11px] text-slate-400">{[g.fechaBizagi && `Bizagi: ${fmt(g.fechaBizagi)}`, g.proximaGestion && `Próxima: ${fmt(g.proximaGestion)}`].filter(Boolean).join(' · ')}</p>}
                </div>
              </li>
            </React.Fragment>
          );
        })}
      </ol>
      {ocultas.size > 0 && <button type="button" onClick={() => setVerBase(true)} className="ml-11 rounded-lg border border-dashed border-slate-200 px-3 py-2 text-xs font-semibold text-cyan-700 hover:bg-cyan-50">Ver {ocultas.size} {ocultas.size === 1 ? 'registro anterior' : 'registros anteriores'} de la base</button>}
    </div>
  );
}

/**
 * Gestión rápida desde la cola de Mi día (decisión del usuario, 2026-11-17): el panel lateral trae lo esencial
 * del caso (teléfonos, relojes y las últimas gestiones) y el mismo formulario de la ficha. Al guardar pasa al
 * siguiente contrato de la cola; la ficha completa queda a un clic.
 */
export function GestionRapida({ codigo, siguiente, onCambiar, onCerrar }: { codigo: string | null; siguiente?: string | null; onCambiar: (codigo: string) => void; onCerrar: () => void }) {
  const { porCodigo, derivados, diag } = useDatos();
  const caso = codigo ? porCodigo.get(codigo) : undefined;
  const [preset, setPreset] = useState<{ act: string; n: number }>({ act: '', n: 0 });
  // Cada caso abre con la llamada marcada si es de contacto (como el botón principal de la ficha)
  // El siguiente se fija al abrir el caso: al guardar, el caso puede salir de la cola y ya no tener «siguiente»
  const sig = useRef(siguiente);
  useEffect(() => {
    sig.current = siguiente;
    if (caso) setPreset({ act: ACT[caso.actividadId].grupo === 'CONTACTO' ? LLAMAR : '', n: 1 });
  }, [codigo]);
  const alGuardar = () => {
    if (sig.current && sig.current !== codigo) { onCambiar(sig.current); return; }
    onCerrar();
    avisar('Terminaste los contratos de esta lista.', 'ok');
  };
  const ultimas = caso ? [...caso.gestiones].filter((g) => g.origen !== 'MIGRACION').sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 3) : [];
  return (
    <ModalTrabajo abierto={!!caso} onCerrar={onCerrar} ancho="sm:max-w-[600px]"
      titulo={caso ? <>Contrato {caso.contratos[0] ?? caso.codigo}</> : ''}
      sub={caso ? <>{caso.locatario} · {prgActual(caso)} · {ACT[caso.actividadId].nombre}</> : undefined}>
      {caso && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {caso.contactos.slice(0, 2).map((c, i) => <span key={i} className="flex items-center gap-2 text-xs"><b className="font-semibold text-slate-700">{c.nombre}</b><DatoContacto tipo="tel" valor={c.telefono} /></span>)}
            <Link href={`/inmuebles/caso?id=${caso.codigo}&cola=1`} className="ml-auto text-xs font-semibold text-cyan-700 hover:underline">Abrir la ficha completa →</Link>
          </div>
          <Relojes caso={caso} d={derivados.get(caso.codigo)!} dg={diag.get(caso.codigo)} compacto />
          {ultimas.length > 0 && (
            <div>
              <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">Últimas gestiones</div>
              <ul className="space-y-1.5">{ultimas.map((g) => <li key={g.id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs"><span className="text-[11px] text-slate-400">{fmtHora(g.fecha)} · {g.origen === 'SISTEMA' || g.usuarioId === 'sistema' ? 'Plataforma' : nombreUsuario(g.usuarioId)}</span><p className="mt-0.5 line-clamp-2 text-slate-700">{g.comentario}</p></li>)}</ul>
            </div>
          )}
          <div className="border-t border-slate-100 pt-4">
            <PanelGestion caso={caso} key={`${caso.codigo}|${caso.actividadId}|${caso.gestiones.filter((g) => !g.automatica).length}`} preset={preset} onGuardado={alGuardar} />
          </div>
        </div>
      )}
    </ModalTrabajo>
  );
}

/* ------------------------------ Panel de gestión ------------------------------ */
function PanelGestion({ caso, preset, onGuardado }: { caso: Caso; preset: { act: string; n: number }; onGuardado: () => void }) {
  const { gestionar, usuario, usuarios, casos, hoy, asignaciones, acceso } = useDatos();
  const [comentario, setComentario] = useState('');
  // Alcance de la gestión: todos los PRG del contrato, salvo los que la persona desmarque.
  const [desmarcados, setDesmarcados] = useState<string[]>([]);
  // null = lo que sugiere la plataforma; se reemplaza cuando la persona lo cambia.
  const [docsSel, setDocsSel] = useState<string[] | null>(null);
  const [escSel, setEscSel] = useState<Escalamiento | null>(null);
  const [ilocSel, setIlocSel] = useState<ResultadoContacto | '' | null>(null);
  const [masOpc, setMasOpc] = useState(false);
  // Lo que marca la persona. Si no marca nada, la plataforma clasifica según lo registrado.
  const [actSel, setAct] = useState('');
  const [manual, setManual] = useState(false);
  // La fecha de la gestión no se digita: es la del día en que se guarda (decisión 28-oct).
  const fechaReal = hoy;
  const [fechaBizagi, setFechaBizagi] = useState<string | null>(null);
  const [radicado, setRadicado] = useState('');
  const [verCorreo, setVerCorreo] = useState(false);
  const [notificarManual, setNotificarManual] = useState<boolean | null>(null);
  const [soporte, setSoporte] = useState<File | null>(null);
  const { subirDocumento } = useDatos();
  const [interno, setInterno] = useState(false);
  const [estado, setEstado] = useState<Estado | ''>('');
  const [motivo, setMotivo] = useState('');
  const [todas, setTodas] = useState(false);
  // Agendar llamada: el locatario pide que lo llamen en una fecha (en la llamada, por correo o por el portal).
  const [agendar, setAgendar] = useState(false);
  const [fechaAg, setFechaAg] = useState('');
  const [franjaAg, setFranjaAg] = useState('Mañana (7:30 a. m. a 12:00 m.)');
  const [cancelarAg, setCancelarAg] = useState(false);
  // «Realicé la llamada»: la llamada agendada solo queda cumplida si la persona lo marca.
  const [llamadaOk, setLlamadaOk] = useState(false);
  const [registrarLlamada, setRegistrarLlamada] = useState(false);
  const [resultadoLlamada, setResultadoLlamada] = useState<ResultadoContacto | ''>('');
  const [fechaCompromiso, setFechaCompromiso] = useState('');
  const [escalado, setEscalado] = useState(false);
  const [proxBizagi, setProxBizagi] = useState('');
  const minBizagi = ultimaFechaBizagi(caso);
  const refComentario = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!preset.n) return;
    if (preset.act === LLAMADA) { setLlamadaOk(true); setAct(''); refComentario.current?.focus(); refComentario.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    if (preset.act === LLAMAR) { setRegistrarLlamada(true); setAct(''); return; }
    if (preset.act === AGENDAR) { setAgendar(true); setMasOpc(true); setAct(''); refComentario.current?.focus(); refComentario.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    setAct(preset.act);
    if (preset.act) setManual(true);
    refComentario.current?.focus();
    refComentario.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [preset.n]);
  const cerrado = caso.estado === 'DESISTIDO' || caso.actividadId === 'mutacion-finalizada';
  const esCoord = usuario?.rol === 'COORDINADOR';
  const perm = actividadesPermitidas(caso.actividadId);
  const manuales = opcionesManuales(caso);
  const otras = ACTIVIDADES.filter((a) => a.id !== caso.actividadId && !perm.etapa.includes(a.id) && !perm.siguienteEtapa.includes(a.id));
  const esContacto = ACT[caso.actividadId].grupo === 'CONTACTO';
  const registraLlamada = esContacto && !actSel && (llamadaOk || registrarLlamada);
  const clasifDe = (c: Caso) => (registraLlamada && resultadoLlamada ? clasificarLlamada(c, resultadoLlamada, fechaCompromiso || undefined, hoy) : null);
  const clasif = clasifDe(caso);
  const act = actSel || clasif?.actividad || '';
  const carga = useMemo(() => cargaPorUsuario(casos), [casos]);
  const actFinal = act || caso.actividadId;
  const seg = ACT[actFinal].seguimiento;
  const proxima = seg != null && !cerrado ? sumarHabiles(fechaReal, seg) : null;
  const efecto = act ? { a: ACT[act], an: analistaPara({ ...caso, estado: estado || caso.estado }, act, usuarios, carga, asignaciones, casos) } : null;
  const faltanDocs = act ? faltanParaPasar(caso, act) : [];
  const hermanos = useMemo(() => (caso.contratos[0] ? casos.filter((c) => c.codigo !== caso.codigo && c.contratos[0] === caso.contratos[0] && requiereSeguimiento(c) && acceso(c) === 'gestion') : []), [casos, caso, acceso]);
  const porContrato = act !== 'mutacion-radicada';
  const aceptaAct = (c: Caso) => { const p = actividadesPermitidas(c.actividadId); return p.etapa.includes(actSel) || p.siguienteEtapa.includes(actSel); };
  // Si la clasifica la plataforma, cada PRG del contrato se clasifica según su propia actividad e intento.
  const objetivos = [caso, ...(porContrato ? hermanos.filter((c) => !desmarcados.includes(c.codigo) && (!actSel || aceptaAct(c))) : [])];
  const excluidos = porContrato && actSel ? hermanos.filter((c) => !desmarcados.includes(c.codigo) && !aceptaAct(c)) : [];
  const pideDocs = act === 'docs-incompletos';
  const docsFinal = docsSel ?? faltantesDeVarios(objetivos);
  const pideEscalamiento = esEscalado(act) || escalado;
  const pideIlocalizado = act === 'ilocalizado';
  const ilocFinal = ilocSel ?? ilocalizadoSugerido(caso);
  const escSugerido: Escalamiento | null = clasif?.escalamiento ?? (resultadoLlamada === 'SOLICITA_PLAZO_MAYOR_5' ? { motivo: 'AMPLIAR_PLAZO', fechaPlazo: fechaCompromiso || undefined } : escalamientoSugerido(caso));
  const escFinal = escSel ?? escSugerido;
  // La fecha de Bizagi solo se registra cuando la persona marca el movimiento: la plataforma no sabe si ya se hizo allá.
  const fBizagi = actSel ? fechaBizagi ?? fechaReal : null;
  // Notificación automática al locatario: al entrar a la actividad (por defecto sí) o recordatorio en un seguimiento (por defecto no).
  const enRegistroLargo = caso.actividadId === 'registro-ep' && diasHabiles(caso.historial[caso.historial.length - 1].entrada, hoy) >= 20;
  const plantilla: IdPlantilla | null = act ? PLANTILLA_AL_ENTRAR[act] ?? null : PLANTILLA_RECORDATORIO[caso.actividadId] && (caso.actividadId !== 'registro-ep' || enRegistroLargo) ? PLANTILLA_RECORDATORIO[caso.actividadId] : null;
  // En contacto se reitera cada 5 días hábiles: llamada y recordatorio de entrega de documentos.
  const ultimoRecordatorio = [...caso.gestiones].reverse().find((g) => g.notificacion)?.fecha.slice(0, 10) ?? caso.historial[caso.historial.length - 1].entrada;
  const tocaRecordatorio = !act && ACT[caso.actividadId].etapa === ETAPA_CONTACTO && !!plantilla && diasHabiles(ultimoRecordatorio, hoy) >= 5;
  const notificar = plantilla ? notificarManual ?? (!!act || enRegistroLargo || tocaRecordatorio) : false;
  const correo = plantilla ? correoDe(plantilla, pideDocs ? { ...caso, docsIncompletos: docsFinal } : caso) : null;
  const guiada = !cerrado && ACTIVIDADES_GUIADAS.includes(caso.actividadId);
  const faltaRadicado = act === 'mutacion-radicada' && (!radicado.trim() || (!soporte && !caso.escritura.soporteMutacion));
  const numeroIntento = intentosSinContactoEfectivo(caso) + 1;
  const requiereFechaCompromiso = resultadoLlamada === 'PIDE_RELLAMADA' || resultadoLlamada === 'COMPROMISO_DOCUMENTOS' || resultadoLlamada === 'SOLICITA_PLAZO_MAYOR_5';
  const puedeEscalar = !cerrado && !esEscalado(act) && ((!caso.hitos.contactoEfectivo && !caso.hitos.notifBancoContactabilidad) || resultadoLlamada === 'SOLICITA_PLAZO_MAYOR_5');
  const llamadaDe = (c: Caso) => (registraLlamada && resultadoLlamada ? { resultado: resultadoLlamada as ResultadoContacto, intento: intentosSinContactoEfectivo(c) + 1, fechaCompromiso: fechaCompromiso || undefined } : null);
  const actDe = (c: Caso) => actSel || clasifDe(c)?.actividad || '';
  // Fecha en que queda el siguiente seguimiento, según lo que resultó de la gestión.
  const seguimientoDe = (c: Caso) => {
    const au = clasifDe(c); const n = ACT[actDe(c) || c.actividadId].seguimiento;
    return au?.proxima ?? (n != null ? sumarHabiles(fechaReal, n) : null);
  };
  const observacionDe = (c: Caso | null, adicional: string) => observacionAutomatica({
    actividad: (c ? actDe(c) : act) || null,
    docsFaltantes: pideDocs ? docsFinal : undefined,
    escalamiento: (c ? esEscalado(actDe(c)) || escalado : pideEscalamiento) ? escFinal : null,
    ilocalizado: pideIlocalizado ? ilocFinal : null,
    llamada: llamadaDe(c ?? caso),
    llamadaRealizada: llamadaOk && !!caso.llamadaAgendada,
    agenda: agendar && !actSel && fechaAg ? { fecha: fechaAg, franja: franjaAg } : registraLlamada && resultadoLlamada ? agendaDeLlamada(c ?? caso, resultadoLlamada, fechaCompromiso || undefined, hoy) : null,
    cancelarAgenda: cancelarAg,
    estado: estado || null, motivo,
    plantilla: notificar && correo?.para.length ? `Plantilla ${plantilla}` : null,
    seguimiento: !cerrado && (registraLlamada || !!escalado || !!act) ? seguimientoDe(c ?? caso) : null,
    radicado: act === 'mutacion-radicada' ? radicado.trim() : undefined,
    proximaBizagi: proxBizagi || undefined,
    adicional,
  });
  const autoTexto = observacionDe(null, '');
  const pendiente = pideDocs && !docsFinal.length ? 'Selecciona cuál documento hace falta.'
    : pideEscalamiento && errorEscalamiento(escFinal, hoy) ? errorEscalamiento(escFinal, hoy)
    : pideIlocalizado && !ilocFinal ? 'Selecciona por qué queda ilocalizado.'
    : registraLlamada && !resultadoLlamada ? 'Selecciona el resultado de la llamada.'
    : registraLlamada && requiereFechaCompromiso && !fechaCompromiso ? 'Registra la fecha acordada con el locatario.'
    : agendar && !actSel && !fechaAg ? 'Elige el día de la llamada.'
    : (estado === 'SUSPENDIDO' || estado === 'DESISTIDO') && !motivo.trim() ? 'Escribe el motivo del cambio de estado.'
    : act === 'mutacion-radicada' && !radicado.trim() ? 'Falta el número del radicado.'
    : faltaRadicado ? 'Falta el soporte del radicado.'
    : !autoTexto && !comentario.trim() ? 'Elige una acción o escribe un comentario.' : null;
  const guardar = async () => {
    if (pendiente) return avisar(pendiente, 'error');
    if (soporte && soporte.size > 10 * 1024 * 1024) return avisar('El soporte supera 10 MB.', 'error');
    const r = await gestionar(objetivos.map((c) => c.codigo), (c) => {
      const intento = intentosSinContactoEfectivo(c) + 1;
      const auto = clasifDe(c);
      return {
        comentario: observacionDe(c, comentario), nuevaActividadId: actDe(c) || null,
        clasificacionAuto: !actSel && !!auto?.actividad,
        fechaBizagi: fBizagi, interno, nuevoEstado: estado || null, motivo,
        docsFaltantes: pideDocs ? docsFinal : undefined,
        escalamiento: esEscalado(actDe(c)) || escalado ? escFinal : undefined,
        tipificacionIlocalizado: pideIlocalizado ? ilocFinal : undefined,
        datos: {
          ...(act === 'mutacion-radicada' ? { numeroRadicadoMutacion: radicado.trim(), soporteMutacion: !!soporte || caso.escritura.soporteMutacion } : {}),
        },
        proximaGestion: auto?.proxima,
        contacto: registraLlamada ? { resultado: resultadoLlamada as ResultadoContacto, intento, franja: c.llamadaAgendada?.franja ?? (intento % 2 ? 'Mañana' : 'Tarde'), fechaCompromiso: fechaCompromiso || undefined } : undefined,
        // Un solo correo por contrato: queda registrado en cada PRG.
        notificacion: notificar && correo && correo.para.length ? { plantilla: correo.plantilla, asunto: correo.asunto, para: correo.para, cc: correo.cc, adjuntos: correo.adjuntos, cuerpo: correo.cuerpo, valores: correo.valores, automatica: !!act } : undefined,
        agendarLlamada: agendar && !actSel ? { fecha: fechaAg, franja: franjaAg.split(' (')[0], tipo: 'CLIENTE_SOLICITO' } : registraLlamada && resultadoLlamada && esSinContacto(resultadoLlamada) && intento < 3 ? { fecha: sumarHabiles(hoy, intento === 1 ? 1 : 2), franja: intento === 1 ? 'Tarde' : 'Mañana', nota: `Reintento ${intento + 1} · alternar horario de llamada`, tipo: 'REINTENTO' } : resultadoLlamada === 'PIDE_RELLAMADA' && fechaCompromiso ? { fecha: fechaCompromiso, franja: franjaAg.split(' (')[0], nota: comentario, tipo: 'CLIENTE_SOLICITO' } : null,
        cancelarLlamada: cancelarAg, llamadaRealizada: llamadaOk && !!c.llamadaAgendada,
        escaladoBanco: escalado || undefined,
        proximaBizagi: proxBizagi || null,
      };
    });
    if (!r.ok.length) return avisar(r.errores[0]?.error ?? 'No se pudo registrar la gestión.', 'error');
    if (act === 'mutacion-radicada' && soporte) {
      void subirDocumento(caso.codigo, 'soporte-mutacion', soporte);
    }
    const quien = r.ok.length > 1 ? `${r.ok.length} PRG del contrato ${caso.contratos[0]}` : `El contrato ${caso.contratos[0] ?? caso.codigo} (${prgActual(caso)})`;
    avisar(act ? `Gestión registrada. ${quien} ${r.ok.length > 1 ? 'pasan' : 'pasa'} a ${ACT[act].nombre}.` : agendar ? `Llamada agendada para el ${fmt(fechaAg)} (${franjaAg.split(' (')[0].toLowerCase()}).` : r.ok.length > 1 ? `Seguimiento registrado en ${quien}.` : `Seguimiento registrado hoy (${fmt(fechaReal)}).`);
    if (r.errores.length) avisar(`${r.errores.length} PRG no se pudieron gestionar: ${r.errores[0].error}`, 'error');
    setAgendar(false); setFechaAg(''); setCancelarAg(false); setManual(false);
    onGuardado();
  };
  const bloqueAgenda = !agendar ? (
    <button type="button" onClick={() => setAgendar(true)} className="inline-flex items-center gap-1.5 text-xs font-medium text-primario hover:underline"><Icon n="calendar" className="h-3.5 w-3.5" />{caso.llamadaAgendada ? 'Reprogramar la llamada' : 'Agendar llamada a pedido del locatario'}</button>
  ) : (
    <div className="space-y-2 rounded-lg border border-primario/40 bg-primario-suave/30 p-3">
      <div className="flex items-center justify-between"><span className="text-xs font-semibold">Agendar llamada a pedido del locatario</span><button type="button" onClick={() => setAgendar(false)} className="text-xs text-tinta-tenue hover:text-tinta">Quitar</button></div>
      <div className="flex flex-wrap gap-2">
        <label className="text-xs text-tinta-suave">Día<Entrada type="date" className="mt-1 w-44" value={fechaAg} min={hoy} max={deDia(aDia(hoy) + MAX_DIAS_AGENDA)} onChange={(e) => setFechaAg(e.target.value)} /></label>
        <label className="text-xs text-tinta-suave">Franja<Selector className="mt-1 w-60" value={franjaAg} onChange={(e) => setFranjaAg(e.target.value)}><option>Mañana (7:30 a. m. a 12:00 m.)</option><option>Tarde (2:00 p. m. a 5:00 p. m.)</option><option>Cualquier hora</option></Selector></label>
      </div>
      <div className="flex flex-wrap gap-1.5">{[1, 2, 3, 5].map((n) => { const f = sumarHabiles(hoy, n); return <button key={n} type="button" onClick={() => setFechaAg(f)} className={cx('rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1', fechaAg === f ? 'bg-primario text-white ring-primario' : 'bg-white text-tinta-suave ring-borde')}>{n === 1 ? 'Siguiente día hábil' : `En ${n} días hábiles`} · {fmt(f)}</button>; })}</div>
    </div>
  );
  if (cerrado && usuario?.rol !== 'COORDINADOR') return <p className="text-xs text-tinta-suave">El caso está cerrado ({caso.estado === 'DESISTIDO' ? 'desistido' : 'mutación finalizada'}).</p>;
  // Va dentro del panel lateral de la ficha: sin marco de tarjeta y con «Guardar» fijo abajo
  const formulario = (
      <div className="space-y-3">
        {caso.revisionFechas?.some((d) => !d.resolucion) && <p className="flex items-center gap-1.5 text-xs text-amber-800" title={caso.revisionFechas.filter((d) => !d.resolucion).map((d) => d.etiqueta.replace(/ \(columna.*$/, '')).join(', ')}><Icon n="clock" className="h-3.5 w-3.5" />{caso.revisionFechas.filter((d) => !d.resolucion).length} fecha(s) del cargue por aprobar en coordinación</p>}
        {caso.notificarBancoPendiente && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs">
            <b>{MOTIVOS_ESCALADO.find((m) => m.id === caso.notificarBancoPendiente)?.etiqueta}</b>
            <p className="mt-0.5 text-xs text-amber-900">El caso llegó sin ese dato y quedó escalado. Pide al banco que lo actualice.</p>
            <Boton className="mt-2" icono="send" onClick={async () => { const esc = { motivo: caso.notificarBancoPendiente! }; const r = await gestionar([caso.codigo], () => ({ comentario: observacionAutomatica({ escalamiento: esc }), escalamiento: esc })); if (r.ok.length) { avisar('Aviso al banco registrado.'); onGuardado(); } else avisar(r.errores[0]?.error ?? 'No se pudo notificar.', 'error'); }}>Notificar al banco</Boton>
          </div>
        )}
        {hermanos.length > 0 && !cerrado && (
          <div>
            <div className="text-xs font-medium text-tinta-tenue">Esta gestión aplica a {objetivos.length} de {hermanos.length + 1} PRG del contrato</div>
            <ul className="mt-1 space-y-0.5 rounded-lg bg-fondo p-2 text-xs">
              <li className="flex items-center gap-2"><input type="checkbox" checked disabled />{prgActual(caso)} · {caso.matricula}</li>
              {hermanos.map((c) => <li key={c.codigo}><label className="flex items-center gap-2"><input type="checkbox" checked={!desmarcados.includes(c.codigo)} onChange={(e) => setDesmarcados((x) => (e.target.checked ? x.filter((y) => y !== c.codigo) : [...x, c.codigo]))} />{prgActual(c)} · {c.matricula}{c.actividadId !== caso.actividadId && <span className="text-tinta-tenue"> · {ACT[c.actividadId].nombre}</span>}</label></li>)}
            </ul>
            {act === 'mutacion-radicada' && <p className="mt-1 text-[11px] text-ambar">Cada radicado es de un solo PRG: esta gestión se registra solo en {prgActual(caso)}.</p>}
            {excluidos.length > 0 && <p className="mt-1 text-[11px] text-ambar">No cambian porque están en otra actividad: {excluidos.map((c) => `${prgActual(c)} (${ACT[c.actividadId].nombre})`).join(', ')}.</p>}
          </div>
        )}
        {!cerrado && !manual && !actSel && (
          <button type="button" onClick={() => setManual(true)} className="inline-flex items-center gap-1.5 text-xs font-medium text-primario hover:underline"><Icon n="edit" className="h-3.5 w-3.5" />Cambiar la actividad a mano</button>
        )}
        {(cerrado || manual || !!actSel) && <Campo etiqueta="Marcación manual de la actividad">
          <Selector value={actSel} onChange={(e) => setAct(e.target.value)} disabled={cerrado}>
            <option value="">Sin marcar · la plataforma clasifica</option>
            {manuales.sugeridas.length > 0 && <optgroup label="Sugeridas">{manuales.sugeridas.map((id) => <option key={id} value={id}>{ACT[id].nombre}</option>)}</optgroup>}
            {manuales.otras.length > 0 && <optgroup label={`Otras que corresponden · ${ETAPA_CORTA[ACT[caso.actividadId].etapa]}`}>{manuales.otras.map((id) => <option key={id} value={id}>{ACT[id].nombre}</option>)}</optgroup>}
            {manuales.anterior && <optgroup label="Corregir lo que movió la plataforma"><option value={manuales.anterior}>Volver a {ACT[manuales.anterior].nombre}</option></optgroup>}
            {esCoord && todas && <optgroup label="Otras etapas (solo coordinación)">{otras.map((a) => <option key={a.id} value={a.id}>{ETAPA_CORTA[a.etapa]} · {a.nombre}</option>)}</optgroup>}
          </Selector>
          <div className="mt-1 flex flex-wrap gap-3">
            {!cerrado && <button type="button" onClick={() => { setAct(''); setManual(false); }} className="text-xs font-medium text-primario hover:underline">Dejar que la plataforma clasifique</button>}
            {esCoord && !cerrado && <button type="button" onClick={() => setTodas(!todas)} className="text-xs font-medium text-primario hover:underline">{todas ? 'Ocultar las demás etapas' : 'Mostrar actividades de otras etapas (corrección)'}</button>}
          </div>
        </Campo>}
        {pideDocs && <TipificarDocs casos={objetivos} valor={docsFinal} onCambio={setDocsSel} />}
        {pideIlocalizado && <TipificarIlocalizado valor={ilocFinal} onCambio={setIlocSel} sugerido={ilocSel == null && !!ilocFinal} />}
        {pideEscalamiento && <TipificarEscalado valor={escFinal} onCambio={setEscSel} hoy={hoy} sugerido={!escSel && !!escSugerido} enContacto={ACT[caso.actividadId].etapa === ETAPA_CONTACTO} />}
        {act === 'mutacion-radicada' && (
          <div className="space-y-2 rounded-lg border border-primario/40 bg-primario-suave/40 p-3">
            <Campo etiqueta="Número del radicado de la mutación catastral" req ayuda={`Aquí cierra el ANS del banco. Desde hoy se cuenta lo que tarda catastro (~${textoPlazoMutacion()}).`}><Entrada value={radicado} onChange={(e) => setRadicado(e.target.value)} placeholder="Ej.: 2026-123456" /></Campo>
            <label className={cx('flex cursor-pointer items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-xs', soporte ? 'border-primario text-tinta' : 'border-borde text-tinta-tenue')}><Icon n="upload" className="h-4 w-4 shrink-0" /><span className="truncate">{soporte ? `${soporte.name} (${Math.round(soporte.size / 1024)} KB)` : 'Adjuntar el soporte del radicado (PDF, JPG o PNG) · obligatorio'}</span><input type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" onChange={(e) => setSoporte(e.target.files?.[0] ?? null)} /></label>
          </div>
        )}
        {esContacto && !actSel && (
          <div className="space-y-2 rounded-lg border border-borde p-3">
            <div className="text-sm font-semibold">Llamada · intento {numeroIntento}</div>
            {caso.llamadaAgendada && !agendar ? (
              <div className="space-y-1 rounded-md bg-primario-suave/50 p-2 text-xs">
                <div><b>Agendada:</b> {fmt(caso.llamadaAgendada.fecha)} · {caso.llamadaAgendada.franja.toLowerCase()}{caso.llamadaAgendada.nota && <> · «{caso.llamadaAgendada.nota}»</>}</div>
                <label className="flex items-center gap-1.5 font-semibold text-tinta"><input type="checkbox" checked={llamadaOk} onChange={(e) => { setLlamadaOk(e.target.checked); if (e.target.checked) setCancelarAg(false); }} />Realicé la llamada agendada</label>
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={cancelarAg} onChange={(e) => { setCancelarAg(e.target.checked); if (e.target.checked) setLlamadaOk(false); }} />Cancelarla (ya no se necesita)</label>
              </div>
            ) : !agendar && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={registrarLlamada} onChange={(e) => setRegistrarLlamada(e.target.checked)} />Registré una llamada</label>}
            {registraLlamada && <>
              <Campo etiqueta="Resultado de la llamada" req><Selector value={resultadoLlamada} onChange={(e) => setResultadoLlamada(e.target.value as ResultadoContacto | '')}><option value="">Selecciona el resultado</option>{['Contacto logrado', 'Sin contacto', 'Dato por actualizar'].map((grupo) => <optgroup key={grupo} label={grupo}>{RESULTADOS_CONTACTO.filter((r) => r.grupo === grupo).map((r) => <option key={r.id} value={r.id}>{r.etiqueta}</option>)}</optgroup>)}</Selector></Campo>
              {requiereFechaCompromiso && <Campo etiqueta={resultadoLlamada === 'PIDE_RELLAMADA' ? 'Fecha solicitada para volver a llamar' : resultadoLlamada === 'SOLICITA_PLAZO_MAYOR_5' ? '¿Hasta qué fecha pide plazo?' : 'Fecha de compromiso de documentos'} req><Entrada type="date" min={hoy} value={fechaCompromiso} onChange={(e) => setFechaCompromiso(e.target.value)} /></Campo>}
              {clasif?.texto && <p className="rounded-md bg-primario-suave/50 p-2 text-xs text-tinta"><b>Al guardar:</b> {clasif.texto}</p>}
            </>}
            {puedeEscalar && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={escalado} onChange={(e) => setEscalado(e.target.checked)} />Escalé al banco</label>}
            {caso.hitos.notifBancoContactabilidad && <p className="text-[11px] text-tinta-tenue">Escalado al banco el {fmt(caso.hitos.notifBancoContactabilidad)}.</p>}
            {bloqueAgenda}
          </div>
        )}
        {!esContacto && !act && !cerrado && caso.llamadaAgendada && !agendar && (
          <div className="space-y-1 rounded-md bg-primario-suave/50 p-2 text-xs">
            <div><b>Llamada agendada:</b> {fmt(caso.llamadaAgendada.fecha)} · {caso.llamadaAgendada.franja.toLowerCase()}{caso.llamadaAgendada.nota && <> · «{caso.llamadaAgendada.nota}»</>}</div>
            <label className="flex items-center gap-1.5 font-semibold text-tinta"><input type="checkbox" checked={llamadaOk} onChange={(e) => { setLlamadaOk(e.target.checked); if (e.target.checked) setCancelarAg(false); }} />Realicé la llamada agendada</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={cancelarAg} onChange={(e) => { setCancelarAg(e.target.checked); if (e.target.checked) setLlamadaOk(false); }} />Cancelarla (ya no se necesita)</label>
          </div>
        )}
        {plantilla && correo && (
          <div className="rounded-lg border border-borde p-2.5 text-xs">
            <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" checked={notificar} onChange={(e) => setNotificarManual(e.target.checked)} /><span className="min-w-0 flex-1"><b className="font-medium">{act ? `Enviar Plantilla ${plantilla}` : `Enviar recordatorio · Plantilla ${plantilla}`}</b></span><button type="button" onClick={(e) => { e.preventDefault(); setVerCorreo(!verCorreo); }} className="shrink-0 text-xs font-medium text-primario hover:underline">{verCorreo ? 'Ocultar' : 'Ver el correo'}</button></label>
            {verCorreo && <div className="mt-2"><VistaCorreo correo={correo} caso={caso} /></div>}
          </div>
        )}
        <div>
          {autoTexto && <div className="mb-2 rounded-lg bg-fondo p-2.5 text-xs"><div className="mb-0.5 font-semibold text-tinta-suave">Quedará en la trazabilidad{objetivos.length > 1 ? ` de los ${objetivos.length} PRG` : ''}:</div><div className="text-tinta">{autoTexto}</div></div>}
          <Campo etiqueta={autoTexto ? 'Agregar un comentario (opcional)' : 'Comentario de la gestión'} req={!autoTexto}><Area ref={refComentario} value={comentario} onChange={(e) => setComentario(e.target.value)} placeholder="Ej.: Enviará los paz y salvos el viernes." /></Campo>
        </div>
        <details open={masOpc} onToggle={(e) => setMasOpc(e.currentTarget.open)} className="rounded-lg border border-borde text-xs">
          <summary className="cursor-pointer px-3 py-2 text-xs font-medium text-tinta-suave">Más opciones: fechas de Bizagi, estado del caso{!esContacto ? ', agendar llamada' : ''} y visibilidad</summary>
          <div className="space-y-3 border-t border-borde-suave p-3">
            {actSel && <div><div className="text-xs font-medium text-tinta-tenue">Fecha del movimiento en Bizagi</div><Entrada type="date" className="mt-1 w-44" value={fBizagi ?? ''} max={hoy} min={minBizagi} onChange={(e) => setFechaBizagi(e.target.value || null)} /><p className="mt-1 text-[11px] text-tinta-tenue">Por defecto, hoy. No puede ser anterior al {fmt(minBizagi)}.</p></div>}
            {!cerrado && <div><div className="text-xs font-medium text-tinta-tenue">Próxima gestión en Bizagi</div><div className="mt-0.5 text-[11px] text-tinta-tenue">{caso.proximaGestionBizagi ? <>Actual: <b className={cx(aDia(caso.proximaGestionBizagi) <= aDia(hoy) ? 'text-rojo' : 'text-tinta')}>{fmt(caso.proximaGestionBizagi)}</b>. </> : 'Sin fecha registrada. '}Anota la nueva fecha que te indica Bizagi.</div><Entrada type="date" className="mt-1 w-44" value={proxBizagi} min={hoy} onChange={(e) => setProxBizagi(e.target.value)} /></div>}
            {!esContacto && !act && !cerrado && bloqueAgenda}
            {!cerrado || esCoord ? (
              <Campo etiqueta="Estado del caso">
                <Selector value={estado} onChange={(e) => setEstado(e.target.value as Estado | '')}>
                  <option value="">Sin cambio · {caso.estado}</option>
                  {caso.estado !== 'SUSPENDIDO' && !cerrado && <option value="SUSPENDIDO">Suspender</option>}
                  {(caso.estado === 'SUSPENDIDO' || caso.estado === 'DESISTIDO') && <option value="EN TRÁMITE">Reactivar (en trámite)</option>}
                  {esCoord && caso.estado !== 'DESISTIDO' && caso.estado !== 'FINALIZADO' && <option value="DESISTIDO">Desistido (confirmado por el banco)</option>}
                </Selector>
              </Campo>
            ) : null}
            {(estado === 'SUSPENDIDO' || estado === 'DESISTIDO') && <Campo etiqueta="Motivo" req><Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo>}
            <Visibilidad interno={interno} onCambio={setInterno} />
          </div>
        </details>
        <div className="space-y-1 text-[11px] text-tinta-tenue">
          {efecto && <p>Pasa a <b className="text-tinta">{efecto.a.etapa}</b> · {RESPONSABLE_NOMBRE[efecto.a.responsable]} · asignado a <b className="text-tinta">{nombreUsuario(efecto.an)}</b> · Bizagi: {efecto.a.actividadBanco}.</p>}
          {!cerrado && <p>Próxima gestión: <b className={cx('text-tinta')}>{agendar && !actSel ? (fechaAg ? fmt(fechaAg) : 'elige el día') : resultadoLlamada === 'PIDE_RELLAMADA' && fechaCompromiso ? fmt(fechaCompromiso) : clasif?.proxima ? fmt(clasif.proxima) : proxima ? fmt(proxima) : 'sin seguimiento en esta actividad'}</b> (automática).</p>}
          {faltanDocs.length > 0 && <p className="rounded-md bg-amber-50 p-2 text-amber-900"><b>Deberían estar antes de pasar:</b> {faltanDocs.map((t) => t.nombre.split(' (')[0]).join(', ')}. Si avanzas igual, queda la alerta.</p>}
          {act === 'mutacion-radicada' && <p className="text-ambar">Con el radicado el caso queda FINALIZADO y listo para facturar; sigue en seguimiento hasta la mutación finalizada (~{textoPlazoMutacion()}).</p>}
        </div>
        <div className="sticky -bottom-4 -mx-5 border-t border-slate-100 bg-white px-5 py-3">
          <Boton className="w-full" icono="check" disabled={!!pendiente} onClick={guardar}>{objetivos.length > 1 ? `Guardar en los ${objetivos.length} PRG` : 'Guardar gestión'}</Boton>
          {pendiente && <p className="mt-1.5 text-center text-[11px] text-slate-400">{pendiente}</p>}
        </div>
      </div>
  );
  if (!guiada) return formulario;
  return (
    <div className="space-y-3">
      <PanelGuiado caso={caso} onGuardado={onGuardado} />
      <details open={(preset.n > 0 && preset.act !== '') || undefined} className="rounded-xl border border-borde bg-white">
        <summary className="cursor-pointer px-4 py-2.5 text-xs font-semibold text-slate-600">Otra gestión: comentario, marcación manual, estado del caso</summary>
        <div className="px-5 pb-4 pt-1">{formulario}</div>
      </details>
    </div>
  );
}

/* ------------------------------ Datos del caso ------------------------------ */
function Seccion({ titulo, children, abierta = true, nota }: { titulo: string; children: React.ReactNode; abierta?: boolean; nota?: string }) {
  const [a, setA] = useState(abierta);
  return (
    <div className="rounded-lg border border-borde">
      <button className="flex w-full items-center justify-between px-4 py-2.5 text-left" onClick={() => setA(!a)}>
        <span className="text-sm font-semibold">{titulo}{nota && <span className="ml-2 text-xs font-normal text-tinta-tenue">{nota}</span>}</span><Icon n={a ? 'up' : 'down'} className="h-4 w-4 text-tinta-tenue" />
      </button>
      {a && <div className="border-t border-borde-suave p-4">{children}</div>}
    </div>
  );
}

/** Detalle legible de los cambios en Datos del caso: «Contacto agregado: …», «Teléfono del contacto 1: 300… → 310…». */
const detalleCambios = (a: Caso, b: Caso, claves: (keyof Caso)[], nombres: Record<string, string>) => {
  const v = (x: unknown): string => (x == null || x === '' ? '(vacío)' : typeof x === 'boolean' ? (x ? 'Sí' : 'No') : Array.isArray(x) ? x.join(', ') || '(vacío)' : String(x));
  const out: string[] = [];
  for (const k of claves) {
    if (k === 'contactos') {
      const n = Math.max(a.contactos.length, b.contactos.length);
      for (let i = 0; i < n; i++) {
        const x = a.contactos[i], y = b.contactos[i];
        if (!x && y) out.push(`Contacto agregado: ${[y.nombre, y.telefono, y.correo].filter(Boolean).join(' · ')}`);
        else if (x && !y) out.push(`Contacto quitado: ${[x.nombre, x.telefono, x.correo].filter(Boolean).join(' · ')}`);
        else if (x && y) for (const [c, t] of [['nombre', 'nombre'], ['telefono', 'teléfono'], ['correo', 'correo']] as const) if ((x[c] ?? '') !== (y[c] ?? '')) out.push(`Contacto ${i + 1}, ${t}: ${v(x[c])} → ${v(y[c])}`);
      }
    } else if (k === 'comerciales') out.push(`Gerente comercial: ${a.comerciales.map((id) => COM[id]?.nombre ?? id).join(', ') || '(vacío)'} → ${b.comerciales.map((id) => COM[id]?.nombre ?? id).join(', ') || '(vacío)'}`);
    else if (k === 'escritura' || k === 'mercurio') {
      const x = (a[k] ?? {}) as Record<string, unknown>, y = (b[k] ?? {}) as Record<string, unknown>;
      for (const c of new Set([...Object.keys(x), ...Object.keys(y)])) if (JSON.stringify(x[c]) !== JSON.stringify(y[c])) out.push(`${nombres[k]} · ${c}: ${v(x[c])} → ${v(y[c])}`);
    } else out.push(`${nombres[k] ?? k}: ${v(a[k])} → ${v(b[k])}`);
  }
  return out.join('; ');
};

function Datos({ caso, editable }: { caso: Caso; editable: boolean }) {
  const { actualizarDatos, usuario } = useDatos();
  const [b, setB] = useState<Caso>(() => structuredClone(caso));
  const habil = new Set(ACT[caso.actividadId].habilita ?? []);
  const set = <K extends keyof Caso>(k: K, v: Caso[K]) => setB((x) => ({ ...x, [k]: v }));
  const setE = (k: keyof Caso['escritura'], v: unknown) => setB((x) => ({ ...x, escritura: { ...x.escritura, [k]: v } }));
  const cambios = (['mercurio', 'contactos', 'comerciales', 'tipoInmueble', 'descripcionInmueble', 'transferenciaTercero', 'adquiriente', 'escritura', 'honorarios', 'facturado', 'fechaFacturacion', 'numeroFactura', 'municipioLocatario', 'municipio', 'contratos', 'opcionCompra'] as (keyof Caso)[])
    .filter((k) => JSON.stringify(b[k]) !== JSON.stringify(caso[k]));
  const nombres: Record<string, string> = { mercurio: 'documentos de Mercurio', contactos: 'contactos', comerciales: 'gerentes comerciales', tipoInmueble: 'tipo de inmueble', descripcionInmueble: 'descripción', transferenciaTercero: 'transferencia a tercero', adquiriente: 'adquiriente', escritura: 'escritura/registro', honorarios: 'honorarios', facturado: 'facturado', fechaFacturacion: 'fecha factura', numeroFactura: 'n.º factura', municipioLocatario: 'ciudad locatario', municipio: 'municipio', contratos: 'contratos', opcionCompra: 'opción de compra' };
  const correoMalo = b.contactos.find((c) => c.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.correo));
  const guardar = async () => {
    if (correoMalo) return avisar(`Correo no válido: ${correoMalo.correo}`, 'error');
    if (b.transferenciaTercero && !b.adquiriente?.trim()) return avisar('Indica el nombre del adquiriente.', 'error');
    const patch: Partial<Caso> = {}; for (const k of cambios) (patch as Record<string, unknown>)[k] = b[k];
    if (patch.municipio) patch.regional = regionalDe(patch.municipio);
    // En la trazabilidad queda QUÉ se agregó, quitó o actualizó (valor anterior → nuevo).
    if (!(await actualizarDatos(caso.codigo, patch, detalleCambios(caso, b, cambios, nombres)))) return;
    avisar('Datos guardados.');
  };
  const dis = !editable;
  // La notaría se elige al elaborar la minuta, en el panel de gestión; aquí es consulta (la coordinación puede corregir).
  const disDatosNotaria = dis || usuario?.rol !== 'COORDINADOR';
  const munOpts = useMemo(() => MUNICIPIOS.map((m) => ({ v: etiquetaMunicipio(m), t: etiquetaMunicipio(m), d: m.r })), []);
  const notOpts = useMemo(() => NOTARIAS.map((n) => ({ v: n.id, t: n.nombre, d: n.departamento })), []);
  return (
    <div className="space-y-3">
      <Seccion titulo="Identificación" nota="viene de Bizagi">
        <div className="grid gap-3 md:grid-cols-3">
          <Campo etiqueta="Fecha de asignación"><Entrada value={fmt(caso.fechaAsignacion)} disabled /></Campo>
          <Campo etiqueta="Tipo de contrato"><Entrada value={caso.tipoContrato === 'LF' ? 'LF — Leasing financiero' : 'AO — Arrendamiento operativo'} disabled /></Campo>
          <Campo etiqueta="Opción de compra (COP)"><Entrada type="number" value={b.opcionCompra} disabled={dis} onChange={(e) => set('opcionCompra', Number(e.target.value))} /></Campo>
          <Campo etiqueta="Contratos (hasta 5)" className="md:col-span-3">
            <div className="flex flex-wrap gap-2">{b.contratos.map((k, i) => <Entrada key={i} className="w-32" value={k} disabled={dis} inputMode="numeric" onChange={(e) => set('contratos', b.contratos.map((x, j) => (j === i ? e.target.value.replace(/\D/g, '') : x)))} />)}{editable && b.contratos.length < 5 && <Boton v="fantasma" icono="plus" onClick={() => set('contratos', [...b.contratos, ''])}>Contrato</Boton>}</div>
          </Campo>
        </div>
      </Seccion>
      <Seccion titulo="Locatario y contactos" nota={`${b.contactos.length} de 5 contactos`}>
        <div className="grid gap-3 md:grid-cols-3">
          <Campo etiqueta="Locatario"><Entrada value={caso.locatario} disabled /></Campo>
          <Campo etiqueta="Documento"><Entrada value={`${caso.tipoDocumento} ${caso.documento}`} disabled /></Campo>
          <Campo etiqueta="Ciudad del locatario"><Buscable opciones={munOpts} valor={b.municipioLocatario} onCambio={(v) => set('municipioLocatario', v)} deshabilitado={dis} /></Campo>
        </div>
        <div className="mt-3 space-y-2">
          {b.contactos.map((c, i) => (
            <div key={i} className="grid items-end gap-2 md:grid-cols-[1fr_1fr_180px_auto]">
              <Campo etiqueta={i === 0 ? 'Contacto principal' : `Contacto ${i + 1}`}><Entrada value={c.nombre} disabled={dis} onChange={(e) => set('contactos', b.contactos.map((x, j) => (j === i ? { ...x, nombre: e.target.value } : x)))} /></Campo>
              <Campo etiqueta="Correo"><Entrada type="email" value={c.correo} disabled={dis} className={c.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.correo) ? 'border-rojo' : ''} onChange={(e) => set('contactos', b.contactos.map((x, j) => (j === i ? { ...x, correo: e.target.value.trim() } : x)))} /></Campo>
              <Campo etiqueta="Celular · 10 dígitos"><Entrada value={c.telefono} disabled={dis} inputMode="numeric" maxLength={10} onChange={(e) => set('contactos', b.contactos.map((x, j) => (j === i ? { ...x, telefono: e.target.value.replace(/\D/g, '').slice(0, 10) } : x)))} /></Campo>
              <Campo etiqueta="Teléfono fijo · con indicativo"><Entrada value={c.telefonoFijo ?? ''} disabled={dis} inputMode="tel" onChange={(e) => set('contactos', b.contactos.map((x, j) => (j === i ? { ...x, telefonoFijo: e.target.value.replace(/[^\d\s+()-]/g, '').slice(0, 20) } : x)))} /></Campo>
              {editable && i > 0 ? <button className="mb-2 rounded p-1.5 text-tinta-tenue hover:bg-fondo hover:text-rojo" onClick={() => set('contactos', b.contactos.filter((_, j) => j !== i))} title="Quitar"><Icon n="x" /></button> : <span />}
            </div>
          ))}
          {editable && b.contactos.length < 5 && <Boton v="fantasma" icono="plus" onClick={() => set('contactos', [...b.contactos, { nombre: '', correo: '', telefono: '', telefonoFijo: '' }])}>Agregar contacto</Boton>}
        </div>
      </Seccion>
      <Seccion titulo="Gerentes comerciales del banco" nota="el correo se llena solo">
        <div className="space-y-2">
          {b.comerciales.map((id, i) => (
            <div key={i} className="flex items-center gap-2">
              <Selector value={id} disabled={dis} onChange={(e) => set('comerciales', b.comerciales.map((x, j) => (j === i ? e.target.value : x)))} className="max-w-sm">{COMERCIALES.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</Selector>
              <span className="text-xs text-tinta-tenue">{COM[id]?.correo}</span>
              {editable && <button className="rounded p-1 text-tinta-tenue hover:text-rojo" onClick={() => set('comerciales', b.comerciales.filter((_, j) => j !== i))}><Icon n="x" /></button>}
            </div>
          ))}
          {editable && b.comerciales.length < 5 && <Boton v="fantasma" icono="plus" onClick={() => set('comerciales', [...b.comerciales, COMERCIALES[0].id])}>Agregar gerente</Boton>}
        </div>
      </Seccion>
      <Seccion titulo="Inmueble">
        <div className="grid gap-3 md:grid-cols-3">
          <Campo etiqueta="Matrícula"><Entrada value={caso.matricula} disabled /></Campo>
          <Campo etiqueta="Tipo de inmueble"><Selector value={b.tipoInmueble} disabled={dis} onChange={(e) => set('tipoInmueble', e.target.value)}>{TIPOS_INMUEBLE.map((t) => <option key={t}>{t}</option>)}</Selector></Campo>
          <Campo etiqueta="Descripción"><Entrada value={b.descripcionInmueble} disabled={dis} onChange={(e) => set('descripcionInmueble', e.target.value)} /></Campo>
          <Campo etiqueta="Municipio del inmueble" className="md:col-span-2"><Buscable opciones={munOpts} valor={b.municipio} onCambio={(v) => set('municipio', v)} deshabilitado={dis} /></Campo>
          <Campo etiqueta="Regional" ayuda="Se calcula según el municipio."><Entrada value={regionalDe(b.municipio)} disabled /></Campo>
        </div>
      </Seccion>
      {habil.has('tercero') ? (
        <Seccion titulo="Transferencia a tercero" nota="se habilita con el contacto efectivo">
          <div className="grid gap-3 md:grid-cols-3">
            <Campo etiqueta="¿Transferencia a tercero?"><Selector value={b.transferenciaTercero == null ? '' : b.transferenciaTercero ? 'SI' : 'NO'} disabled={dis} onChange={(e) => set('transferenciaTercero', e.target.value === '' ? null : e.target.value === 'SI')}><option value="">Sin definir</option><option value="SI">Sí</option><option value="NO">No</option></Selector></Campo>
            {b.transferenciaTercero && <Campo etiqueta="Nombre del adquiriente" req className="md:col-span-2"><Entrada value={b.adquiriente ?? ''} disabled={dis} onChange={(e) => set('adquiriente', e.target.value)} /></Campo>}
            {caso.tipoContrato === 'AO' && b.transferenciaTercero && <p className="text-xs text-ambar md:col-span-3">En arrendamiento operativo no se transfiere a tercero salvo instrucción expresa del banco (anexo operativo).</p>}
          </div>
        </Seccion>
      ) : null}
      {habil.has('escritura') ? (
        <Seccion titulo="Escritura y notaría">
          <div className="grid gap-3 md:grid-cols-3">
            <Campo etiqueta="Notaría" className="md:col-span-2"><Buscable opciones={notOpts} valor={b.escritura.notariaId ?? ''} deshabilitado={disDatosNotaria} onCambio={(v) => { const n = NOTARIAS.find((x) => x.id === v)!; setB((x) => ({ ...x, escritura: { ...x.escritura, notariaId: v, notariaCorreo: n.correo, notariaTelefonos: n.telefonos, notariaDireccion: n.direccion ?? x.escritura.notariaDireccion } })); }} /></Campo>
            <Campo etiqueta="Protocolista" req><Entrada value={b.escritura.protocolista ?? ''} disabled={disDatosNotaria} onChange={(e) => setE('protocolista', e.target.value)} /></Campo>
            <Campo etiqueta="Correo de la notaría" ayuda="Viene del listado nacional; edítalo con el contacto real."><Entrada value={b.escritura.notariaCorreo ?? ''} disabled={disDatosNotaria} onChange={(e) => setE('notariaCorreo', e.target.value)} /></Campo>
            <Campo etiqueta="Dirección de la notaría" className="md:col-span-2"><Entrada value={b.escritura.notariaDireccion ?? ''} disabled={disDatosNotaria} onChange={(e) => setE('notariaDireccion', e.target.value)} /></Campo>
            <Campo etiqueta="Teléfonos de la notaría" className="md:col-span-2"><Entrada value={b.escritura.notariaTelefonos ?? ''} disabled={disDatosNotaria} onChange={(e) => setE('notariaTelefonos', e.target.value)} /></Campo>
            <Campo etiqueta="Apoderado que firma por el banco"><Selector value={b.escritura.apoderadoId ?? ''} disabled={dis} onChange={(e) => setE('apoderadoId', e.target.value)}><option value="">—</option>{APODERADOS.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}</Selector></Campo>
            <Campo etiqueta="N.º de escritura"><Entrada value={b.escritura.numeroEscritura ?? ''} disabled={dis} inputMode="numeric" onChange={(e) => setE('numeroEscritura', e.target.value.replace(/\D/g, ''))} /></Campo>
            <Campo etiqueta="Fecha de escritura"><Entrada type="date" value={b.escritura.fechaEscritura ?? ''} disabled={dis} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setE('fechaEscritura', e.target.value)} /></Campo>
          </div>
        </Seccion>
      ) : null}
      {habil.has('registro') ? (
        <Seccion titulo="Registro">
          <div className="grid gap-3 md:grid-cols-3">
            <Campo etiqueta="Oficina de registro (ORIP)"><Selector value={b.escritura.orip ?? ''} disabled={dis} onChange={(e) => setE('orip', e.target.value)}><option value="">—</option>{ORIP.map((o) => <option key={o}>{o}</option>)}</Selector></Campo>
            <Campo etiqueta="N.º de turno / boleta"><Entrada value={b.escritura.turno ?? ''} disabled={dis} onChange={(e) => setE('turno', e.target.value)} /></Campo>
            <Campo etiqueta="Ingreso a registro"><Entrada value={fmt(caso.hitos.ingresoRegistro)} disabled /></Campo>
          </div>
          {habil.has('correccion') && (
            <div className="mt-3 grid gap-3 border-t border-borde-suave pt-3 md:grid-cols-3">
              <Campo etiqueta="Tipo de corrección (si aplica)"><Selector value={b.escritura.tipoCorreccion ?? ''} disabled={dis} onChange={(e) => setE('tipoCorreccion', e.target.value)}><option value="">No aplica</option>{TIPOS_CORRECCION.map((t) => <option key={t}>{t}</option>)}</Selector></Campo>
              {b.escritura.tipoCorreccion && <><Campo etiqueta="Radicación del formulario"><Entrada type="date" value={b.escritura.radicacionCorreccion ?? ''} disabled={dis} min={caso.hitos.finRegistro} onChange={(e) => setE('radicacionCorreccion', e.target.value)} /></Campo>
                <Campo etiqueta="Fin de la corrección"><Entrada type="date" value={b.escritura.finCorreccion ?? ''} disabled={dis} min={b.escritura.radicacionCorreccion} onChange={(e) => setE('finCorreccion', e.target.value)} /></Campo></>}
            </div>
          )}
        </Seccion>
      ) : null}
      {habil.has('catastro') ? (
        <Seccion titulo="Mutación catastral">
          <div className="grid gap-3 md:grid-cols-3">
            <Campo etiqueta="Radicación de la mutación"><Entrada value={fmt(caso.hitos.solicitudMutacion)} disabled /></Campo>
            <Campo etiqueta="N.º de radicado"><Entrada value={b.escritura.numeroRadicadoMutacion ?? ''} disabled={dis} onChange={(e) => setE('numeroRadicadoMutacion', e.target.value)} /></Campo>
            <Campo etiqueta="¿Tiene soporte de radicación?"><Selector value={b.escritura.soporteMutacion ? 'SI' : 'NO'} disabled={dis} onChange={(e) => setE('soporteMutacion', e.target.value === 'SI')}><option value="NO">No</option><option value="SI">Sí</option></Selector></Campo>
            <Campo etiqueta="Mutación finalizada"><Entrada value={fmt(caso.hitos.finMutacion)} disabled /></Campo>
          </div>
        </Seccion>
      ) : null}
      {usuario?.rol === 'COORDINADOR' && !!caso.hitos.ingresoRegistro && caso.estado !== 'DESISTIDO' && (
        <Seccion titulo="Facturación" nota="solo coordinación">
          <div className="grid gap-3 md:grid-cols-4">
            <Campo etiqueta="Honorarios"><Entrada value={pesos(b.honorarios)} disabled /></Campo>
            <Campo etiqueta="Estado"><Selector value={b.facturado ? 'SI' : 'NO'} onChange={(e) => set('facturado', e.target.value === 'SI')}><option value="NO">Listo para facturar</option><option value="SI">Facturado</option></Selector></Campo>
            {b.facturado && <><Campo etiqueta="Fecha de facturación" req><Entrada type="date" value={b.fechaFacturacion ?? ''} onChange={(e) => set('fechaFacturacion', e.target.value)} /></Campo>
              <Campo etiqueta="N.º de factura" req><Entrada value={b.numeroFactura ?? ''} onChange={(e) => set('numeroFactura', e.target.value)} /></Campo></>}
          </div>
        </Seccion>
      )}
      {editable && (
        <div className="sticky bottom-0 -mx-5 flex items-center justify-between gap-3 border-t border-borde bg-white/95 px-5 py-3 backdrop-blur">
          <span className="text-xs text-tinta-tenue">{cambios.length ? `Cambios sin guardar: ${cambios.map((k) => nombres[k]).join(', ')}` : 'Sin cambios'}</span>
          <div className="flex gap-2"><Boton v="secundario" disabled={!cambios.length} onClick={() => setB(structuredClone(caso))}>Descartar</Boton><Boton disabled={!cambios.length} onClick={guardar}>Guardar datos</Boton></div>
        </div>
      )}
    </div>
  );
}

/** ¿Quién ve el comentario? Reemplaza la casilla "Comentario interno" por una elección explícita. */
export function Visibilidad({ interno, onCambio }: { interno: boolean; onCambio: (v: boolean) => void }) {
  const op = (v: boolean, t: string, d: string) => (
    <button type="button" onClick={() => onCambio(v)} className={cx('flex-1 rounded-md px-2.5 py-1.5 text-left', interno === v ? 'bg-white shadow-sm ring-1 ring-borde' : 'text-tinta-suave hover:text-tinta')}>
      <span className="block text-xs font-semibold">{t}</span><span className="block text-[11px] text-tinta-tenue">{d}</span>
    </button>
  );
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-tinta-suave">¿Quién puede ver este comentario?</div>
      <div className="flex gap-1 rounded-lg bg-fondo p-1">
        {op(false, 'GPA y Bancolombia', 'Aparece en la consulta del banco')}
        {op(true, 'Solo GPA', 'Nota interna; el banco no la ve')}
      </div>
    </div>
  );
}

export const usarDiasDesde = (iso: string, hoy: string) => (aDia(iso) <= aDia(hoy) ? diasHabiles(iso, hoy) : 0);

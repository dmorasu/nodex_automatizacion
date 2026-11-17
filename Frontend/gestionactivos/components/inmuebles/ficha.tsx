'use client';
import { diasMutacion, textoPlazoMutacion, TIEMPOS } from '@/lib/inmuebles/dominio/parametros';
import { flujoDe } from '@/lib/inmuebles/dominio/actividades';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ACT, ACTIVIDADES, actividadesPermitidas, esEscalado, ETAPAS, ETAPA_CORTA, etapaBizagi, GUIA, RESPONSABLE_NOMBRE, SIGUIENTES } from '@/lib/inmuebles/dominio/actividades';
import { analistaDeContrato, esElegible, historialContrato, contratoClave } from '@/lib/inmuebles/dominio/asignacion';
import { aDia, deDia, diasCalendario, diasHabiles, fmt, fmtCorto, fmtHora, sumarHabiles } from '@/lib/inmuebles/dominio/calendario';
import { ETAPA_CONTACTO, estadoEtapa, NIVEL_ETAPA, planEtapa } from '@/lib/inmuebles/dominio/plazos';
import { fechaUltimaGestion, META_CONTRACTUAL, META_GPA, periodosSuspension, proximaGestion, relacionados, requiereSeguimiento } from '@/lib/inmuebles/dominio/indicadores';
import { analistaPara, cargaPorUsuario, MAX_DIAS_AGENDA, prgActual, ultimaFechaBizagi, ultimaFechaCaso } from '@/lib/inmuebles/dominio/motor';

/** Valor especial del «preset» del panel de gestión: abre el agendamiento de llamada (botón de la Situación). */
export const AGENDAR = '__agendar';
/** Preset de «Registrar llamada realizada» (llamada agendada del día o vencida). */
export const LLAMADA = '__llamada';
import type { Caso, Documento, Estado, Etapa, Hito, ResultadoContacto } from '@/lib/inmuebles/dominio/tipos';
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
import { BarraCola, Situacion } from './situacion';
import { ACTOR_COLOR, Segmentos } from './graficos';
import { avisar, Boton, Buscable, Campo, Copiar, cx, DatoContacto, Entrada, Area, EtiquetaAlerta, EtiquetaEstado, EtiquetaResponsable, Icon, Modal, Pestanas, pesos, Pildora, Selector, Tarjeta, Vacio } from './ui';

type Modo = 'gpa' | 'banco';

export function FichaCaso({ codigo, modo = 'gpa', modoCola = false, tabInicial }: { codigo: string; modo?: Modo; modoCola?: boolean; tabInicial?: string | null }) {
  const { porCodigo, derivados, casos, usuario, diag, cola, acceso, esContingencia, modo: modoApp, tieneCoordinacion } = useDatos();
  const caso = porCodigo.get(codigo);
  type TabFicha = 'resumen' | 'traza' | 'docs' | 'notif' | 'datos' | 'rel';
  const inicial = (['resumen', 'traza', 'docs', 'datos', 'rel'].includes(tabInicial ?? '') ? tabInicial : 'resumen') as TabFicha;
  const [tab, setTab] = useState<TabFicha>(inicial);
  const [preset, setPreset] = useState<{ act: string; n: number }>({ act: '', n: 0 });
  const [guardado, setGuardado] = useState(false);
  const [notif, setNotif] = useState(false);
  useEffect(() => { setGuardado(false); setPreset({ act: '', n: 0 }); setTab(inicial); }, [codigo]);
  if (!caso) return <Tarjeta><Vacio titulo={`No existe el caso ${codigo}`} texto="Revisa el código o búscalo en la bandeja." icono="search" /></Tarjeta>;
  const d = derivados.get(codigo)!;
  const rel = relacionados(caso, casos);
  const a = ACT[caso.actividadId];
  const soloConsulta = modo === 'gpa' && acceso(caso) === 'consulta';
  const editable = modo === 'gpa' && usuario?.rol !== 'BANCO' && !soloConsulta;
  // El panel permanece en la columna derecha al navegar todas las pestañas del caso editable.
  // Las pestañas informativas no cambian los permisos del caso: el control sigue en `editable`.
  const conPanel = editable;
  const docsPend = caso.documentos.filter((x) => x.estado === 'POR REVISAR').length;
  const sigCola = cola.find((c) => c.codigo !== caso.codigo);
  return (
    <div className="space-y-4">
      {modo === 'gpa' && modoCola && <BarraCola codigo={caso.codigo} />}
      {soloConsulta && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          <Icon n="eye" className="h-4 w-4" />Este caso ya pasó a <b>{ACT[caso.actividadId].nombre}</b> y ahora lo gestiona <b>{nombreUsuario(caso.analistaId)}</b>. Puedes consultarlo, pero no registrar gestiones.
          {!modoCola && sigCola && <Link href={`/inmuebles/caso?id=${sigCola.codigo}&cola=1`} className="ml-auto font-medium text-blue-800 hover:underline">Ir a tu siguiente pendiente ({sigCola.codigo}) →</Link>}
        </div>
      )}
      {modo === 'gpa' && esContingencia(caso) && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <Icon n="users" className="h-4 w-4" />Gestionas este caso por <b>contingencia</b>: sigue asignado a <b>{nombreUsuario(caso.analistaId)}</b> y tu gestión queda a tu nombre.
        </div>
      )}
      <Cabecera caso={caso} d={d} modo={modo} />
      <Etapas caso={caso} />
      <div className={cx('grid gap-4', conPanel && 'lg:grid-cols-[minmax(0,1fr)_380px]')}>
        <div className="min-w-0 space-y-4">
          {editable && guardado && !modoCola && sigCola && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-4 py-2.5 text-sm text-green-900">
              <Icon n="check" className="h-4 w-4" />Gestión guardada. Tu siguiente pendiente es el <b>contrato {sigCola.contratos[0] ?? sigCola.codigo}</b> · {diag.get(sigCola.codigo)?.titular}.
              <Link href={`/inmuebles/caso?id=${sigCola.codigo}&cola=1`} className="ml-auto font-medium text-green-800 hover:underline">Ir al siguiente →</Link>
            </div>
          )}
          {editable && <Situacion caso={caso} dg={diag.get(caso.codigo)!} onActividad={(id) => setPreset((p) => ({ act: id, n: p.n + 1 }))} onComentar={() => setPreset((p) => ({ act: '', n: p.n + 1 }))} onDocs={() => setTab('docs')} onNotificar={(PLANTILLA_AL_ENTRAR[caso.actividadId] || PLANTILLA_RECORDATORIO[caso.actividadId]) && !(caso.actividadId === 'contacto-inicial' && (caso.hitos.notificacionInicial || caso.validacionDatosContacto === 'SIN_VALIDACION_DATOS_CONTACTO')) ? () => setNotif(true) : undefined} onAgendar={() => setPreset((p) => ({ act: AGENDAR, n: p.n + 1 }))} onLlamada={() => setPreset((p) => ({ act: LLAMADA, n: p.n + 1 }))} />}
          {notif && <EnviarNotificacion caso={caso} id={PLANTILLA_AL_ENTRAR[caso.actividadId] ?? PLANTILLA_RECORDATORIO[caso.actividadId] ?? 'P2'} onCerrar={() => setNotif(false)} />}
          <Tarjeta cuerpo="p-0">
            <Pestanas
              className="px-3"
              activa={tab}
              onCambio={setTab}
              items={[
                { id: 'resumen', t: 'Resumen', icono: 'home' },
                { id: 'traza', t: 'Trazabilidad', icono: 'clock', n: caso.gestiones.filter((g) => modo === 'gpa' || !g.interno).length },
                { id: 'docs', t: 'Documentos', icono: 'file', n: docsPend || undefined },
                ...(modo === 'gpa' ? [{ id: 'notif' as const, t: 'Notificaciones', icono: 'mail', n: caso.gestiones.filter((g) => g.notificacion || g.avisoBanco).length || undefined }] : []),
                { id: 'datos', t: 'Datos del caso', icono: 'edit' },
                { id: 'rel', t: 'Relacionados', icono: 'link', n: rel.length },
              ]}
            />
            <div className="p-5">
              {tab === 'resumen' && <Resumen caso={caso} d={d} />}
              {tab === 'traza' && <Trazabilidad caso={caso} modo={modo} />}
              {tab === 'notif' && <Notificaciones caso={caso} />}
              {tab === 'docs' && <RepositorioCaso caso={caso} editable={modo === 'gpa' && usuario?.rol !== 'BANCO' && (editable || usuario?.rol === 'ABOGADO' || usuario?.rol === 'COORDINADOR')} />}
              {tab === 'datos' && <Datos key={caso.gestiones.length} caso={caso} editable={editable} />}
              {tab === 'rel' && (
                <div className="space-y-3">
                  <p className="text-sm text-tinta-suave">Casos del mismo contrato, matrícula o documento. Los PRG de un contrato terminan en una sola escritura: gestiónalos juntos.</p>
                  {rel.length > 0 && editable && !(tieneCoordinacion && modoApp === 'supervision') && <Link href={`/inmuebles/masiva?codigos=${[caso.codigo, ...rel.map((r) => r.codigo)].join(',')}`}><Boton v="secundario" icono="users">Gestionar los {rel.length + 1} casos juntos</Boton></Link>}
                  <div className="-mx-5"><TablaCasos comentariosInternos={modo === 'gpa'} casos={rel} columnas={['codigo', 'prg', 'matricula', 'locatario', 'estado', 'actividad', 'analista', 'alerta']} hrefCaso={modo === 'gpa' ? (c) => `/inmuebles/caso?id=${c.codigo}` : null} vacio={<Vacio titulo="Sin casos relacionados" />} /></div>
                </div>
              )}
            </div>
          </Tarjeta>
        </div>
        {conPanel && <div className="lg:sticky lg:top-20 lg:self-start"><PanelGestion caso={caso} key={`${caso.codigo}|${caso.actividadId}|${caso.gestiones.filter((g) => !g.automatica).length}`} preset={preset} onGuardado={() => { setGuardado(true); setPreset({ act: '', n: 0 }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} /></div>}
      </div>
      {modo === 'banco' && <p className="text-xs text-tinta-tenue">Vista de consulta para Bancolombia: no incluye comentarios internos de GPA. Responsable actual: {RESPONSABLE_NOMBRE[a.responsable]}.</p>}
    </div>
  );
}

function Cabecera({ caso, d, modo }: { caso: Caso; d: Derivados; modo: Modo }) {
  const { usuario, reasignar, actualizarDatos, usuarios, asignaciones, casos } = useDatos();
  const router = useRouter();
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
  const dato = (t: string, v: React.ReactNode, extra?: React.ReactNode) => (
    <div className="min-w-0"><div className="text-[11px] font-medium uppercase tracking-wide text-tinta-tenue">{t}</div><div className="mt-0.5 flex items-center gap-1.5 truncate text-sm font-medium text-tinta">{v}{extra}</div></div>
  );
  return (
    <Tarjeta cuerpo="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">Contrato {caso.contratos.join(' · ') || '—'}</h1>
            <Pildora className="bg-primario-suave text-primario">{prgActual(caso)}</Pildora>
            {prgsContrato > 1 && <Pildora className="bg-fondo text-tinta-suave" titulo="PRG activos del mismo contrato (se pueden gestionar juntos)">{prgsContrato} PRG en el contrato</Pildora>}
            <EtiquetaEstado e={caso.estado} />
            {d.alerta !== 'Sin alerta' && <EtiquetaAlerta a={d.alerta} />}
            <EtiquetaResponsable r={a.responsable} />
            {caso.validacionDatosContacto === 'SIN_VALIDACION_DATOS_CONTACTO' && <Pildora className="bg-amber-50 text-amber-900">Sin validación de datos de contacto</Pildora>}
            {caso.transferenciaTercero && <Pildora className="bg-violet-50 text-violet-800">Transferencia a tercero</Pildora>}
          </div>
          <p className="mt-1 text-sm text-tinta-suave">{caso.locatario} · {caso.tipoDocumento} {caso.documento}{modo === 'gpa' && <span className="ml-2 text-[11px] text-tinta-tenue">· Código interno {caso.codigo}</span>}</p>
          {caso.motivoEstado && (caso.estado === 'SUSPENDIDO' || caso.estado === 'DESISTIDO') && <p className="mt-1 text-xs text-ambar">Motivo: {caso.motivoEstado}</p>}
        </div>
        <div className="text-right">
          <div className="text-xs text-tinta-tenue">Etapa</div>
          <div className="text-sm font-semibold">{a.etapa}</div>
          <div className="mt-1 text-xs text-tinta-tenue">Actividad actual</div>
          <div className="text-sm font-medium">{a.nombre}</div>
          <div className="mt-1 text-xs text-tinta-suave"><span className="text-tinta-tenue">Tiempo en esta actividad:</span> {d.estacionado} días hábiles</div>
          <div className="mt-0.5 text-[11px] text-tinta-tenue">Etapa Bizagi: {etapaBizagi(caso.actividadId)}</div>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-borde-suave pt-4 md:grid-cols-3 xl:grid-cols-4">
        {dato('PRG actual', prgActual(caso), modo === 'gpa' && caso.prgs.length < 5 && <button onClick={() => setPrg('')} className="text-primario" title="Agregar PRG nuevo"><Icon n="plus" className="h-3.5 w-3.5" /></button>)}
        {dato('Matrícula', caso.matricula)}
        {dato('Inmueble', caso.tipoInmueble)}
        {dato('Descripción del inmueble', caso.descripcionInmueble)}
        {dato('Opción de compra', pesos(caso.opcionCompra))}
        {dato('Flujo de asignación', flujoDe(caso))}
        {dato('Tipo de contrato', caso.tipoContrato)}
        {dato('Ciudad', caso.municipio.split(',')[0])}
        {dato('Regional', caso.regional)}
        {dato('Asignación Bizagi', fmt(caso.fechaAsignacion))}
        {dato(modo === 'gpa' ? 'Caso en gestión de' : 'Gestión', modo === 'gpa' ? <>{nombreUsuario(caso.analistaId)} <span className="text-[11px] font-normal text-tinta-tenue">({rolDe(caso.analistaId)})</span></> : RESPONSABLE_NOMBRE[a.responsable], esCoord && <button onClick={() => { setNuevoAn(''); setMotivo(''); setReas(true); }} className="rounded px-1 text-xs font-medium text-primario hover:bg-primario-suave" title="Reasignar">Reasignar</button>)}
        {dato('Próxima gestión', fmt(d.proxima))}
      </div>
      <div className="mt-4 grid gap-3 border-t border-borde-suave pt-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0"><div className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-tinta-tenue">Contactos</div><TarjetaContactos caso={caso} compacta /></div>
        <AnsCaso caso={caso} d={d} />
      </div>
      {caso.prgs.length > 1 && <p className="mt-2 text-xs text-tinta-tenue">PRG anteriores: {caso.prgs.slice(0, -1).map((p) => `${p.prg} (${fmt(p.fecha)})`).join(' · ')}</p>}
      <Modal abierto={reas} onCerrar={() => setReas(false)} titulo={`Reasignar contrato ${caso.contratos[0] ?? caso.codigo}`} pie={<><Boton v="secundario" onClick={() => setReas(false)}>Cancelar</Boton><Boton disabled={!nuevoAn || !motivo.trim()} onClick={async () => { if (!(await reasignar(caso.codigo, nuevoAn, motivo.trim()))) return; setReas(false); avisar(porContrato && delContrato.length > 1 ? `Contrato ${clave} reasignado a ${nombreUsuario(nuevoAn)} (${delContrato.length} casos).` : `${caso.codigo} reasignado a ${nombreUsuario(nuevoAn)}.`); }}>Reasignar</Boton></>}>
        <div className="space-y-3">
          {porContrato ? (
            <div className="rounded-lg bg-fondo p-3 text-sm text-tinta-suave">
              Este caso está en la regla de <b className="text-tinta">reparto por contrato</b>: se reasigna el contrato <b className="text-tinta">{clave || 'sin número'}</b>{delContrato.length > 1 && <> y sus <b className="text-tinta">{delContrato.length} casos</b> ({delContrato.map((c) => prgActual(c)).join(', ')})</>}, para que un mismo contrato no quede repartido. La asignación queda guardada y no la cambia el reparto automático.
              {asig && <div className="mt-1 text-xs">Asignación actual: {nombreUsuario(asig.analistaId)} · {ORIGEN[asig.origen]} · {fmt(asig.fecha)}{asig.posicion ? ` · posición ${asig.posicion}` : ''}</div>}
            </div>
          ) : <p className="text-sm text-tinta-suave">La actividad actual ({a.nombre}) es del equipo <b>{a.grupo ?? '—'}</b>. La persona elegida prevalece sobre el reparto por carga mientras el caso esté en actividades de su equipo.</p>}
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
    </Tarjeta>
  );
}

function Etapas({ caso }: { caso: Caso }) {
  const a = ACT[caso.actividadId];
  const iActual = ETAPAS.indexOf(a.etapa);
  const fin = caso.actividadId === 'mutacion-finalizada';
  const entrada = (e: string) => caso.historial.find((t) => ACT[t.actividadId].etapa === e)?.entrada;
  return (
    <div className="grid grid-cols-5 gap-1.5">
      {ETAPAS.map((e, i) => {
        const hecho = i < iActual || fin, actual = i === iActual && !fin;
        return (
          <div key={e} className={cx('rounded-lg border px-3 py-2', actual ? 'border-primario bg-primario-suave' : hecho ? 'border-green-200 bg-green-50' : 'border-borde bg-white')}>
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide">
              <span className={cx('grid h-4 w-4 place-items-center rounded-full text-[10px] text-white', actual ? 'bg-primario' : hecho ? 'bg-green-600' : 'bg-slate-300')}>{hecho ? '✓' : i + 1}</span>
              <span className={cx('truncate', actual ? 'text-primario' : hecho ? 'text-green-800' : 'text-tinta-tenue')}>{ETAPA_CORTA[e]}</span>
            </div>
            <div className="mt-0.5 truncate text-[11px] text-tinta-tenue">{entrada(e) ? `desde ${fmtCorto(entrada(e))}` : 'pendiente'}</div>
          </div>
        );
      })}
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

/**
 * ANS contractual de 90 días calendario (protagonista de la ficha): días que lleva el caso desde la asignación hasta
 * hoy o hasta la radicación de la mutación.
 */
/** Plazo y proyección de la etapa actual según el Anexo Operativo; no reemplaza el ANS de 90 días. */
function ContadorEtapa({ caso, d }: { caso: Caso; d: Derivados }) {
  const { hoy: hoyIso, normasEtapa } = useDatos();
  if (!requiereSeguimiento(caso) || caso.actividadId === 'mutacion-finalizada') return null;
  const p = estadoEtapa(caso, hoyIso, normasEtapa);
  if (p.cerrada) return null;
  const est = p.nivel === 'ESTACIONADO', exc = p.nivel === 'EXCEDIDO';
  const pr = d.pronostico;
  return (
    <div className={cx('mt-3 rounded-lg border p-2.5 text-xs', est ? 'border-red-200 bg-red-50/60' : exc ? 'border-amber-200 bg-amber-50/60' : 'border-borde bg-white')}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2"><b>Etapa de {ETAPA_CORTA[p.etapa].toLowerCase()}</b><Pildora className={est ? 'bg-red-100 text-red-700' : exc ? 'bg-amber-100 text-amber-800' : 'bg-green-50 text-green-700'}>{NIVEL_ETAPA[p.nivel]}</Pildora></div>
      <div className={cx('mt-0.5 font-semibold tabular-nums', est ? 'text-rojo' : 'text-tinta')}>Día {p.lleva} de {p.total} hábiles{p.quedan < 0 ? ` · excedida ${-p.quedan}` : ` · quedan ${p.quedan}`}</div>
      <div className="mt-1.5 h-1.5 rounded-full bg-fondo"><div className="h-full rounded-full" style={{ width: `${Math.min(100, (p.lleva / p.total) * 100)}%`, background: est ? '#d03b3b' : exc ? '#eda100' : '#7d6645' }} /></div>
      <div className="mt-1.5 text-[11px] text-tinta-suave">{p.finProyectado ? <>Fin de etapa hacia el <b>{fmt(p.finProyectado)}</b></> : <>Ya superó el plazo y la media</>}{pr?.radicacionProbable && (!p.finProyectado || pr.radicacionProbable >= p.finProyectado) ? <> · radicación hacia el <b>{fmt(pr.radicacionProbable)}</b></> : null}{pr?.riesgo === 'alto' && <span className="font-medium text-rojo"> · riesgo alto</span>}</div>
      <details className="mt-1 text-[11px] text-tinta-suave"><summary className="cursor-pointer text-tinta-tenue">Ver detalle</summary>
        <ul className="mt-1 space-y-0.5">
          <li>{p.pasos.map((x) => `${x.t} ${x.dias}`).join(' · ')}{caso.transferenciaTercero && p.etapa === ETAPA_CONTACTO ? ' · más la respuesta del banco' : ''}</li>
          <li>Se estaciona después del día <b>{p.umbral}</b>{p.media != null ? ` (media de ${p.n} casos: ${p.media})` : ' (aún sin media: usa el plazo)'}.</li>
          {p.etapa === ETAPA_CONTACTO && p.gestiones > 0 && <li>{p.gestiones} {p.gestiones === 1 ? 'gestión' : 'gestiones'} de contacto sin documentos.</li>}
          <li>Tiempo total: <b>{p.diasTotales}</b> días hábiles{p.mediaTotal != null ? `; media al terminar esta etapa: ${p.mediaTotal}` : ''}{p.totalEstacionado ? ' (va por encima)' : ''}.</li>
        </ul>
      </details>
    </div>
  );
}

function AnsCaso({ caso, d }: { caso: Caso; d: Derivados }) {
  if (caso.estado === 'DESISTIDO') return null;
  const v = d.ans.diasCalendario;
  const cerrado = !!caso.hitos.solicitudMutacion;
  const tono = v > META_CONTRACTUAL ? 'rojo' : v >= TIEMPOS.riesgoAns ? 'ambar' : 'verde';
  return (
    <div className={cx('rounded-xl border p-3', tono === 'rojo' ? 'border-red-200 bg-red-50/60' : tono === 'ambar' ? 'border-amber-200 bg-amber-50/60' : 'border-borde bg-fondo/60')}>
      <div className="flex items-baseline justify-between gap-2"><span className="text-[11px] font-medium uppercase tracking-wide text-tinta-tenue">ANS contractual Bancolombia</span>
        <Pildora className={tono === 'rojo' ? 'bg-red-100 text-red-700' : tono === 'ambar' ? 'bg-amber-100 text-amber-800' : 'bg-green-50 text-green-700'}>{cerrado ? (v <= META_CONTRACTUAL ? 'Cumplió' : 'Cerró fuera') : tono === 'rojo' ? 'Vencido' : tono === 'ambar' ? 'En riesgo' : 'En tiempo'}</Pildora></div>
      <div className="mt-1 flex items-baseline gap-1.5"><span className={cx('text-3xl font-semibold tabular-nums', tono === 'rojo' ? 'text-rojo' : tono === 'ambar' ? 'text-amber-700' : 'text-tinta')}>{v}</span><span className="text-sm text-tinta-tenue">de {META_CONTRACTUAL} días calendario</span></div>
      <div className="mt-2 h-2 rounded-full bg-white"><div className="h-full rounded-full" style={{ width: `${Math.min(100, (v / META_CONTRACTUAL) * 100)}%`, background: tono === 'rojo' ? '#d03b3b' : tono === 'ambar' ? '#eda100' : '#0ca30c' }} /></div>
      <div className="mt-1.5 text-[11px] text-tinta-suave">{cerrado ? `Cerró al radicar la mutación el ${fmt(caso.hitos.solicitudMutacion)}.` : v > META_CONTRACTUAL ? `Lleva ${v - META_CONTRACTUAL} días por encima del ANS.` : `Quedan ${META_CONTRACTUAL - v} días; cierra al radicar la mutación catastral.`}</div>
      <ContadorEtapa caso={caso} d={d} />
    </div>
  );
}

/** Contactos del caso: locatario (todos sus contactos) y gerente comercial, con teléfono y correo copiables. */
export function TarjetaContactos({ caso, compacta = false }: { caso: Caso; compacta?: boolean }) {
  const ESTILO: Record<string, string> = { Locatario: 'bg-primario-suave text-primario', 'Contacto del locatario': 'bg-blue-50 text-blue-800', Adquiriente: 'bg-purple-50 text-purple-800', 'Comercial del banco': 'bg-amber-50 text-amber-800' };
  const persona = (k: string, nombre: string, rol: string, tel?: string, correo?: string) => (
    <div key={k} className="min-w-0 rounded-lg border border-borde-suave bg-fondo/60 px-3 py-2">
      <div className="flex items-center gap-1.5 text-sm font-medium"><span className="truncate">{nombre || '—'}</span><Copiar valor={nombre} /></div>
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
      <h4 className="mb-3 text-sm font-semibold">Recorrido del caso <span className="font-normal text-tinta-tenue">· etapas recorridas y siguiente paso (el detalle de cada gestión está en Trazabilidad)</span></h4>
      <ol className="relative ml-2 border-l-2 border-borde">
        {etapas.map((e, i) => {
          const actual = i === etapas.length - 1 && !fin;
          const dias = diasHabiles(e.desde, e.hasta ?? hoyIso);
          return (
            <li key={i} className="relative mb-4 ml-5">
              <span className={cx('absolute -left-[29px] top-0.5 grid h-4 w-4 place-items-center rounded-full text-[9px] font-bold text-white ring-4 ring-white', actual ? 'bg-primario' : 'bg-green-600')}>{actual ? '●' : '✓'}</span>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className={cx('text-sm', actual ? 'font-semibold text-primario' : 'font-medium')}>{ETAPA_CORTA[e.etapa] ?? e.etapa}</span>
                <span className="text-xs tabular-nums text-tinta-suave">{fmt(e.desde)}{actual ? ' → hoy' : e.hasta ? ` → ${fmt(e.hasta)}` : ''} · {dias} {dias === 1 ? 'día hábil' : 'días hábiles'}</span>
              </div>
              <div className="text-[11px] text-tinta-tenue">{e.acts.join(' → ')}</div>
              {(() => { const pl = planEtapa(caso, hoyIso, e.etapa); const dif = pl.lleva - pl.total; return <div className={cx('mt-1 inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium', dif > 0 ? 'bg-red-50 text-red-700' : actual && dif >= -1 ? 'bg-amber-50 text-amber-800' : 'bg-green-50 text-green-700')}>Plazo {pl.total} {pl.total === 1 ? 'día hábil' : 'días hábiles'} · {actual ? 'lleva' : 'duró'} {pl.lleva}{dif > 0 ? ` · excedido ${dif} ` + (dif === 1 ? 'día' : 'días') : actual ? ` · le quedan ${-dif}` : ' · a tiempo'}</div>; })()}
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

function Resumen({ caso, d }: { caso: Caso; d: Derivados }) {
  const t = d.tiempos;
  const { hoy: hoyIso, usuario } = useDatos();
  const susp = periodosSuspension(caso, hoyIso);
  const hitos = HITOS.map(([k, n]) => ({ n, f: k === 'asignacion' ? caso.fechaAsignacion : caso.hitos[k] })).filter((h) => h.f);
  const barra = (v: number, meta: number, unidad: string, titulo: string, sub: string) => {
    const ok = v <= meta;
    return (
      <div className="rounded-lg border border-borde p-3">
        <div className="flex items-baseline justify-between"><span className="text-xs font-medium text-tinta-suave">{titulo}</span><Pildora className={ok ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}>{ok ? (caso.hitos.solicitudMutacion ? 'Cumplió' : 'En tiempo') : 'Fuera de meta'}</Pildora></div>
        <div className="mt-1 text-2xl font-semibold tabular-nums">{v}<span className="ml-1 text-sm font-normal text-tinta-tenue">/ {meta} {unidad}</span></div>
        <div className="mt-2 h-1.5 rounded-full bg-fondo"><div className="h-full rounded-full" style={{ width: `${Math.min(100, (v / meta) * 100)}%`, background: ok ? '#0ca30c' : '#d03b3b' }} /></div>
        <div className="mt-1.5 text-[11px] text-tinta-tenue">{sub}</div>
      </div>
    );
  };
  return (
    <div className="space-y-6">
      <Recorrido caso={caso} d={d} />
      {caso.estado !== 'DESISTIDO' && usuario?.rol === 'COORDINADOR' && (
        <div className="grid gap-3 md:grid-cols-2">
          {barra(t.GPA, META_GPA, 'días hábiles', 'Desempeño operativo GPA', 'Solo el tiempo atribuible a GPA (excluye cliente, banco, notaría y registro). Visible para coordinación.')}
        </div>
      )}
      <SeguimientoMutacion caso={caso} />
      {susp.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
          <div className="font-medium">Tiempo en suspendido: {susp.reduce((s, p) => s + p.dias, 0)} días calendario</div>
          <ul className="mt-1 text-xs text-tinta-suave">{susp.map((p, i) => <li key={i}>Del {fmt(p.desde)} {p.hasta ? `al ${fmt(p.hasta)}` : 'a hoy (sigue suspendido)'} · {p.dias} días</li>)}</ul>
          <div className="mt-1 text-[11px] text-tinta-tenue">El caso sigue generando alertas mientras está suspendido y estos días cuentan dentro del ANS.</div>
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
            {hitos.map((h) => <li key={h.n} className="flex justify-between gap-3 border-b border-borde-suave py-1.5 text-sm"><span className="text-tinta-suave">{h.n}</span><span className="tabular-nums font-medium">{fmt(h.f)}</span></li>)}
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
        <div className="mt-1 text-2xl font-semibold tabular-nums">{dias}<span className="ml-1 text-sm font-normal text-tinta-tenue">/ {TIEMPOS.ansRadicacion} días hábiles desde el buen registro ({fmt(desde)})</span></div>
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
      <div className="mt-1 text-2xl font-semibold tabular-nums">{dias}<span className="ml-1 text-sm font-normal text-tinta-tenue">/ {TIEMPOS.mutacion} días {TIEMPOS.unidadMutacion} con catastro {fin ? `(finalizada el ${fmt(fin)})` : 'a hoy'}</span></div>
      <div className="mt-2 h-1.5 rounded-full bg-white"><div className="h-full rounded-full" style={{ width: `${Math.min(100, (dias / TIEMPOS.mutacion) * 100)}%`, background: tono === 'rojo' ? '#d03b3b' : tono === 'ambar' ? '#eda100' : '#0ca30c' }} /></div>
      <p className="mt-1.5 text-[11px] text-tinta-tenue">Se mide aparte: el ANS del banco cerró al radicar y este tiempo no suma.</p>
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

/** Comunicaciones del caso: correo al locatario y solicitudes dirigidas al banco. */
type EnvioCorreo = { id: number; gestionClave: string | null; plantilla: string | null; para: string[]; estado: string; error: string | null; enviadoEn: string | null };
const ESTADO_ENVIO: Record<string, { t: string; c: string }> = {
  EN_COLA: { t: 'En cola', c: 'bg-slate-100 text-slate-600' },
  ENVIADO: { t: 'Enviado', c: 'bg-green-50 text-green-700' },
  REBOTADO: { t: 'Rebotó', c: 'bg-red-50 text-red-700' },
  ERROR: { t: 'No salió', c: 'bg-red-50 text-red-700' },
  NO_ENVIADO_ENSAYO: { t: 'Ensayo: no enviado', c: 'bg-amber-50 text-amber-800' },
};

function Notificaciones({ caso }: { caso: Caso }) {
  const msgs = [...caso.gestiones].filter((g) => g.notificacion || g.avisoBanco).sort((a, b) => b.fecha.localeCompare(a.fecha));
  // Estado real de cada correo (cola de envío y rebotes de SendGrid)
  const [envios, setEnvios] = useState<EnvioCorreo[]>([]);
  useEffect(() => { let vivo = true; void api<EnvioCorreo[]>(`/casos/${encodeURIComponent(caso.codigo)}/notificaciones`).then((r) => { if (vivo) setEnvios(r); }).catch(() => undefined); return () => { vivo = false; }; }, [caso.codigo, caso.gestiones.length]);
  if (!msgs.length) return <Vacio titulo="Aún no hay comunicaciones registradas" icono="mail" />;
  return (
    <div className="space-y-3">
      <p className="text-xs text-tinta-suave">{msgs.length} {msgs.length === 1 ? 'comunicación registrada' : 'comunicaciones registradas'}</p>
      <ol className="space-y-2">{msgs.map((g) => (
        <li key={g.id} className="rounded-lg border border-borde-suave p-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-tinta-tenue">{fmtHora(g.fecha)} · {g.origen === 'SISTEMA' || g.usuarioId === 'sistema' ? 'Plataforma' : nombreUsuario(g.usuarioId)}
            {envios.filter((e) => e.gestionClave === g.id).map((e) => <Pildora key={e.id} className={ESTADO_ENVIO[e.estado]?.c ?? 'bg-slate-100 text-slate-600'}>{ESTADO_ENVIO[e.estado]?.t ?? e.estado}</Pildora>)}
          </div>
          {envios.filter((e) => e.gestionClave === g.id && e.error).map((e) => <div key={e.id} className="mt-0.5 text-[11px] text-red-700">{e.error}</div>)}
          {g.avisoBanco && <AvisoBanco g={g} />}{g.notificacion && <EtiquetaMensaje g={g} />}
        </li>
      ))}</ol>
    </div>
  );
}

function Trazabilidad({ caso, modo }: { caso: Caso; modo: Modo }) {
  const [f, setF] = useState<'todas' | 'actividad' | 'portal' | 'mensajes'>('todas');
  // Siempre en secuencia de fecha y hora (lo más reciente arriba).
  const lista = [...caso.gestiones].sort((a, b) => b.fecha.localeCompare(a.fecha)).filter((g) => (modo === 'gpa' || !g.interno) && (f === 'todas' || (f === 'actividad' ? g.actividadNueva || g.estadoNuevo : f === 'mensajes' ? !!g.notificacion || !!g.avisoBanco : g.origen === 'PORTAL')));
  return (
    <div>
      <div className="mb-4 flex gap-1 text-xs">
        {(['todas', 'actividad', 'mensajes', 'portal'] as const).map((x) => <button key={x} onClick={() => setF(x)} className={cx('rounded-full px-3 py-1 font-medium', f === x ? 'bg-primario text-white' : 'bg-fondo text-tinta-suave')}>{x === 'todas' ? 'Todas' : x === 'actividad' ? 'Cambios de actividad' : x === 'mensajes' ? 'Notificaciones' : 'Desde el portal'}</button>)}
      </div>
      <ol className="relative ml-2 border-l border-borde">
        {lista.map((g) => (
          <li key={g.id} className="mb-4 ml-5">
            <span className={cx('absolute -left-[7px] mt-1.5 h-3 w-3 rounded-full ring-4 ring-white', g.actividadNueva ? 'bg-primario' : g.estadoNuevo ? 'bg-ambar' : g.origen === 'PORTAL' ? 'bg-dorado' : 'bg-slate-300')} />
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-tinta-tenue">
              <span className="font-medium text-tinta-suave">{fmtHora(g.fecha)}</span>·<span>{g.origen === 'SISTEMA' || g.usuarioId === 'sistema' ? 'Plataforma' : nombreUsuario(g.usuarioId)}</span>
              {g.creacion && <Pildora className={g.creacion === 'MASIVO' ? 'bg-sky-50 text-sky-800' : 'bg-fondo text-tinta-suave'}>{g.creacion === 'MASIVO' ? 'Cargue masivo' : 'Creación individual'} · creado por {nombreUsuario(g.usuarioId)}</Pildora>}
              {g.lote && <Pildora className="bg-violet-50 text-violet-700">Gestión masiva</Pildora>}
              {g.clasificadaSola && <Pildora className="bg-sky-50 text-sky-800">Clasificación automática</Pildora>}
              {g.interno && <Pildora className="bg-slate-100 text-slate-600">Interno</Pildora>}
            </div>
            {g.actividadNueva && <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">{g.actividadAnterior && <><span className="text-tinta-suave line-through decoration-slate-300">{actividadNombre(g.actividadAnterior)}</span><Icon n="arrow" className="h-3 w-3 text-tinta-tenue" /></>}<b className="text-primario">{actividadNombre(g.actividadNueva)}</b></div>}
            {g.estadoNuevo && <div className="mt-1 text-xs font-semibold text-ambar">Estado: {g.estadoNuevo}</div>}
            {g.notificacion && <EtiquetaMensaje g={g} />}
            {g.avisoBanco && <AvisoBanco g={g} />}
            {g.contacto && <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs"><Pildora className="bg-sky-50 text-sky-800">Tipificación de llamada</Pildora><b className="text-tinta">{etiquetaResultadoContacto(g.contacto.resultado)}</b><span className="text-tinta-tenue">· Intento {g.contacto.intento}{g.contacto.franja ? ` · ${g.contacto.franja}` : ''}{g.contacto.fechaCompromiso ? ` · Fecha acordada ${fmt(g.contacto.fechaCompromiso)}` : ''}</span></div>}
            {!(g.origen === 'SISTEMA' && (g.notificacion || g.avisoBanco)) && <p className="mt-1 text-sm text-tinta">{g.comentario}</p>}
            {(g.proximaGestion || g.fechaBizagi) && <p className="mt-0.5 text-xs text-tinta-tenue">{[g.fechaBizagi && `Fecha Bizagi: ${fmt(g.fechaBizagi)}`, g.proximaGestion && `Próxima: ${fmt(g.proximaGestion)}`].filter(Boolean).join(' · ')}</p>}
          </li>
        ))}
      </ol>
      {!lista.length && <Vacio titulo="Sin registros con este filtro" />}
    </div>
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
      <p className="text-[11px] text-tinta-tenue">Máximo {MAX_DIAS_AGENDA} días, solo días hábiles. Esa fecha reemplaza la próxima gestión automática.</p>
    </div>
  );
  if (cerrado && usuario?.rol !== 'COORDINADOR') return <Tarjeta titulo="Registrar gestión"><p className="text-sm text-tinta-suave">El caso está cerrado ({caso.estado === 'DESISTIDO' ? 'desistido' : 'mutación finalizada'}).</p></Tarjeta>;
  const formulario = (
    <Tarjeta titulo={guiada ? 'Otra gestión' : 'Registrar gestión'}>
      <div className="space-y-3">
        {caso.revisionFechas?.some((d) => !d.resolucion) && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">Este caso tiene <b>{caso.revisionFechas.filter((d) => !d.resolucion).length} fecha(s) del cargue por aprobar en coordinación</b>: {caso.revisionFechas.filter((d) => !d.resolucion).map((d) => d.etiqueta.replace(/ \(columna.*$/, '')).join(', ')}.</div>}
        {caso.notificarBancoPendiente && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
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
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-fondo px-3 py-2">
            <p className="min-w-0 flex-1 text-xs text-tinta-suave"><b className="text-tinta">La plataforma mueve la actividad</b> según lo que registres.{manuales.sugeridas[0] && <> Lo que suele seguir: {ACT[manuales.sugeridas[0]].nombre}.</>}</p>
            <Boton v="secundario" className="h-8 px-3 text-xs" onClick={() => setManual(true)}>Marcación manual</Boton>
          </div>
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
            <label className={cx('flex cursor-pointer items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-sm', soporte ? 'border-primario text-tinta' : 'border-borde text-tinta-tenue')}><Icon n="upload" className="h-4 w-4 shrink-0" /><span className="truncate">{soporte ? `${soporte.name} (${Math.round(soporte.size / 1024)} KB)` : 'Adjuntar el soporte del radicado (PDF, JPG o PNG) · obligatorio'}</span><input type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" onChange={(e) => setSoporte(e.target.files?.[0] ?? null)} /></label>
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
            ) : !agendar && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={registrarLlamada} onChange={(e) => setRegistrarLlamada(e.target.checked)} />Registré una llamada</label>}
            {registraLlamada && <>
              <Campo etiqueta="Resultado de la llamada" req><Selector value={resultadoLlamada} onChange={(e) => setResultadoLlamada(e.target.value as ResultadoContacto | '')}><option value="">Selecciona el resultado</option>{['Contacto logrado', 'Sin contacto', 'Dato por actualizar'].map((grupo) => <optgroup key={grupo} label={grupo}>{RESULTADOS_CONTACTO.filter((r) => r.grupo === grupo).map((r) => <option key={r.id} value={r.id}>{r.etiqueta}</option>)}</optgroup>)}</Selector></Campo>
              {requiereFechaCompromiso && <Campo etiqueta={resultadoLlamada === 'PIDE_RELLAMADA' ? 'Fecha solicitada para volver a llamar' : resultadoLlamada === 'SOLICITA_PLAZO_MAYOR_5' ? '¿Hasta qué fecha pide plazo?' : 'Fecha de compromiso de documentos'} req><Entrada type="date" min={hoy} value={fechaCompromiso} onChange={(e) => setFechaCompromiso(e.target.value)} /></Campo>}
              {clasif?.texto && <p className="rounded-md bg-primario-suave/50 p-2 text-xs text-tinta"><b>Al guardar:</b> {clasif.texto}</p>}
            </>}
            {puedeEscalar && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={escalado} onChange={(e) => setEscalado(e.target.checked)} />Escalé al banco</label>}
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
          <div className="rounded-lg border border-borde p-2.5 text-sm">
            <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" checked={notificar} onChange={(e) => setNotificarManual(e.target.checked)} /><span className="min-w-0 flex-1"><b className="font-medium">{act ? `Enviar Plantilla ${plantilla}` : `Enviar recordatorio · Plantilla ${plantilla}`}</b></span><button type="button" onClick={(e) => { e.preventDefault(); setVerCorreo(!verCorreo); }} className="shrink-0 text-xs font-medium text-primario hover:underline">{verCorreo ? 'Ocultar' : 'Ver el correo'}</button></label>
            {verCorreo && <div className="mt-2"><VistaCorreo correo={correo} caso={caso} /></div>}
          </div>
        )}
        <div>
          {autoTexto && <div className="mb-2 rounded-lg bg-fondo p-2.5 text-xs"><div className="mb-0.5 font-semibold text-tinta-suave">Quedará en la trazabilidad{objetivos.length > 1 ? ` de los ${objetivos.length} PRG` : ''}:</div><div className="text-tinta">{autoTexto}</div></div>}
          <Campo etiqueta={autoTexto ? 'Agregar un comentario (opcional)' : 'Comentario de la gestión'} req={!autoTexto}><Area ref={refComentario} value={comentario} onChange={(e) => setComentario(e.target.value)} placeholder="Ej.: Enviará los paz y salvos el viernes." /></Campo>
        </div>
        <details open={masOpc} onToggle={(e) => setMasOpc(e.currentTarget.open)} className="rounded-lg border border-borde text-sm">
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
        <Boton className="w-full" icono="check" disabled={!!pendiente} onClick={guardar}>{objetivos.length > 1 ? `Guardar en los ${objetivos.length} PRG` : 'Guardar gestión'}</Boton>
        {pendiente && <p className="text-center text-[11px] text-ambar">{pendiente}</p>}
      </div>
    </Tarjeta>
  );
  if (!guiada) return formulario;
  return (
    <div className="space-y-3">
      <PanelGuiado caso={caso} onGuardado={onGuardado} />
      <details open={preset.n > 0 || undefined} className="rounded-xl border border-borde bg-white">
        <summary className="cursor-pointer px-4 py-2.5 text-xs font-medium text-tinta-suave">Otra gestión: comentario, marcación manual, estado del caso</summary>
        <div className="p-2">{formulario}</div>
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

'use client';
import { TIEMPOS } from '@/lib/inmuebles/dominio/parametros';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import type React from 'react';
import { CalendarioGestiones } from './calendario';
import { MutacionesCatastro } from './catastro';
import { ColaTrabajo } from './cola';
import { puedeRevisar, TIPOS_DOCUMENTO, ultimoDoc } from '@/lib/inmuebles/dominio/documentos';
import { enCola, esNuevoAsignado, ordenGestion } from '@/lib/inmuebles/dominio/prioridad';
import { Boton, cx, DatoContacto, Icon, miles, Pestanas, QuitarFiltros, Selector, Tarjeta, Vacio } from './ui';
import { ACT, ACTIVIDADES, ETAPA_CORTA, ETAPAS } from '@/lib/inmuebles/dominio/actividades';
import { estadoEtapa } from '@/lib/inmuebles/dominio/plazos';
import type { Diagnostico } from '@/lib/inmuebles/dominio/prioridad';
import type { Caso } from '@/lib/inmuebles/dominio/tipos';
import { ahora, aDia, esHabil, fmtCorto, fmtLargo } from '@/lib/inmuebles/dominio/calendario';
import { proximaGestion, requiereSeguimiento } from '@/lib/inmuebles/dominio/indicadores';
import { logroDe, metaDe, METRICA, sugerirMeta } from '@/lib/inmuebles/dominio/metas';
import { nombreUsuario, useDatos } from '@/components/inmuebles/store';
import { CalendarioAgendaLlamadas } from './calendario-llamadas';

/* Vista personal (Mi tablero). La vista de supervisión está en components/supervision.tsx. */
const saludo = () => { const h = Number(ahora().slice(11, 13)); return h < 12 ? 'Buenos días' : h < 18 ? 'Buenas tardes' : 'Buenas noches'; };
export const pl =(n: number, s: string, p = s + 's') => `${miles(n)} ${n === 1 ? s : p}`;

/** Casos de la persona agrupados por etapa y desglosados por actividad (con vencidos). */
export function MisActividades({ casos, diag, qs = '' }: { casos: Caso[]; diag: Map<string, Diagnostico>; qs?: string }) {
  const etapas = ETAPAS.filter((e) => casos.some((c) => ACT[c.actividadId].etapa === e));
  if (!etapas.length) return <p className="text-xs text-tinta-suave">Sin casos activos.</p>;
  return <div className="space-y-4">{etapas.map((e) => {
    const deEtapa = casos.filter((c) => ACT[c.actividadId].etapa === e);
    const filas = ACTIVIDADES.filter((a) => a.etapa === e).map((a) => {
      const l = deEtapa.filter((c) => c.actividadId === a.id);
      return { a, n: l.length, v: l.filter((c) => diag.get(c.codigo)?.nivel === 'vencido').length };
    }).filter((f) => f.n);
    const max = Math.max(...filas.map((f) => f.n));
    return <div key={e}>
      <div className="mb-1.5 flex justify-between text-xs font-semibold uppercase tracking-wide text-tinta-suave"><span>{e}</span><span className="tabular-nums">{deEtapa.length}</span></div>
      <ul className="space-y-1">{filas.map((f) => <li key={f.a.id}>
        <Link href={`/inmuebles/casos?actividad=${f.a.id}${qs}`} className="group block rounded-md px-1 py-0.5 hover:bg-fondo">
          <div className="flex items-baseline justify-between gap-2 text-[13px]"><span className="truncate group-hover:text-primario">{f.a.nombre}</span><span className="shrink-0 tabular-nums font-medium">{f.n}{f.v > 0 && <span className="ml-1 text-[11px] font-normal text-rojo">· {f.v} venc.</span>}</span></div>
          <div className="mt-0.5 flex h-1.5 overflow-hidden rounded-full bg-fondo"><div className="h-full bg-rojo" style={{ width: `${(f.v / max) * 100}%` }} /><div className="h-full bg-primario" style={{ width: `${((f.n - f.v) / max) * 100}%` }} /></div>
        </Link>
      </li>)}</ul>
    </div>;
  })}</div>;
}

/** Plazo, umbral de estacionado y proyección de cada etapa con casos de la persona. */
export function PlazosEtapas({ casos, qs }: { casos: Caso[]; qs: string }) {
  const { hoy, normasEtapa, derivados } = useDatos();
  const filas = ETAPAS.map((e) => {
    const l = casos.filter((c) => ACT[c.actividadId].etapa === e && c.actividadId !== 'mutacion-finalizada').map((c) => ({ c, s: estadoEtapa(c, hoy, normasEtapa) })).filter((x) => !x.s.cerrada);
    const fechas = l.map((x) => derivados.get(x.c.codigo)?.pronostico?.radicacionProbable).filter((f): f is string => !!f).sort();
    return { e, l, plazo: l.length ? Math.max(...l.map((x) => x.s.total)) : 0, umbral: l.length ? Math.max(...l.map((x) => x.s.umbral)) : 0, media: normasEtapa[e]?.media ?? null, ok: l.filter((x) => x.s.nivel === 'EN_PLAZO').length, exc: l.filter((x) => x.s.nivel === 'EXCEDIDO').length, est: l.filter((x) => x.s.nivel === 'ESTACIONADO').length, porActividad: Object.entries(l.filter((x) => x.s.nivel === 'ESTACIONADO').reduce<Record<string, number>>((m, x) => { const n = ACT[x.c.actividadId].nombre; m[n] = (m[n] ?? 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]), rad: fechas[Math.floor(fechas.length / 2)], riesgo: l.filter((x) => derivados.get(x.c.codigo)?.pronostico?.riesgo === 'alto').length };
  }).filter((f) => f.l.length);
  if (!filas.length) return null;
  const totEst = filas.reduce((s, f) => s + f.est, 0), totExc = filas.reduce((s, f) => s + f.exc, 0);
  return <details className="rounded-xl border border-borde bg-white"><summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Plazos y proyección por etapa <span className="ml-2 text-xs font-normal text-tinta-suave"><span className={totEst ? 'font-semibold text-rojo' : ''}>{totEst} estacionados</span> · {totExc} excedidos</span></summary>
    <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-xs">
      <thead><tr className="border-b border-borde bg-fondo text-left text-[11px] uppercase tracking-wide text-tinta-suave"><th className="px-4 py-2 font-medium">Etapa</th><th className="px-2 py-2 text-right font-medium">Casos</th><th className="px-2 py-2 text-right font-medium">Plazo</th><th className="px-2 py-2 text-right font-medium">Estacionado desde</th><th className="px-2 py-2 text-right font-medium">En plazo</th><th className="px-2 py-2 text-right font-medium">Excedidos</th><th className="px-2 py-2 text-right font-medium">Estacionados</th><th className="px-4 py-2 font-medium">Proyección de radicación</th></tr></thead>
      <tbody>{filas.map((f) => <tr key={f.e} className="border-b border-borde-suave last:border-0">
        <td className="px-4 py-2 font-medium"><Link href={`/inmuebles/casos?etapa=${encodeURIComponent(f.e)}${qs}`} className="hover:text-primario hover:underline">{ETAPA_CORTA[f.e]}</Link></td>
        <td className="px-2 py-2 text-right tabular-nums">{f.l.length}</td>
        <td className="px-2 py-2 text-right tabular-nums">{f.plazo} d</td>
        <td className="px-2 py-2 text-right tabular-nums" title={f.media != null ? `Media real de la etapa: ${f.media} días hábiles` : undefined}>día {f.umbral + 1}</td>
        <td className="px-2 py-2 text-right tabular-nums">{f.ok}</td>
        <td className={cx('px-2 py-2 text-right tabular-nums', f.exc > 0 && 'font-medium text-amber-700')}>{f.exc}</td>
        <td className={cx('px-2 py-2 text-right tabular-nums', f.est > 0 && 'font-semibold text-rojo')}>{f.est}{f.porActividad.map(([n, k]) => <span key={n} className="block text-[10px] font-normal text-tinta-tenue">{n}: {k}</span>)}</td>
        <td className="px-4 py-2 text-xs text-tinta-suave">{f.rad ? <>Hacia el <b className="text-tinta">{fmtCorto(f.rad)}</b> (caso típico)</> : '—'}{f.riesgo > 0 && <span className="text-rojo"> · {f.riesgo} en riesgo de ANS</span>}</td>
      </tr>)}</tbody>
    </table></div>
    <p className="border-t border-borde-suave px-4 py-2 text-[11px] text-tinta-tenue">Plazo del Anexo Operativo en días hábiles. Un caso queda estacionado cuando supera el tiempo de la etapa; registro, desde {TIEMPOS.estacionadoRegistro} días hábiles.</p>
  </details>;
}

type FiltroEstado = '' | 'EN TRÁMITE' | 'SUSPENDIDO';
/** Cifra del saludo: fondo translúcido sobre el degradado. */
const CifraSaludo = ({ n, t, tono, href }: { n: React.ReactNode; t: string; tono?: 'rojo' | 'ambar'; href?: string }) => {
  const cuerpo = <>
    <div className="flex items-center gap-1.5 text-xs font-medium text-white/80">{tono && <span className={cx('h-2 w-2 rounded-full', tono === 'rojo' ? 'bg-red-400' : 'bg-amber-300')} />}{t}</div>
    <div className="mt-0.5 text-2xl font-semibold tabular-nums">{n}</div>
  </>;
  const clase = 'rounded-xl bg-white/15 px-4 py-2.5 ring-1 ring-white/20 backdrop-blur-sm';
  return href ? <Link href={href} className={cx(clase, 'transition hover:bg-white/25')}>{cuerpo}</Link> : <div className={clase}>{cuerpo}</div>;
};

type VistaDia = 'nuevos' | 'cola' | 'llamadas' | 'calendario';

/**
 * «Mi día» de cada persona. Rediseño del 2026-11-17 (decisión del usuario: menos carga visual): saludo con cuatro
 * cifras, una sola tarjeta de trabajo con pestañas (nuevos, por gestionar, llamadas, calendario) y una columna con
 * los casos por actividad. Los plazos por etapa pasaron a «Mis indicadores»; la agenda de llamadas es una pestaña.
 */
export function MiDia() {
  const { casos, usuario, cola: colaMia, diag, gestionesHoy, hoy, cubiertosPor, ausenciasVigentes, esContingencia, metas, usuarios, tieneCoordinacion } = useDatos();
  const [reloj, setReloj] = useState(ahora());
  useEffect(() => { const id = window.setInterval(() => setReloj(ahora()), 30_000); return () => window.clearInterval(id); }, []);
  const [fechaReloj, hhmm] = reloj.split('T');
  const [hhReloj, mmReloj] = hhmm.split(':').map(Number);
  const reloj12 = `${hhReloj % 12 || 12}:${String(mmReloj).padStart(2, '0')} ${hhReloj < 12 ? 'a. m.' : 'p. m.'}`;
  const diaSemana = new Date(`${fechaReloj}T12:00:00Z`).getUTCDay();
  const horario = usuario?.horario;
  const trabajaHoy = horario ? horario.dias.includes(diaSemana) : esHabil(fechaReloj);
  const horaCierre = horario?.salida ?? (diaSemana === 5 ? '16:00' : '17:00');
  const minutosRestantes = Number(horaCierre.slice(0, 2)) * 60 + Number(horaCierre.slice(3, 5)) - (hhReloj * 60 + mmReloj);
  const horasRestantes = Math.floor(Math.max(0, minutosRestantes) / 60);
  const tiempoRestante = !trabajaHoy ? 'Sin jornada programada' : minutosRestantes <= 0 ? 'Jornada finalizada' : `${horasRestantes ? `${horasRestantes} h ` : ''}${Math.max(0, minutosRestantes) % 60} min para el cierre`;
  const [estado, setEstado] = useState<FiltroEstado>('');
  const [actFiltro, setActFiltro] = useState('');
  const [mostrarCalendarioLlamadas, setMostrarCalendarioLlamadas] = useState(false);
  const [conting, setConting] = useState(false);
  const cubiertos = cubiertosPor(usuario?.id);
  const propios = useMemo(() => casos.filter((c) => (c.analistaId === usuario?.id || cubiertos.includes(c.analistaId ?? '')) && requiereSeguimiento(c)), [casos, usuario, cubiertos.join()]);
  const deCompaneras = useMemo(() => usuario?.grupo === 'CONTACTO' ? casos.filter((c) => esContingencia(c) && requiereSeguimiento(c)) : [], [casos, usuario, esContingencia]);
  const todos = conting ? [...propios, ...deCompaneras] : propios;
  const colaTodos = conting ? ordenGestion([...colaMia, ...deCompaneras.filter((c) => enCola(diag.get(c.codigo)!))], diag).flatMap((g) => g.casos) : colaMia;
  const pasaEstado = (c: Caso) => !estado || c.estado === estado || (estado === 'EN TRÁMITE' && c.estado === 'FINALIZADO');
  const pasa = (c: Caso) => pasaEstado(c) && (!actFiltro || c.actividadId === actFiltro);
  const mios = todos.filter(pasa);
  const cola = colaTodos.filter(pasa);
  const separarNuevos = ['CONTACTO', 'JURIDICO', 'ESCRITURACION', 'CATASTRO'].includes(usuario?.grupo ?? '');
  const nuevosAsignados = useMemo(() => !separarNuevos ? [] : mios.filter((c) => ['CONTACTO', 'JURIDICO', 'ESCRITURACION', 'CATASTRO'].includes(ACT[c.actividadId].grupo ?? '') && esNuevoAsignado(c, usuario?.id ?? '')), [mios, usuario, separarNuevos]);
  const conteo = { '': todos.length, 'EN TRÁMITE': todos.filter((c) => c.estado !== 'SUSPENDIDO').length, SUSPENDIDO: todos.filter((c) => c.estado === 'SUSPENDIDO').length };
  const actsMias = ACTIVIDADES.filter((a) => todos.some((c) => c.actividadId === a.id && pasaEstado(c)));
  const idsNuevos = new Set(nuevosAsignados.map((c) => c.codigo));
  const porGestionar = cola.filter((c) => !idsNuevos.has(c.codigo));
  const pendientesUnicos = [...new Map([...nuevosAsignados, ...cola].map((c) => [c.codigo, c])).values()];
  const prioridadInicial = nuevosAsignados[0] ?? cola[0];
  // Las cifras cuentan contratos, como la cola (los PRG de un contrato se gestionan juntos)
  const contratos = (l: Caso[]) => new Set(l.map((c) => c.contratos[0] || c.codigo)).size;
  const pVenc = contratos(porGestionar.filter((c) => diag.get(c.codigo)!.nivel === 'vencido'));
  const pHoy = contratos(porGestionar.filter((c) => diag.get(c.codigo)!.nivel === 'hoy'));
  const qs = estado ? `&estado=${estado}` : '';
  const metrica = usuario?.grupo ? METRICA[usuario.grupo] : null;
  const mesActual = hoy.slice(0, 7);
  const metaActual = usuario?.grupo ? (metaDe(metas, usuario.id, mesActual)?.valor ?? sugerirMeta(casos, usuario, usuarios, mesActual).sugerida) : 0;
  const logroActual = usuario?.grupo ? new Set(casos.filter((c) => logroDe(c, usuario)?.startsWith(mesActual)).map((c) => c.contratos[0] ?? c.codigo)).size : 0;
  const verContacto = usuario?.grupo === 'CONTACTO';
  const docsRevisar = useMemo(() => {
    if (!TIPOS_DOCUMENTO.some((t) => puedeRevisar(t, usuario))) return null;
    let total = 0;
    const vistos = new Set<string>(); // El documento es del contrato: se cuenta una vez aunque tenga varios PRG.
    for (const c of casos) if (requiereSeguimiento(c)) for (const t of TIPOS_DOCUMENTO) {
      const d = ultimoDoc(c, t.id);
      if (!d || d.estado !== 'POR REVISAR' || !puedeRevisar(t, usuario)) continue;
      const clave = `${c.contratos[0] ?? c.codigo}|${t.id}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      total++;
    }
    return total;
  }, [casos, usuario]);
  const [filtroCola, setFiltroCola] = useState('');

  // Agenda de llamadas del equipo de contacto (una llamada por contrato)
  const llamadas = useMemo(() => {
    if (!verContacto) return [];
    return mios.filter((c) => ACT[c.actividadId].grupo === 'CONTACTO').map((c) => {
      const tramo = [...c.historial].reverse().find((t) => t.actividadId === c.actividadId && !t.salida);
      const base = tramo?.entrada ?? c.fechaCreacion ?? c.fechaAsignacion;
      const primera = c.actividadId === 'contacto-inicial' && !c.gestiones.some((g) => g.contacto && (g.fechaReal ?? g.fecha.slice(0, 10)) >= base);
      const fecha = c.llamadaAgendada?.fecha ?? (primera ? base : proximaGestion(c));
      if (!fecha) return null;
      return { c, fecha, franja: c.llamadaAgendada?.franja ?? (primera ? 'Durante la jornada' : 'Llamar según franja sugerida'), nota: c.llamadaAgendada?.nota ?? (primera ? 'Confirmar recepción del correo y explicar los documentos' : 'Revisar seguimiento y llamar al locatario'), tipo: c.llamadaAgendada?.tipo === 'PRIMER_CONTACTO' || primera ? 'Llamada inicial' : c.llamadaAgendada?.tipo === 'REINTENTO' ? 'Reintento' : c.llamadaAgendada?.tipo === 'CLIENTE_SOLICITO' ? 'A pedido del locatario' : 'Seguimiento' };
    }).filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => aDia(a.fecha) - aDia(b.fecha));
  }, [mios, verContacto]);
  const llamadasUnicas = llamadas.filter((x, i) => llamadas.findIndex((y) => (y.c.contratos[0] ?? y.c.codigo) === (x.c.contratos[0] ?? x.c.codigo)) === i);

  const [vistaElegida, setVista] = useState<VistaDia | null>(null);
  const vista: VistaDia = vistaElegida ?? (nuevosAsignados.length ? 'nuevos' : 'cola');
  const pestanas: { id: VistaDia; t: string; n?: number; icono: string }[] = [
    ...(separarNuevos ? [{ id: 'nuevos' as const, t: 'Nuevos', n: contratos(nuevosAsignados), icono: 'plus' }] : []),
    { id: 'cola', t: 'Por gestionar', n: contratos(separarNuevos ? porGestionar : cola), icono: 'bolt' },
    ...(verContacto ? [{ id: 'llamadas' as const, t: 'Llamadas', n: llamadasUnicas.length, icono: 'phone' }] : []),
    { id: 'calendario', t: 'Calendario', icono: 'calendar' },
  ];
  const hayFiltros = !!(estado || actFiltro || filtroCola);
  const filtros = <>
          <Selector value={estado} onChange={(e) => setEstado(e.target.value as FiltroEstado)} className="h-8 w-auto py-0 text-xs">
            {([['', 'Todos los estados'], ['EN TRÁMITE', 'En trámite'], ['SUSPENDIDO', 'Suspendidos']] as const).map(([id, t]) => <option key={id} value={id}>{t} ({conteo[id] ?? 0})</option>)}
          </Selector>
          {actsMias.length > 1 && <Selector value={actFiltro} onChange={(e) => setActFiltro(e.target.value)} className="h-8 w-auto max-w-[240px] py-0 text-xs">
            <option value="">Todas las actividades</option>
            {actsMias.map((a) => <option key={a.id} value={a.id}>{a.nombre} ({todos.filter((c) => c.actividadId === a.id && pasaEstado(c)).length})</option>)}
          </Selector>}
          <QuitarFiltros activo={hayFiltros} onClick={() => { setEstado(''); setActFiltro(''); setFiltroCola(''); }} />
          {usuario?.grupo === 'CONTACTO' && usuario.rol === 'ANALISTA' && deCompaneras.length > 0 && <label className="ml-auto flex cursor-pointer items-center gap-2 text-xs font-medium text-tinta-suave"><input type="checkbox" checked={conting} onChange={(e) => setConting(e.target.checked)} />Incluir casos de mi compañera ({deCompaneras.length})</label>}
  </>;

  return <div className="space-y-5">
    <section className="rounded-2xl bg-gradient-to-br from-[#5eead4] via-[#06b6d4] to-[#0e7490] p-5 text-white shadow-lg sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs text-white/75">{fmtLargo(hoy)} · {reloj12} · {tiempoRestante}</div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{saludo()}, {usuario?.nombre.split(' ')[0]}.</h1>
          <p className="mt-1 text-[15px] text-white/90">{pendientesUnicos.length ? <>Tienes <b>{contratos(pendientesUnicos)} {contratos(pendientesUnicos) === 1 ? 'contrato' : 'contratos'}</b> por gestionar hoy.</> : 'Estás al día.'}</p>
        </div>
        {prioridadInicial && <Link href={`/inmuebles/caso?id=${prioridadInicial.codigo}&cola=1`}><Boton v="secundario" icono="bolt" className="bg-white px-5 text-tinta shadow-sm">{idsNuevos.has(prioridadInicial.codigo) ? 'Atender caso nuevo' : 'Empezar mi cola'}</Boton></Link>}
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {separarNuevos && <CifraSaludo n={contratos(nuevosAsignados)} t="Nuevos" />}
        <CifraSaludo n={pVenc} t="Vencidos" tono={pVenc ? 'rojo' : undefined} />
        <CifraSaludo n={pHoy} t="Vencen hoy" tono={pHoy ? 'ambar' : undefined} />
        {metrica ? <CifraSaludo n={<>{logroActual}<span className="text-base font-normal text-white/70"> / {metaActual}</span></>} t={`Meta · ${metrica.nombre.toLowerCase()}`} />
          : <CifraSaludo n={gestionesHoy} t="Gestiones hoy" />}
        {!separarNuevos && metrica && <CifraSaludo n={gestionesHoy} t="Gestiones hoy" />}
      </div>
      {!!docsRevisar && <Link href="/inmuebles/documentos" className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-white hover:underline"><Icon n="file" className="h-4 w-4" />{docsRevisar} {docsRevisar === 1 ? 'documento' : 'documentos'} por revisar<Icon n="right" className="h-3.5 w-3.5" /></Link>}
    </section>

    {cubiertos.length > 0 && <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900"><Icon n="users" className="mt-0.5 h-4 w-4 shrink-0" />Cubres a {ausenciasVigentes.filter((a) => a.reemplazoId === usuario?.id).map((a) => `${nombreUsuario(a.usuarioId)} (hasta el ${fmtCorto(a.hasta)})`).join(', ')}.</div>}
    {usuario?.grupo === 'CATASTRO' && <MutacionesCatastro casos={mios} />}

    <div id="cola" className="grid scroll-mt-20 gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
      <Tarjeta cuerpo="p-0" className="min-w-0">
        <Pestanas className="px-3" items={pestanas} activa={vista} onCambio={setVista} />
        {vista === 'nuevos' && <ColaTrabajo casos={nuevosAsignados} max={12} distintivo="Nuevo" barra={filtros} rapida />}
        {vista === 'cola' && <ColaTrabajo casos={separarNuevos ? porGestionar : cola} max={12} filtro={filtroCola} onFiltro={setFiltroCola} barra={filtros} rapida />}
        {vista === 'calendario' && <><div className="flex flex-wrap items-center gap-2 border-b border-borde-suave px-4 py-2.5">{filtros}</div><div className="p-4"><CalendarioGestiones casos={mios} /></div></>}
        {vista === 'llamadas' && <div>
          <div className="flex items-center justify-between gap-3 border-b border-borde-suave px-4 py-2.5 text-xs text-tinta-suave">
            <span>{llamadasUnicas.filter((x) => aDia(x.fecha) < aDia(hoy)).length} vencidas · {llamadasUnicas.filter((x) => x.fecha === hoy).length} para hoy</span>
            <span className="flex items-center gap-3">
              {tieneCoordinacion && <Link href="/inmuebles/control?tab=agenda" className="font-medium text-primario hover:underline">Agenda del equipo</Link>}
              <button type="button" onClick={() => setMostrarCalendarioLlamadas((v) => !v)} className="font-medium text-primario hover:underline">{mostrarCalendarioLlamadas ? 'Ver lista' : 'Ver calendario'}</button>
            </span>
          </div>
          {mostrarCalendarioLlamadas ? <div className="p-4"><CalendarioAgendaLlamadas eventos={llamadas.map(({ c, ...e }) => ({ caso: c, ...e }))} hoy={hoy} /></div>
            : llamadasUnicas.length ? <ul className="divide-y divide-borde-suave">{llamadasUnicas.map((e) => {
              const vencida = aDia(e.fecha) < aDia(hoy);
              return <li key={`${e.c.codigo}-${e.fecha}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-fondo/60">
                <span className={cx('w-20 shrink-0 text-xs font-medium tabular-nums', vencida ? 'text-rojo' : e.fecha === hoy ? 'text-ambar' : 'text-tinta-suave')}>{e.fecha === hoy ? 'Hoy' : fmtCorto(e.fecha)}</span>
                <div className="min-w-0 flex-1">
                  <Link href={`/inmuebles/caso?id=${e.c.codigo}&cola=1`} className="text-sm font-semibold text-primario hover:underline">Contrato {e.c.contratos[0] ?? e.c.codigo}</Link>
                  <span className="ml-2 truncate text-xs text-tinta-suave">{e.c.locatario}</span>
                  <div className="text-xs text-tinta-tenue">{e.tipo}</div>
                </div>
                <DatoContacto tipo="tel" valor={e.c.solicitudPortal?.telefono || e.c.contactos[0]?.telefono} />
              </li>;
            })}</ul> : <Vacio titulo="Sin llamadas pendientes" icono="phone" />}
        </div>}
      </Tarjeta>
      <div className="min-w-0 space-y-5">
        <Tarjeta titulo="Mis casos por actividad"><MisActividades casos={mios} diag={diag} qs={qs} /></Tarjeta>
      </div>
    </div>
  </div>;
}

'use client';
import { TIEMPOS } from '@/lib/inmuebles/dominio/parametros';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { CalendarioGestiones } from './calendario';
import { MutacionesCatastro } from './catastro';
import { ColaTrabajo } from './cola';
import { puedeRevisar, TIPOS_DOCUMENTO, ultimoDoc } from '@/lib/inmuebles/dominio/documentos';
import { enCola, esNuevoAsignado, ordenGestion } from '@/lib/inmuebles/dominio/prioridad';
import { gestionesUnicas } from '@/lib/inmuebles/dominio/indicadores';
import { Boton, cx, Icon, miles, Tarjeta, QuitarFiltros } from './ui';
import { ACT, ACTIVIDADES, ETAPA_CORTA, ETAPAS } from '@/lib/inmuebles/dominio/actividades';
import { estadoEtapa } from '@/lib/inmuebles/dominio/plazos';
import type { Diagnostico } from '@/lib/inmuebles/dominio/prioridad';
import type { Caso } from '@/lib/inmuebles/dominio/tipos';
import { ahora, aDia, diasHabiles, esHabil, fmtCorto, fmtLargo } from '@/lib/inmuebles/dominio/calendario';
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
  if (!etapas.length) return <p className="text-sm text-tinta-suave">Sin casos activos.</p>;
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
function PlazosEtapas({ casos, qs }: { casos: Caso[]; qs: string }) {
  const { hoy, normasEtapa, derivados } = useDatos();
  const filas = ETAPAS.map((e) => {
    const l = casos.filter((c) => ACT[c.actividadId].etapa === e && c.actividadId !== 'mutacion-finalizada').map((c) => ({ c, s: estadoEtapa(c, hoy, normasEtapa) })).filter((x) => !x.s.cerrada);
    const fechas = l.map((x) => derivados.get(x.c.codigo)?.pronostico?.radicacionProbable).filter((f): f is string => !!f).sort();
    return { e, l, plazo: l.length ? Math.max(...l.map((x) => x.s.total)) : 0, umbral: l.length ? Math.max(...l.map((x) => x.s.umbral)) : 0, media: normasEtapa[e]?.media ?? null, ok: l.filter((x) => x.s.nivel === 'EN_PLAZO').length, exc: l.filter((x) => x.s.nivel === 'EXCEDIDO').length, est: l.filter((x) => x.s.nivel === 'ESTACIONADO').length, porActividad: Object.entries(l.filter((x) => x.s.nivel === 'ESTACIONADO').reduce<Record<string, number>>((m, x) => { const n = ACT[x.c.actividadId].nombre; m[n] = (m[n] ?? 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]), rad: fechas[Math.floor(fechas.length / 2)], riesgo: l.filter((x) => derivados.get(x.c.codigo)?.pronostico?.riesgo === 'alto').length };
  }).filter((f) => f.l.length);
  if (!filas.length) return null;
  const totEst = filas.reduce((s, f) => s + f.est, 0), totExc = filas.reduce((s, f) => s + f.exc, 0);
  return <details className="rounded-xl border border-borde bg-white"><summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Plazos y proyección por etapa <span className="ml-2 text-xs font-normal text-tinta-suave"><span className={totEst ? 'font-semibold text-rojo' : ''}>{totEst} estacionados</span> · {totExc} excedidos</span></summary>
    <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-sm">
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
const ChipsEstado = ({ v, onCambio, conteo }: { v: FiltroEstado; onCambio: (v: FiltroEstado) => void; conteo: Record<string, number> }) => <div className="flex flex-wrap gap-1.5">
  {([['', 'Todos'], ['EN TRÁMITE', 'En trámite'], ['SUSPENDIDO', 'Suspendidos']] as const).map(([id, t]) => <button key={id} onClick={() => onCambio(id)} className={cx('rounded-full px-3 py-1 text-xs font-medium', v === id ? 'bg-tinta text-white' : 'bg-white text-tinta-suave ring-1 ring-borde hover:text-tinta')}>{t} ({conteo[id] ?? 0})</button>)}
</div>;

/** «Mi día» de cada persona: su cola y una agenda breve con calendario bajo demanda. */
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
  const tiempoRestante = !trabajaHoy ? 'Sin jornada programada' : minutosRestantes <= 0 ? 'Jornada finalizada' : `${horasRestantes ? `${horasRestantes} h ` : ''}${Math.max(0, minutosRestantes) % 60} min para cierre`;
  const [estado, setEstado] = useState<FiltroEstado>('');
  const [actFiltro, setActFiltro] = useState('');
  const [vista, setVista] = useState<'cola' | 'calendario'>('cola');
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
  const n = (nv: string) => mios.filter((c) => diag.get(c.codigo)!.nivel === nv).length;
  const venc = n('vencido'), hoyN = n('hoy'), pronto = n('pronto');
  const colaInicial = cola[0];
  const prioridadInicial = nuevosAsignados[0] ?? colaInicial;
  const idsNuevos = new Set(nuevosAsignados.map((c) => c.codigo));
  const pendientesUnicos = [...new Map([...nuevosAsignados, ...cola].map((c) => [c.codigo, c])).values()];
  // El desglose del saludo suma exactamente el total: lo que no vence hoy entra por documentos o alertas.
  const porGestionar = pendientesUnicos.filter((c) => !idsNuevos.has(c.codigo));
  const pVenc = porGestionar.filter((c) => diag.get(c.codigo)!.nivel === 'vencido').length;
  const pHoy = porGestionar.filter((c) => diag.get(c.codigo)!.nivel === 'hoy').length;
  const pOtros = porGestionar.length - pVenc - pHoy;
  const qs = estado ? `&estado=${estado}` : '';
  const metrica = usuario?.grupo ? METRICA[usuario.grupo] : null;
  const mesActual = hoy.slice(0, 7);
  const metaActual = usuario?.grupo ? (metaDe(metas, usuario.id, mesActual)?.valor ?? sugerirMeta(casos, usuario, usuarios, mesActual).sugerida) : 0;
  const logroActual = usuario?.grupo ? new Set(casos.filter((c) => logroDe(c, usuario)?.startsWith(mesActual)).map((c) => c.contratos[0] ?? c.codigo)).size : 0;
  const faltanMeta = Math.max(0, metaActual - logroActual);
  const verDocs = usuario?.rol === 'ABOGADO' || usuario?.grupo === 'JURIDICO';
  const verContacto = usuario?.grupo === 'CONTACTO';
  const docsRevisar = useMemo(() => {
    if (!TIPOS_DOCUMENTO.some((t) => puedeRevisar(t, usuario))) return null;
    let total = 0, viejos = 0;
    const vistos = new Set<string>(); // El documento es del contrato: se cuenta una vez aunque tenga varios PRG.
    for (const c of casos) if (requiereSeguimiento(c)) for (const t of TIPOS_DOCUMENTO) {
      const d = ultimoDoc(c, t.id);
      if (!d || d.estado !== 'POR REVISAR' || !puedeRevisar(t, usuario)) continue;
      const clave = `${c.contratos[0] ?? c.codigo}|${t.id}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      total++; if (diasHabiles(d.fechaCarga.slice(0, 10), hoy) > 1) viejos++;
    }
    return { total, viejos };
  }, [casos, usuario, hoy]);
  const [filtroCola, setFiltroCola] = useState('');
  const semana = useMemo(() => {
    const desde = aDia(hoy) - 6;
    let g = 0, mov = 0;
    for (const x of gestionesUnicas(casos)) if (x.usuarioId === usuario?.id && aDia(x.fecha.slice(0, 10)) >= desde) { g++; if (x.actividadNueva) mov++; }
    return { g, mov };
  }, [casos, usuario, hoy]);
  return <div className="space-y-5">
    <section className="rounded-2xl bg-gradient-to-br from-[#5eead4] via-[#06b6d4] to-[#0e7490] p-5 text-white shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm text-white/70"><span>{fmtLargo(hoy)}</span><span className="inline-flex items-center gap-2" title="Hora actual y tiempo aproximado hasta el cierre de tu jornada"><span>{reloj12}</span><span className="text-white/40">·</span><span>{tiempoRestante}</span></span></div>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">{saludo()}, {usuario?.nombre.split(' ')[0]}.</h1>
      <p className="mt-2 max-w-4xl text-[15px] leading-relaxed text-white/90">
        {pendientesUnicos.length === 0 ? <>No tienes gestiones prioritarias pendientes. Revisa los <b>{pronto}</b> casos que vencen pronto para adelantarte.</> : <>
          {pendientesUnicos.length === 1 ? 'Te falta' : 'Te faltan'} <b>{pendientesUnicos.length} {pendientesUnicos.length === 1 ? 'caso' : 'casos'}</b> por gestionar: <b>{nuevosAsignados.length}</b> sin primera gestión, <b>{pVenc}</b> {pVenc === 1 ? 'vencido' : 'vencidos'}, <b>{pHoy}</b> que {pHoy === 1 ? 'vence' : 'vencen'} hoy y <b>{pOtros}</b> por documentos o alertas. {prioridadInicial && <>Empieza por el contrato <b>{prioridadInicial.contratos[0] ?? prioridadInicial.codigo}</b>. </>}
        </>}
        {metrica?.hito === 'finEntregaDocs' ? <>A la fecha, has recibido documentos de <b>{logroActual} casos</b>{faltanMeta > 0 ? <>; aún necesitamos recibir documentos de <b>{faltanMeta} {faltanMeta === 1 ? 'caso más' : 'casos más'}</b>.</> : <>. Sigamos impulsando la entrega en los casos pendientes.</>}</> : metrica && <>Meta del mes: {metrica.nombre.toLowerCase()}, llevas <b>{logroActual} de {metaActual} {metrica.unidad}</b>{faltanMeta > 1 ? <>; te faltan <b>{faltanMeta} {metrica.unidad}</b> para cumplirla.</> : faltanMeta === 1 ? <>; te falta <b>1</b> para cumplirla.</> : <>; <b>cumplida</b>.</>}</>}
        {docsRevisar && docsRevisar.total > 0 && <> También tienes <b>{docsRevisar.total} {docsRevisar.total === 1 ? 'documento' : 'documentos'}</b> por revisar{docsRevisar.viejos > 0 && <>; {docsRevisar.viejos} llevan más de un día</>}.</>}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {prioridadInicial && <Link href={`/inmuebles/caso?id=${prioridadInicial.codigo}&cola=1`}><Boton v="secundario" icono="bolt" className="bg-white text-tinta">{idsNuevos.has(prioridadInicial.codigo) ? 'Atender caso nuevo' : 'Empezar mi cola'}</Boton></Link>}
        <span className="text-xs text-white/80">Hoy llevas <b>{gestionesHoy}</b> {gestionesHoy === 1 ? 'gestión' : 'gestiones'}.</span>
      </div>
    </section>
    {verContacto && <Tarjeta titulo="Agenda de llamadas" acciones={<div className="flex items-center gap-3">{tieneCoordinacion && <Link href="/inmuebles/control?tab=agenda" className="text-xs font-medium text-primario hover:underline">Ver agenda completa</Link>}<button type="button" onClick={() => setMostrarCalendarioLlamadas((v) => !v)} className="text-xs font-medium text-primario hover:underline" aria-expanded={mostrarCalendarioLlamadas}>{mostrarCalendarioLlamadas ? 'Ocultar calendario' : 'Ver calendario'}</button></div>}>
      {(() => {
        const filas = mios.filter((c) => ACT[c.actividadId].grupo === 'CONTACTO').map((c) => {
          const tramo = [...c.historial].reverse().find((t) => t.actividadId === c.actividadId && !t.salida);
          const base = tramo?.entrada ?? c.fechaCreacion ?? c.fechaAsignacion;
          const primera = c.actividadId === 'contacto-inicial' && !c.gestiones.some((g) => g.contacto && (g.fechaReal ?? g.fecha.slice(0, 10)) >= base);
          const fecha = c.llamadaAgendada?.fecha ?? (primera ? base : proximaGestion(c));
          if (!fecha) return null;
          return { c, fecha, franja: c.llamadaAgendada?.franja ?? (primera ? 'Durante la jornada' : 'Llamar según franja sugerida'), nota: c.llamadaAgendada?.nota ?? (primera ? 'Confirmar recepción del correo y explicar los documentos' : 'Revisar seguimiento y llamar al locatario'), tipo: c.llamadaAgendada?.tipo === 'PRIMER_CONTACTO' || primera ? 'Llamada inicial' : c.llamadaAgendada?.tipo === 'REINTENTO' ? 'Reintento' : c.llamadaAgendada?.tipo === 'CLIENTE_SOLICITO' ? 'A pedido del locatario' : 'Seguimiento' };
        }).filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => aDia(a.fecha) - aDia(b.fecha));
        const eventos = filas.map(({ c, ...e }) => ({ caso: c, ...e }));
        // Una llamada por contrato: los PRG del mismo contrato se atienden en una sola llamada.
        const unicas = filas.filter((x, i) => filas.findIndex((y) => (y.c.contratos[0] ?? y.c.codigo) === (x.c.contratos[0] ?? x.c.codigo)) === i);
        const vencidas = unicas.filter((x) => aDia(x.fecha) < aDia(hoy)).length;
        const hoyLlamadas = unicas.filter((x) => x.fecha === hoy).length;
        return <>
          <div className="mb-2 text-xs text-tinta-suave">{unicas.length} {unicas.length === 1 ? 'llamada pendiente' : 'llamadas pendientes'} · {vencidas} {vencidas === 1 ? 'vencida' : 'vencidas'} · {hoyLlamadas} para hoy</div>
          {!mostrarCalendarioLlamadas && unicas.length > 0 && <ul className="divide-y divide-borde-suave">{unicas.slice(0, 3).map((e) => <li key={`${e.c.codigo}-${e.fecha}`} className="flex flex-wrap items-center gap-x-2 py-2 text-xs"><span className="font-medium text-tinta-tenue">{fmtCorto(e.fecha)}</span><Link href={`/inmuebles/caso?id=${e.c.codigo}&cola=1`} className="font-semibold text-primario hover:underline">Contrato {e.c.contratos[0] ?? e.c.codigo}</Link><span className="truncate text-tinta-suave">{e.c.locatario}</span><span className="text-tinta-tenue">· {e.tipo}</span></li>)}</ul>}
          {!mostrarCalendarioLlamadas && unicas.length > 3 && <p className="pt-2 text-[11px] text-tinta-tenue">Y {unicas.length - 3} {unicas.length - 3 === 1 ? 'llamada más' : 'llamadas más'} en tu agenda.</p>}
          {mostrarCalendarioLlamadas && <CalendarioAgendaLlamadas eventos={eventos} hoy={hoy} />}
          {filas.length === 0 && <p className="py-2 text-sm text-tinta-suave">No tienes llamadas pendientes. Revisa los casos nuevos y las tareas de documentos.</p>}
        </>;
      })()}
    </Tarjeta>}
    {cubiertos.length > 0 && <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"><Icon n="users" className="mt-0.5 h-4 w-4 shrink-0" />Hoy cubres a {ausenciasVigentes.filter((a) => a.reemplazoId === usuario?.id).map((a) => `${nombreUsuario(a.usuarioId)} (hasta el ${fmtCorto(a.hasta)})`).join(', ')}: sus casos están incluidos en tu cola.</div>}
    <div className="space-y-2 rounded-xl border border-borde bg-white px-4 py-3">
      <div className="flex flex-wrap items-center gap-3"><span className="w-16 text-xs font-medium text-tinta-tenue">Estado</span><ChipsEstado v={estado} onCambio={setEstado} conteo={conteo} /><QuitarFiltros activo={!!(estado || actFiltro || filtroCola)} onClick={() => { setEstado(''); setActFiltro(''); setFiltroCola(''); }} />
        {usuario?.grupo === 'CONTACTO' && usuario.rol === 'ANALISTA' && deCompaneras.length > 0 && <label className="ml-auto flex cursor-pointer items-center gap-2 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-900 ring-1 ring-amber-200" title="Para contingencias: la asignación no cambia y tu gestión queda a tu nombre."><input type="checkbox" checked={conting} onChange={(e) => setConting(e.target.checked)} />Incluir casos de mi compañera de contacto ({deCompaneras.length}) · contingencia</label>}
      </div>
      {actsMias.length > 1 && <details><summary className="cursor-pointer py-1 text-xs font-medium text-tinta-suave">Filtrar por actividad</summary><div className="mt-2 flex flex-wrap gap-1.5"><button onClick={() => setActFiltro('')} className={cx('rounded-full px-3 py-1 text-xs font-medium', !actFiltro ? 'bg-tinta text-white' : 'bg-white text-tinta-suave ring-1 ring-borde hover:text-tinta')}>Todas</button>{actsMias.map((a) => <button key={a.id} onClick={() => setActFiltro(actFiltro === a.id ? '' : a.id)} className={cx('rounded-full px-3 py-1 text-xs font-medium', actFiltro === a.id ? 'bg-tinta text-white' : 'bg-white text-tinta-suave ring-1 ring-borde hover:text-tinta')}>{a.nombre} ({todos.filter((c) => c.actividadId === a.id && pasaEstado(c)).length})</button>)}</div></details>}
    </div>
    <PlazosEtapas casos={mios} qs={qs} />
    {usuario?.grupo === 'CATASTRO' && <MutacionesCatastro casos={mios} />}
    <div id="cola" className="grid scroll-mt-20 gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-5">
        {vista === 'cola' && separarNuevos ? <>
          <Tarjeta titulo={`Nuevos casos asignados · ${nuevosAsignados.length}`}><ColaTrabajo casos={nuevosAsignados} max={12} distintivo="Nuevo asignado" /></Tarjeta>
          <Tarjeta titulo={`Por gestionar hoy · ${cola.filter((c) => !nuevosAsignados.some((n) => n.codigo === c.codigo)).length}`}><ColaTrabajo casos={cola.filter((c) => !nuevosAsignados.some((n) => n.codigo === c.codigo))} max={12} filtro={filtroCola} onFiltro={setFiltroCola} /></Tarjeta>
        </> : <Tarjeta titulo={vista === 'cola' ? 'Tu cola de trabajo' : 'Calendario de gestiones'} acciones={<div className="flex rounded-lg border border-borde bg-white p-0.5 text-xs">{([['cola', 'Cola por urgencia'], ['calendario', 'Calendario']] as const).map(([id, t]) => <button key={id} onClick={() => setVista(id)} className={cx('rounded-md px-2.5 py-1 font-medium', vista === id ? 'bg-primario text-white' : 'text-tinta-suave')}>{t}</button>)}</div>} cuerpo="p-0">
          {vista === 'cola' ? <ColaTrabajo casos={cola} max={12} filtro={filtroCola} onFiltro={setFiltroCola} /> : <CalendarioGestiones casos={mios} />}
        </Tarjeta>}
      </div>
      <div className="space-y-5">
        <Tarjeta titulo="Tu semana"><div className="grid grid-cols-2 gap-3 text-center"><div className="rounded-lg bg-fondo p-3"><div className="text-2xl font-semibold tabular-nums">{semana.g}</div><div className="text-xs text-tinta-suave">gestiones en 7 días</div></div><div className="rounded-lg bg-fondo p-3"><div className="text-2xl font-semibold tabular-nums">{semana.mov}</div><div className="text-xs text-tinta-suave">casos que avanzaron de actividad</div></div></div></Tarjeta>
        <Tarjeta titulo="Mis casos por actividad"><MisActividades casos={mios} diag={diag} qs={qs} /></Tarjeta>
        <details className="rounded-xl border border-borde bg-white px-4 py-3"><summary className="cursor-pointer text-sm font-semibold">Cómo se ordena tu cola</summary><ol className="mt-2 list-decimal space-y-1 pl-4 text-xs text-tinta-suave"><li>Casos nuevos asignados, sin primera gestión.</li><li>Locatarios que pidieron una llamada desde el portal.</li><li>Seguimientos vencidos (más atraso, más arriba).</li>{verContacto && <li>Primer contacto vencido, escalar al banco y casos sin contacto.</li>}<li>Gestiones que vencen hoy.</li>{verDocs && <li>Documentos del locatario sin revisar.</li>}<li>ANS contractual en riesgo y casos detenidos más de lo normal.</li></ol></details>
      </div>
    </div>
  </div>;
}

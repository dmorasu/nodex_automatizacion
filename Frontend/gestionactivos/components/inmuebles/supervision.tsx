'use client';
/**
 * Vista de SUPERVISIÓN (Control general → Resumen de hoy). Separada del trabajo personal (components/operacion.tsx):
 * quien coordina ve aquí a todo el equipo —incluidos sus propios casos, como los de un colaborador más— y filtra por
 * colaborador o equipo para analizar.
 */
import { TIEMPOS } from '@/lib/inmuebles/dominio/parametros';
import { RefCaso, CeldaComentario } from './casos';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ColaTrabajo } from './cola';
import { colaboradores, pasaFiltro, qsFiltro, type Filtro } from './filtro-supervision';
import { Barras, BarrasH, SERIE } from './graficos';
import { MisActividades } from './operacion';
import { cx, Icon, Kpi, pesos, Pildora, Tarjeta, miles } from './ui';
import { EQUIPO_NOMBRE } from '@/lib/inmuebles/datos/catalogos';
import { nombreUsuario, useDatos } from '@/components/inmuebles/store';
import { ACT } from '@/lib/inmuebles/dominio/actividades';
import { esElegible } from '@/lib/inmuebles/dominio/asignacion';
import { aDia, deDia, esHabil, fmtCorto, fmtLargo } from '@/lib/inmuebles/dominio/calendario';
import { cortesSemanales } from '@/lib/inmuebles/dominio/evolucion';
import { gestionesUnicas, numContratos, requiereSeguimiento, META_CONTRACTUAL } from '@/lib/inmuebles/dominio/indicadores';
import { logroDe, metaDe, sugerirMeta } from '@/lib/inmuebles/dominio/metas';
import { enCola } from '@/lib/inmuebles/dominio/prioridad';
import { proyeccionMensual } from '@/lib/inmuebles/dominio/prediccion';
import { pronosticoApoyo } from '@/lib/inmuebles/dominio/apoyo';
import { tarifaPara } from '@/lib/inmuebles/datos/catalogos';
import type { Caso } from '@/lib/inmuebles/dominio/tipos';

/**
 * Equidad del reparto en contacto: la herramienta reparte por contrato alternando. Aquí la coordinación
 * verifica que esté equilibrado: contratos asignados (total y por mes) y carga activa de cada analista.
 */
export function EquidadContacto() {
  const { asignaciones, usuarios, casos, diag, hoy } = useDatos();
  const regs = [...asignaciones.actual.values()];
  const equipo = usuarios.filter((u) => u.grupo === 'CONTACTO' && (u.activo || regs.some((r) => r.analistaId === u.id))).sort((a, b) => (a.ordenReparto ?? 9) - (b.ordenReparto ?? 9));
  const meses = Array.from({ length: 6 }, (_, i) => { const [y, m] = hoy.split('-').map(Number); const d = new Date(y, m - 6 + i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  const filas = equipo.map((u) => {
    const mios = regs.filter((r) => r.analistaId === u.id);
    const activos = casos.filter((c) => c.analistaId === u.id && esElegible(c.estado, c.actividadId) && requiereSeguimiento(c));
    const docs = casos.filter((c) => { const h = logroDe(c, u); return !!h && meses.some((m) => h.startsWith(m)); });
    return { u, contratos: mios.length, mes: mios.filter((r) => r.fecha.startsWith(hoy.slice(0, 7))).length, activos: numContratos(activos), activosPrg: activos.length, venc: numContratos(activos.filter((c) => diag.get(c.codigo)?.nivel === 'vencido')), docsPrg: docs.length, docsContratos: numContratos(docs), porMes: meses.map((m) => mios.filter((r) => r.fecha.startsWith(m)).length) };
  });
  const evaluar = (vals: number[]) => { const max = Math.max(...vals), min = Math.min(...vals), prom = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length); return { dif: max - min, ok: max - min <= Math.max(2, prom * 0.1) }; };
  const eqActivos = evaluar(filas.map((f) => f.activos));
  const eqMes = evaluar(filas.map((f) => f.mes));
  const eqTotal = evaluar(filas.map((f) => f.contratos));
  const sello = (ok: boolean, dif: number, unidad: string) => <Pildora className={ok ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}>{ok ? 'Equitativo' : `Desbalance de ${dif} ${unidad}`}</Pildora>;
  if (filas.length < 2) return <p className="text-xs text-tinta-suave">Hay una sola analista en contacto: todo el reparto va a ella.</p>;
  return (
    <div>
      <div className="grid gap-5 lg:grid-cols-2">
        <table className="w-full text-xs">
          <thead className="text-left text-xs text-tinta-suave"><tr>{['Colaborador', 'Contratos (total)', 'Este mes', 'Contratos activos', 'Contratos vencidos'].map((h) => <th key={h} className="pb-2 pr-3 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {filas.map((f) => <tr key={f.u.id} className="border-t border-borde-suave"><td className="py-2 pr-3 font-medium">{f.u.nombre}{!f.u.activo && <span className="ml-1 text-xs text-tinta-tenue">(fuera del reparto)</span>}</td><td className="py-2 pr-3 tabular-nums">{f.contratos}</td><td className="py-2 pr-3 tabular-nums">{f.mes}</td><td className="py-2 pr-3 tabular-nums">{f.activos} <span className="text-xs text-tinta-tenue">· {f.activosPrg} PRG</span></td><td className={cx('py-2 pr-3 tabular-nums', f.venc > 0 && 'font-semibold text-rojo')}>{f.venc}</td></tr>)}
            <tr className="border-t border-borde"><td className="py-2 pr-3 text-xs text-tinta-suave">Equidad</td><td className="py-2 pr-3">{sello(eqTotal.ok, eqTotal.dif, 'contratos')}</td><td className="py-2 pr-3">{sello(eqMes.ok, eqMes.dif, 'contratos')}</td><td className="py-2 pr-3">{sello(eqActivos.ok, eqActivos.dif, 'contratos')}</td><td /></tr>
          </tbody>
        </table>
        <div>
          <div className="mb-1 text-xs font-medium text-tinta-suave">Contratos nuevos asignados por mes</div>
          <Barras categorias={meses} etiquetasX={meses.map((m) => `${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][Number(m.slice(5)) - 1]} ${m.slice(2, 4)}`)} series={filas.map((f, i) => ({ id: f.u.id, nombre: f.u.nombre.split(' ')[0], color: SERIE[i % SERIE.length] }))} valores={Object.fromEntries(filas.map((f) => [f.u.id, f.porMes]))} alto={170} />
        </div>
      </div>
      <div className="mt-5">
        <div className="mb-1 text-xs font-medium text-tinta-suave">Documentos recibidos por analista, últimos 6 meses</div>
        <Barras categorias={filas.map((f) => f.u.id)} etiquetasX={filas.map((f) => f.u.nombre.split(' ')[0])} series={[{ id: 'prg', nombre: 'Por PRG (es lo que mide la meta)', color: SERIE[0] }, { id: 'con', nombre: 'Por contrato', color: SERIE[2] }]} valores={{ prg: filas.map((f) => f.docsPrg), con: filas.map((f) => f.docsContratos) }} alto={170} />
      </div>
      <Link href="/inmuebles/configuracion?tab=contratos" className="mt-3 inline-block text-xs font-medium text-primario hover:underline">Ver asignación por contrato</Link>
    </div>
  );
}

/** Mapa de calor: gestiones registradas por persona en los últimos 15 días hábiles, y su atraso de hoy. */
export function MapaCalorEquipo({ f, setF }: { f: Filtro; setF: (f: Filtro) => void }) {
  const { casos, usuarios, diag, hoy } = useDatos();
  const dias = useMemo(() => { const out: string[] = []; for (let d = aDia(hoy); out.length < 15; d--) if (esHabil(deDia(d))) out.unshift(deDia(d)); return out; }, [hoy]);
  const equipo = colaboradores(usuarios, f).filter((u) => u.activo);
  const m = useMemo(() => {
    const r: Record<string, Record<string, number>> = {};
    for (const g of gestionesUnicas(casos)) { if (g.origen === 'PORTAL' || g.origen === 'SISTEMA' || g.origen === 'MIGRACION') continue; const d = g.fechaReal ?? g.fecha.slice(0, 10); if (d < dias[0]) continue; (r[g.usuarioId] ??= {})[d] = (r[g.usuarioId]?.[d] ?? 0) + 1; }
    return r;
  }, [casos, dias]);
  const max = Math.max(1, ...Object.values(m).flatMap((x) => Object.values(x)));
  const col = (n: number) => (!n ? '#f3f5f8' : n / max > 0.66 ? '#7d6645' : n / max > 0.33 ? '#6d9be0' : n / max > 0.1 ? '#b9cff1' : '#dde7f7');
  return (
    <div className="overflow-x-auto">
      <table className="text-xs">
        <thead><tr><th />{dias.map((d) => <th key={d} className="px-0.5 pb-1 font-normal text-tinta-tenue">{d.slice(8)}</th>)}<th className="pl-3 text-right font-medium text-tinta-suave">Total</th><th className="pl-3 text-right font-medium text-tinta-suave">Vencidos hoy</th></tr></thead>
        <tbody>
          {equipo.map((u) => {
            const fila = dias.map((d) => m[u.id]?.[d] ?? 0);
            const venc = numContratos(casos.filter((c) => c.analistaId === u.id && requiereSeguimiento(c) && diag.get(c.codigo)?.nivel === 'vencido'));
            return (
              <tr key={u.id}>
                <td className="whitespace-nowrap pr-3"><button onClick={() => setF({ ...f, colab: u.id })} className="text-tinta-suave hover:text-primario">{u.nombre.split(' ').slice(0, 2).join(' ')}</button></td>
                {fila.map((n, i) => <td key={i} className="p-0.5"><div title={`${fmtCorto(dias[i])}: ${n} gestiones`} className={cx('grid h-7 w-8 place-items-center rounded text-[10px] tabular-nums', n / max > 0.33 ? 'text-white' : 'text-tinta-suave')} style={{ background: col(n) }}>{n || ''}</div></td>)}
                <td className="pl-3 text-right font-semibold tabular-nums">{fila.reduce((a, b) => a + b, 0)}</td>
                <td className="pl-3 text-right"><span className={cx('rounded px-1.5 py-0.5 font-semibold tabular-nums', venc > 20 ? 'bg-red-500 text-white' : venc > 5 ? 'bg-red-100 text-red-700' : venc ? 'bg-amber-50 text-amber-800' : 'bg-green-50 text-green-700')}>{venc}</span></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Pronóstico (motor predictivo): qué casos pasarían los 90 días al ritmo actual, cuándo radicarían y cuánto se
 * facturaría en los próximos meses. Todo con la duración real de cada actividad en la operación.
 */
function PronosticoOperacion({ casos }: { casos: Caso[] }) {
  const { derivados, modelo, hoy } = useDatos();
  const con = casos.map((c) => ({ c, p: derivados.get(c.codigo)?.pronostico })).filter((x): x is { c: Caso; p: NonNullable<typeof x.p> } => !!x.p);
  const yaVencido = (c: Caso) => (derivados.get(c.codigo)?.ans.diasCalendario ?? 0) > META_CONTRACTUAL;
  const alto = con.filter((x) => x.p.riesgo === 'alto' && !yaVencido(x.c)).sort((a, b) => b.p.ansProbable - a.p.ansProbable);
  const medio = con.filter((x) => x.p.riesgo === 'medio' && !yaVencido(x.c)).length;
  const proy = proyeccionMensual(casos, modelo, 3, hoy);
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi etiqueta={`Pasarían los ${META_CONTRACTUAL} días`} valor={alto.length} tono={alto.length ? 'rojo' : 'verde'} icono="chart" />
        <Kpi etiqueta="Podrían pasarlos" valor={medio} tono="ambar" icono="chart" />
        {proy.slice(0, 2).map((m) => <Kpi key={m.mes} etiqueta={`${MES[Number(m.mes.slice(5)) - 1]} ${m.mes.slice(0, 4)}`} valor={`${m.radicaciones} rad.`} icono="calendar" sub={`${m.facturables} por facturar · ${pesos(m.facturables * tarifaPara(`${m.mes}-01`))}`} />)}
      </div>
      {alto.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-left text-xs text-tinta-suave"><tr>{['Caso', 'Actividad', 'Gestiona', 'Hoy va en', 'Radicaría hacia', 'Llegaría a', 'Último comentario'].map((h) => <th key={h} className="pb-2 pr-3 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {alto.slice(0, 12).map(({ c, p }) => (
                <tr key={c.codigo} className="border-t border-borde-suave">
                  <td className="py-1.5 pr-3"><RefCaso c={c} href={`/inmuebles/caso?id=${c.codigo}`} /></td>
                  <td className="py-1.5 pr-3 text-xs">{ACT[c.actividadId].nombre}</td>
                  <td className="py-1.5 pr-3 text-xs">{nombreUsuario(c.analistaId)}</td>
                  <td className="py-1.5 pr-3 tabular-nums">día {derivados.get(c.codigo)?.ans.diasCalendario}</td>
                  <td className="py-1.5 pr-3 tabular-nums">{fmtCorto(p.radicacionProbable)}</td>
                  <td className="py-1.5 pr-3"><span className="rounded bg-red-50 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-red-700">día {p.ansProbable}</span></td>
                  <td className="py-1.5 pr-3"><CeldaComentario c={c} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {alto.length > 12 && <p className="mt-1 text-xs text-tinta-tenue">Y {alto.length - 12} más.</p>}
        </div>
      ) : <p className="text-xs text-tinta-suave">Ningún caso dentro del ANS pasaría los {META_CONTRACTUAL} días al ritmo actual.</p>}
    </div>
  );
}

type Analisis = 'pronostico' | 'cuellos' | 'flujo';

// Del más urgente al que va bien: así la tabla ordena a quien necesita apoyo primero.
const APOYO = {
  apoyo: { t: 'Requiere apoyo', c: 'bg-red-100 text-red-700', o: 0 },
  gestion: { t: 'Falta de gestión', c: 'bg-orange-100 text-orange-800', o: 1 },
  atencion: { t: 'Atención', c: 'bg-amber-100 text-amber-800', o: 2 },
  ok: { t: 'Va bien', c: 'bg-green-50 text-green-700', o: 3 },
} as const;

/**
 * Resumen de hoy. Se lee de arriba abajo: 1) cuatro cifras, 2) qué más requiere atención (solo lo que tiene casos y
 * no está ya en las cifras), 3) una sola tabla de colaboradores —o, si se filtró una persona, su cola urgente y sus
 * casos por actividad—, 4) un análisis a la vez. El análisis del equipo (semanas, mapa de calor, reparto, ANS por
 * actividad) vive en la pestaña Colaboradores.
 */
export function TableroCoordinacion({ f, setF }: { f: Filtro; setF: (f: Filtro) => void }) {
  const { casos, usuarios, diag, hoy, ausenciasVigentes, normas, metas } = useDatos();
  const [analisis, setAnalisis] = useState<Analisis>('pronostico');
  const pasa = useMemo(() => pasaFiltro(f, usuarios, diag), [f, usuarios, diag]);
  const delFiltro = useMemo(() => casos.filter(pasa), [casos, pasa]);
  const activos = useMemo(() => delFiltro.filter(requiereSeguimiento), [delFiltro]);
  const sel = f.colab ? usuarios.find((u) => u.id === f.colab) ?? null : null;
  const qs = qsFiltro(f);
  const mesHoy = hoy.slice(0, 7);
  const unicas = useMemo(() => gestionesUnicas(casos), [casos]);
  const filas = colaboradores(usuarios, f).map((u) => {
    const m = activos.filter((c) => c.analistaId === u.id);
    const vencidos = m.filter((c) => diag.get(c.codigo)!.nivel === 'vencido');
    const g = unicas.filter((x) => x.usuarioId === u.id && x.fecha.slice(0, 10) === hoy).length;
    const meta = metaDe(metas, u.id, mesHoy)?.valor ?? sugerirMeta(casos, u, usuarios, mesHoy).sugerida;
    const logro = casos.filter((c) => logroDe(c, u)?.startsWith(mesHoy)).length;
    return { u, total: numContratos(m), prg: m.length, v: numContratos(vencidos), vPrg: vencidos.length, g, aus: ausenciasVigentes.find((a) => a.usuarioId === u.id), meta, logro, ap: pronosticoApoyo(casos, u, usuarios, metas, hoy) };
  }).filter((x) => x.u.activo || x.total).sort((a, b) => APOYO[a.ap?.nivel ?? 'ok'].o - APOYO[b.ap?.nivel ?? 'ok'].o || b.v - a.v);
  const vencidos = activos.filter((c) => diag.get(c.codigo)!.nivel === 'vencido');
  const venc = numContratos(vencidos), contratosActivos = numContratos(activos);
  const gHoy = filas.reduce((s, x) => s + x.g, 0);
  const conLista = (id: string, grav?: string) => activos.filter((c) => diag.get(c.codigo)!.senales.some((s) => s.id === id && (!grav || s.gravedad === grav)));
  const con = (id: string, grav?: string) => conLista(id, grav).length;
  // La atención se cuenta por contrato; el ANS del banco, por PRG.
  const cuenta = (l: Caso[]) => ({ n: numContratos(l), prg: l.length });
  const ansV = con('ans', 'alta');
  const ansR = con('ans') - ansV;
  const facturar = delFiltro.filter((c) => c.estado !== 'DESISTIDO' && !!c.hitos.ingresoRegistro && !c.facturado);
  const cuellos = useMemo(() => {
    const m: Record<string, number> = {};
    for (const c of activos) if (diag.get(c.codigo)!.senales.some((s) => s.id === 'estacionado')) m[c.actividadId] = (m[c.actividadId] ?? 0) + 1;
    return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => ({ etiqueta: ACT[k].nombre, valor: v, sub: normas[k]?.p75 != null ? `lo normal: ${normas[k]!.p75} días o menos` : '', clave: k }));
  }, [activos, diag, normas]);
  const cortes = cortesSemanales(12, hoy);
  const sem = useMemo(() => {
    const cre: number[] = [], fin: number[] = [];
    cortes.forEach((k, i) => {
      const ini = i === 0 ? aDia(k) - 7 : aDia(cortes[i - 1]);
      const enRango = (x?: string | null) => !!x && aDia(x) > ini && aDia(x) <= aDia(k);
      cre.push(delFiltro.filter((x) => enRango(x.fechaAsignacion)).length);
      fin.push(delFiltro.filter((x) => enRango(x.hitos.solicitudMutacion)).length);
    });
    return { cre, fin };
  }, [delFiltro, cortes.join()]);
  // Vencidos y ANS ya están en las cifras de arriba: aquí solo lo demás, y solo si tiene casos.
  const alertas: { t: string; n: number; prg: number; href: string; tono: string; icono: string; alClic?: () => void }[] = [
    { t: 'Radicación vencida', ...cuenta(conLista('radicacion')), href: `/inmuebles/casos?actividad=pendiente-radicacion${qs}`, tono: 'rojo', icono: 'map' },
    { t: `Mutación > ${TIEMPOS.mutacion} días`, ...cuenta(conLista('mutacion90', 'critica')), href: `/inmuebles/casos?actividad=mutacion-radicada${qs}`, tono: 'rojo', icono: 'clock' },
    { t: 'Primer contacto vencido', ...cuenta(conLista('primer-contacto', 'critica')), href: `/inmuebles/casos?etapa=CONTACTO CON EL LOCATARIO${qs}`, tono: 'ambar', icono: 'phone' },
    { t: 'Escalar al banco', ...cuenta([...new Set([...conLista('escalar'), ...conLista('critico-contacto')])]), href: `/inmuebles/casos?actividad=contacto-no-efectivo${qs}`, tono: 'ambar', icono: 'building' },
    { t: 'Documentos por revisar', ...cuenta(conLista('docs')), href: '/inmuebles/documentos', tono: 'ambar', icono: 'file' },
    { t: 'Detenidos más de lo normal', ...cuenta(conLista('estacionado')), href: '#analizar', tono: 'neutro', icono: 'clock', alClic: () => setAnalisis('cuellos') },
    { t: 'Suspendidos', ...cuenta(delFiltro.filter((c) => c.estado === 'SUSPENDIDO')), href: `/inmuebles/casos?estado=SUSPENDIDO${qs}`, tono: 'neutro', icono: 'flag' },
  ].filter((a) => a.n > 0);
  const TONO: Record<string, string> = { rojo: 'bg-red-50 text-rojo', ambar: 'bg-amber-50 text-amber-700', neutro: 'bg-fondo text-tinta-suave' };
  const ANALISIS: { id: Analisis; t: string }[] = [
    { id: 'pronostico', t: 'Pronóstico' },
    { id: 'cuellos', t: 'Cuellos de botella' },
    { id: 'flujo', t: 'Entradas y salidas' },
  ];
  const titular = sel ? sel.nombre : f.equipo ? `Equipo de ${EQUIPO_NOMBRE[f.equipo].toLowerCase()}` : 'Toda la operación';
  const pctV = Math.round((venc / Math.max(1, contratosActivos)) * 100);
  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-borde bg-white p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight">{titular}</h2>
          <span className="text-xs text-tinta-tenue">{fmtLargo(hoy)}</span>
        </div>
        {ausenciasVigentes.length > 0 && !sel && <p className="mt-1 text-xs text-tinta-suave">Ausentes hoy: {ausenciasVigentes.map((a) => `${nombreUsuario(a.usuarioId)} (cubre ${nombreUsuario(a.reemplazoId).split(' ')[0]})`).join(', ')}.</p>}
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Link href={`/inmuebles/casos?vista=todos${qs}`}><Kpi etiqueta="Contratos activos" valor={miles(contratosActivos)} icono="layers" sub={`${miles(activos.length)} PRG`} /></Link>
          <Link href={`/inmuebles/casos?alerta=Seguimiento Vencido${qs}`}><Kpi etiqueta="Seguimiento vencido" valor={venc} tono={venc ? 'rojo' : 'verde'} icono="alert" sub={`${pctV} % de los activos`} /></Link>
          <Link href="/inmuebles/control?tab=tableros"><Kpi etiqueta={`ANS ${META_CONTRACTUAL} días vencido`} valor={ansV} tono={ansV ? 'rojo' : 'verde'} icono="shield" sub={`${ansR} en riesgo (PRG)`} /></Link>
          <Kpi etiqueta="Gestiones hoy" valor={gHoy} tono="azul" icono="check" />
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[320px_minmax(0,1fr)]">
        <Tarjeta titulo="Qué más requiere atención" cuerpo="p-2">
          {alertas.length ? (
            <ul>
              {alertas.map((a) => (
                <li key={a.t}><Link href={a.href} onClick={a.alClic} title={a.prg !== a.n ? `${a.prg} PRG` : undefined} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-fondo">
                  <span className={cx('grid h-8 w-8 shrink-0 place-items-center rounded-lg', TONO[a.tono])}><Icon n={a.icono} /></span>
                  <span className="min-w-0 flex-1 text-xs font-medium">{a.t}</span>
                  <span className="text-lg font-semibold tabular-nums">{miles(a.n)}</span>
                </Link></li>
              ))}
            </ul>
          ) : <p className="p-3 text-xs text-tinta-suave">Nada pendiente fuera de lo normal.</p>}
          {facturar.length > 0 && !f.colab && <Link href="/inmuebles/control?tab=facturacion" className="mt-1 flex items-center justify-between rounded-lg border-t border-borde-suave px-2 py-2.5 text-xs hover:bg-fondo"><span className="text-tinta-suave">Listos para facturar: <b className="text-tinta">{facturar.length}</b></span><span className="font-medium text-verde">{pesos(facturar.reduce((s, c) => s + (c.honorarios ?? tarifaPara(c.hitos.ingresoRegistro!)), 0))}</span></Link>}
        </Tarjeta>

        {sel ? (
          <div className="grid gap-5 lg:grid-cols-2">
            <Tarjeta titulo="Lo más urgente" cuerpo="p-0" acciones={<Link href={`/inmuebles/casos?vista=todos${qs}`} className="text-xs font-medium text-primario hover:underline">Ver todos sus casos</Link>}>
              <ColaTrabajo casos={activos.filter((c) => enCola(diag.get(c.codigo)!)).sort((a, b) => diag.get(b.codigo)!.puntaje - diag.get(a.codigo)!.puntaje)} max={8} />
            </Tarjeta>
            <Tarjeta titulo="Sus casos por actividad"><MisActividades casos={activos} diag={diag} qs={qs} /></Tarjeta>
          </div>
        ) : (
          <Tarjeta titulo="Colaboradores" acciones={<Link href="/inmuebles/configuracion?tab=metas" className="text-xs font-medium text-primario hover:underline">Fijar metas</Link>} cuerpo="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-fondo text-left text-xs text-tinta-suave"><tr>{['Colaborador', 'Contratos', 'Vencidos', 'Meta del mes', 'Pronóstico', 'Hoy'].map((h, i) => <th key={h} className={cx('px-4 py-2 font-medium', (i === 1 || i === 2 || i === 5) && 'text-right')}>{h}</th>)}</tr></thead>
                <tbody>
                  {filas.map((x) => (
                    <tr key={x.u.id} onClick={() => setF({ ...f, colab: x.u.id })} className="cursor-pointer border-t border-borde-suave hover:bg-fondo">
                      <td className="px-4 py-2"><span className="font-medium text-primario">{x.u.nombre}</span>{x.aus && <Pildora className="ml-2 bg-amber-100 text-amber-800">Ausente</Pildora>}<div className="text-xs text-tinta-tenue">{x.u.grupo ? EQUIPO_NOMBRE[x.u.grupo] : ''}</div></td>
                      <td className="px-4 py-2 text-right tabular-nums" title={`${x.prg} PRG`}>{x.total}</td>
                      <td className="px-4 py-2 text-right tabular-nums" title={`${x.vPrg} PRG`}><span className={cx(x.v > 0 && 'font-semibold text-rojo')}>{x.v}</span></td>
                      <td className="px-4 py-2"><div className="flex items-center gap-2"><div className="h-1.5 w-16 rounded-full bg-fondo"><div className="h-full rounded-full" style={{ width: `${Math.min(100, (x.logro / Math.max(1, x.meta)) * 100)}%`, background: x.logro >= x.meta ? '#0ca30c' : '#0891b2' }} /></div><span className="text-xs tabular-nums"><b>{x.logro}</b> / {x.meta}</span></div></td>
                      <td className="px-4 py-2" title={x.ap?.motivos.join(' ') || undefined}>{x.ap && <Pildora className={APOYO[x.ap.nivel].c}>{APOYO[x.ap.nivel].t}</Pildora>}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{x.g}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Tarjeta>
        )}
      </div>

      <div id="analizar">
        <Tarjeta titulo="Analizar" acciones={
          <div className="flex flex-wrap rounded-lg border border-borde bg-white p-0.5 text-xs">
            {ANALISIS.map((a) => <button key={a.id} onClick={() => setAnalisis(a.id)} className={cx('rounded-md px-2.5 py-1 font-medium', analisis === a.id ? 'bg-primario text-white' : 'text-tinta-suave hover:text-tinta')}>{a.t}</button>)}
          </div>
        }>
          {analisis === 'pronostico' && <PronosticoOperacion casos={activos} />}
          {analisis === 'cuellos' && (cuellos.length
            ? <BarrasH datos={cuellos} color={SERIE[1]} />
            : <p className="text-xs text-tinta-suave">No hay casos detenidos fuera de lo normal.</p>)}
          {analisis === 'flujo' && <Barras categorias={cortes} etiquetasX={cortes.map((k) => fmtCorto(k).replace(/ \d{4}$/, ''))} series={[{ id: 'cre', nombre: 'Asignados', color: SERIE[0] }, { id: 'fin', nombre: 'Radicaron mutación', color: SERIE[2] }]} valores={sem} />}
        </Tarjeta>
      </div>
    </div>
  );
}

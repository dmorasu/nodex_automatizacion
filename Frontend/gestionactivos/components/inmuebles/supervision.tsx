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
import { MisActividades, pl } from './operacion';
import { cx, Icon, Kpi, pesos, Pildora, Tarjeta, miles } from './ui';
import { EQUIPO_NOMBRE } from '@/lib/inmuebles/datos/catalogos';
import { nombreUsuario, useDatos } from '@/components/inmuebles/store';
import { ACT } from '@/lib/inmuebles/dominio/actividades';
import { esElegible } from '@/lib/inmuebles/dominio/asignacion';
import { aDia, deDia, esHabil, fmtCorto, fmtLargo } from '@/lib/inmuebles/dominio/calendario';
import { cortesSemanales } from '@/lib/inmuebles/dominio/evolucion';
import { gestionesUnicas, numContratos, requiereSeguimiento, META_CONTRACTUAL } from '@/lib/inmuebles/dominio/indicadores';
import { logroDe, metaDe, METRICA, sugerirMeta } from '@/lib/inmuebles/dominio/metas';
import { enCola } from '@/lib/inmuebles/dominio/prioridad';
import { proyeccionMensual } from '@/lib/inmuebles/dominio/prediccion';
import { pronosticoApoyo, type PronosticoApoyo } from '@/lib/inmuebles/dominio/apoyo';
import { tarifaPara } from '@/lib/inmuebles/datos/catalogos';
import type { Caso, Usuario } from '@/lib/inmuebles/dominio/tipos';

/**
 * Equidad del reparto en contacto: la herramienta reparte por contrato alternando. Aquí la coordinación
 * verifica que esté equilibrado: contratos asignados (total y por mes) y carga activa de cada analista.
 */
function EquidadContacto() {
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
  if (filas.length < 2) return <p className="text-sm text-tinta-suave">Hay una sola analista en contacto: todo el reparto va a ella.</p>;
  return (
    <div>
      <div className="grid gap-5 lg:grid-cols-2">
        <table className="w-full text-sm">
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
      <p className="mt-3 text-xs text-tinta-tenue">La herramienta reparte por contrato, por turnos según el orden de llegada, porque un contrato es un locatario y una gestión, sin importar cuántos PRG tenga. Es equitativo si la diferencia de contratos no pasa del 10 % (o de 2). Los PRG se muestran solo como referencia. <Link href="/inmuebles/configuracion?tab=contratos" className="font-medium text-primario hover:underline">Ver asignación por contrato</Link></p>
      {!eqActivos.ok && <p className="mt-2 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900">La carga activa no está pareja: el reparto equilibra los contratos nuevos, pero los contratos se cierran a ritmos distintos. Si hace falta, reasigna contratos desde la ficha o activa la contingencia entre analistas.</p>}
    </div>
  );
}

/** Mapa de calor: gestiones registradas por persona en los últimos 15 días hábiles, y su atraso de hoy. */
function MapaCalorEquipo({ f, setF }: { f: Filtro; setF: (f: Filtro) => void }) {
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
      <p className="mt-2 text-xs text-tinta-tenue">Gestiones registradas por persona y día (últimos 15 días hábiles). Días en blanco y muchos vencidos son señal de alerta. Clic en un nombre para analizarlo.</p>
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
          <table className="w-full text-sm">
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
          {alto.length > 12 && <p className="mt-1 text-xs text-tinta-tenue">Y {alto.length - 12} más. Cada caso aparece en la cola de su responsable como «Pronóstico: superaría el ANS».</p>}
        </div>
      ) : <p className="text-sm text-tinta-suave">Ningún caso dentro del ANS pasaría los {META_CONTRACTUAL} días al ritmo actual.</p>}
      <p className="text-xs text-tinta-tenue">Cómo se calcula: con {miles(modelo.muestra)} casos que ya radicaron, la plataforma aprende cuánto dura cada actividad (mediana y percentil 75) y qué actividades recorre normalmente un caso; a cada caso abierto le suma lo que le falta. Radicaciones y facturación por mes: escenario probable. Se recalcula cada día.</p>
    </div>
  );
}

type Analisis = 'pronostico' | 'cuellos' | 'reparto' | 'calor' | 'flujo';

/**
 * Resumen de hoy. Se lee de arriba abajo: 1) cuatro cifras, 2) qué requiere atención (solo lo que tiene casos),
 * 3) cómo cumple cada colaborador —o, si se filtró una persona, su cola urgente y sus casos por actividad—,
 * 4) un análisis a la vez (cuellos de botella, reparto, mapa de calor, entradas y salidas).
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
    const total = numContratos(m), v = numContratos(vencidos);
    const g = unicas.filter((x) => x.usuarioId === u.id && x.fecha.slice(0, 10) === hoy).length;
    const meta = metaDe(metas, u.id, mesHoy)?.valor ?? sugerirMeta(casos, u, usuarios, mesHoy).sugerida;
    const logro = casos.filter((c) => logroDe(c, u)?.startsWith(mesHoy)).length;
    return { u, total, prg: m.length, v, vPrg: vencidos.length, g, alDia: total ? 1 - v / total : 1, aus: ausenciasVigentes.find((a) => a.usuarioId === u.id), meta, logro, ap: pronosticoApoyo(casos, u, usuarios, metas, hoy) };
  }).filter((x) => x.u.activo || x.total).sort((a, b) => b.v - a.v);
  const vencidos = activos.filter((c) => diag.get(c.codigo)!.nivel === 'vencido');
  const venc = numContratos(vencidos), contratosActivos = numContratos(activos);
  // Pronóstico por persona: sobrecarga (requiere apoyo) separada de falta de gestión (atención prioritaria).
  const alertasEquipo = filas.filter((x) => (x.ap?.nivel === 'apoyo' || x.ap?.nivel === 'gestion') && x.u.activo && !x.aus).map((x) => ({ u: x.u, ap: x.ap! }));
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
    return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => ({ etiqueta: ACT[k].nombre, valor: v, sub: normas[k]?.p75 != null ? `casos detenidos · lo normal es salir en ${normas[k]!.p75} días o menos` : 'casos detenidos', clave: k }));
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
  // Solo se listan las alertas que tienen casos, de la más grave a la menos.
  const alertas = [
    { t: 'Seguimientos vencidos', ...cuenta(vencidos), d: 'Gestión atrasada', href: `/inmuebles/casos?alerta=Seguimiento Vencido${qs}`, tono: 'rojo', icono: 'alert' },
    { t: 'ANS contractual vencido', n: ansV, prg: ansV, d: `Por PRG: más de ${META_CONTRACTUAL} días · ${ansR} en riesgo`, href: '/inmuebles/control?tab=tableros', tono: 'rojo', icono: 'shield' },
    { t: 'Radicación vencida', ...cuenta(conLista('radicacion')), d: `> ${TIEMPOS.ansRadicacion} días hábiles desde el buen registro`, href: `/inmuebles/casos?actividad=pendiente-radicacion${qs}`, tono: 'rojo', icono: 'map' },
    { t: `Mutación > ${TIEMPOS.mutacion} días`, ...cuenta(conLista('mutacion90', 'critica')), d: 'Radicada y sin finalizar', href: `/inmuebles/casos?actividad=mutacion-radicada${qs}`, tono: 'rojo', icono: 'clock' },
    { t: 'Primer contacto vencido', ...cuenta(conLista('primer-contacto', 'critica')), d: '> 2 días hábiles sin contactar', href: `/inmuebles/casos?etapa=CONTACTO CON EL LOCATARIO${qs}`, tono: 'ambar', icono: 'phone' },
    { t: 'Escalar al banco', ...cuenta([...new Set([...conLista('escalar'), ...conLista('critico-contacto')])]), d: 'Sin contacto efectivo', href: `/inmuebles/casos?actividad=contacto-no-efectivo${qs}`, tono: 'ambar', icono: 'building' },
    { t: 'Documentos por revisar', ...cuenta(conLista('docs')), d: 'Cargados y sin revisión', href: '/inmuebles/documentos', tono: 'ambar', icono: 'file' },
    { t: 'Detenidos más de lo normal', ...cuenta(conLista('estacionado')), d: 'Ver «Cuellos de botella» abajo', href: '#analizar', tono: 'neutro', icono: 'clock' },
    { t: 'Suspendidos', ...cuenta(delFiltro.filter((c) => c.estado === 'SUSPENDIDO')), d: 'Siguen sumando tiempo', href: `/inmuebles/casos?estado=SUSPENDIDO${qs}`, tono: 'neutro', icono: 'flag' },
  ].filter((a) => a.n > 0);
  const TONO: Record<string, string> = { rojo: 'bg-red-50 text-rojo', ambar: 'bg-amber-50 text-amber-700', neutro: 'bg-fondo text-tinta-suave' };
  const verReparto = !f.colab && (!f.equipo || f.equipo === 'CONTACTO');
  const ANALISIS: { id: Analisis; t: string }[] = [
    { id: 'pronostico', t: 'Pronóstico' },
    { id: 'cuellos', t: 'Cuellos de botella' },
    ...(verReparto ? [{ id: 'reparto' as const, t: 'Reparto de contacto' }] : []),
    { id: 'calor', t: 'Mapa de calor' },
    { id: 'flujo', t: 'Entradas y salidas' },
  ];
  const actual = ANALISIS.some((a) => a.id === analisis) ? analisis : 'pronostico';
  const titular = sel ? sel.nombre : f.equipo ? `Equipo de ${EQUIPO_NOMBRE[f.equipo].toLowerCase()}` : 'Toda la operación';
  const pctV = Math.round((venc / Math.max(1, contratosActivos)) * 100);
  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-borde bg-white p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight">{titular}{sel?.rol === 'COORDINADOR' && <span className="ml-2 align-middle text-xs font-normal text-tinta-tenue">(sus casos como abogada, vistos desde supervisión)</span>}</h2>
          <span className="text-sm text-tinta-tenue">{fmtLargo(hoy)}</span>
        </div>
        <p className="mt-1 max-w-4xl text-sm leading-relaxed text-tinta-suave">
          {pl(contratosActivos, 'contrato activo', 'contratos activos')} ({activos.length} PRG); <b className="text-rojo">{venc}</b> con el seguimiento vencido ({pctV} %).
          {ausenciasVigentes.length > 0 && !sel && <> Ausentes hoy: {ausenciasVigentes.map((a) => `${nombreUsuario(a.usuarioId)} (cubre ${nombreUsuario(a.reemplazoId).split(' ')[0]})`).join(', ')}.</>}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Link href={`/inmuebles/casos?vista=todos${qs}`}><Kpi etiqueta="Contratos activos" valor={miles(contratosActivos)} icono="layers" sub={`${miles(activos.length)} PRG`} /></Link>
          <Link href={`/inmuebles/casos?alerta=Seguimiento Vencido${qs}`}><Kpi etiqueta="Contratos vencidos" valor={venc} tono="rojo" icono="alert" sub={`${pctV} % de los activos · ${vencidos.length} PRG`} /></Link>
          <Kpi etiqueta="Gestiones hoy" valor={gHoy} tono="azul" icono="check" sub={sel ? 'registradas por esta persona' : 'registradas por el equipo'} />
          <Link href="/inmuebles/control?tab=tableros"><Kpi etiqueta={`ANS ${META_CONTRACTUAL} días vencido`} valor={ansV} tono={ansV ? 'rojo' : 'verde'} icono="shield" sub={`Por PRG · ${ansR} en riesgo (${TIEMPOS.riesgoAns} a ${META_CONTRACTUAL} días)`} /></Link>
        </div>
        {casos.length > 0 && alertasEquipo.length > 0 && <AlertasEquipo filas={alertasEquipo} onColab={(id) => setF({ ...f, colab: id })} />}
      </section>

      <div className="grid gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
        <Tarjeta titulo="Qué requiere atención" cuerpo="p-2">
          {alertas.length ? (
            <ul>
              {alertas.map((a) => (
                <li key={a.t}><Link href={a.href} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-fondo">
                  <span className={cx('grid h-8 w-8 shrink-0 place-items-center rounded-lg', TONO[a.tono])}><Icon n={a.icono} /></span>
                  <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{a.t}</span><span className="block truncate text-xs text-tinta-tenue">{a.d}{a.prg !== a.n ? ` · ${a.prg} PRG` : ''}</span></span>
                  <span className="text-lg font-semibold tabular-nums">{miles(a.n)}</span>
                </Link></li>
              ))}
            </ul>
          ) : <p className="p-3 text-sm text-tinta-suave">Nada pendiente fuera de lo normal.</p>}
          {facturar.length > 0 && !f.colab && <Link href="/inmuebles/control?tab=facturacion" className="mt-1 flex items-center justify-between rounded-lg border-t border-borde-suave px-2 py-2.5 text-sm hover:bg-fondo"><span className="text-tinta-suave">Listos para facturar: <b className="text-tinta">{facturar.length}</b></span><span className="font-medium text-verde">{pesos(facturar.reduce((s, c) => s + (c.honorarios ?? 0), 0))}</span></Link>}
        </Tarjeta>

        {sel ? (
          <div className="grid gap-5 lg:grid-cols-2">
            <Tarjeta titulo="Lo más urgente" cuerpo="p-0" acciones={<Link href={`/inmuebles/casos?vista=todos${qs}`} className="text-xs font-medium text-primario hover:underline">Ver todos sus casos</Link>}>
              <ColaTrabajo casos={activos.filter((c) => enCola(diag.get(c.codigo)!)).sort((a, b) => diag.get(b.codigo)!.puntaje - diag.get(a.codigo)!.puntaje)} max={8} />
            </Tarjeta>
            <Tarjeta titulo="Sus casos por actividad"><MisActividades casos={activos} diag={diag} qs={qs} /></Tarjeta>
          </div>
        ) : (
          <Tarjeta titulo="Cómo cumple cada colaborador" acciones={<Link href="/inmuebles/configuracion?tab=metas" className="text-xs font-medium text-primario hover:underline">Fijar metas</Link>} cuerpo="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-fondo text-left text-xs text-tinta-suave"><tr>{['Colaborador', 'Contratos activos', 'Contratos vencidos', 'Al día', 'Meta del mes', 'Pronóstico', 'Gestiones hoy'].map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}</tr></thead>
                <tbody>
                  {filas.map((x) => (
                    <tr key={x.u.id} onClick={() => setF({ ...f, colab: x.u.id })} className="cursor-pointer border-t border-borde-suave hover:bg-fondo">
                      <td className="px-4 py-2.5"><span className="font-medium text-primario">{x.u.nombre}</span>{x.aus && <Pildora className="ml-2 bg-amber-100 text-amber-800">Ausente</Pildora>}<div className="text-xs text-tinta-tenue">{x.u.grupo ? EQUIPO_NOMBRE[x.u.grupo] : ''}{x.u.rol === 'COORDINADOR' ? ' · abogada (coordina)' : ''}</div></td>
                      <td className="px-4 py-2.5 tabular-nums">{x.total}<div className="text-[10.5px] text-tinta-tenue">{x.prg} PRG</div></td>
                      <td className="px-4 py-2.5 tabular-nums"><span className={cx(x.v > 0 && 'font-semibold text-rojo')}>{x.v}</span><div className="text-[10.5px] text-tinta-tenue">{x.vPrg} PRG</div></td>
                      <td className="px-4 py-2.5"><div className="flex items-center gap-2"><div className="h-1.5 w-16 rounded-full bg-fondo"><div className="h-full rounded-full" style={{ width: `${x.alDia * 100}%`, background: x.alDia >= 0.8 ? '#0ca30c' : x.alDia >= 0.6 ? '#eda100' : '#d03b3b' }} /></div><span className="text-xs tabular-nums">{Math.round(x.alDia * 100)} %</span></div></td>
                      <td className="px-4 py-2.5"><div className="text-xs tabular-nums"><b>{x.logro}</b> / {x.meta} <span className="text-tinta-tenue">{x.u.grupo ? METRICA[x.u.grupo].nombre.toLowerCase() : ''}</span></div><div className="mt-1 h-1.5 w-20 rounded-full bg-fondo"><div className="h-full rounded-full" style={{ width: `${Math.min(100, (x.logro / Math.max(1, x.meta)) * 100)}%`, background: x.logro >= x.meta ? '#0ca30c' : '#7d6645' }} /></div></td>
                      <td className="px-4 py-2.5" title={x.ap?.motivos.join(' ') || 'Al ritmo actual cumple el ANS y la meta.'}>{x.ap && <Pildora className={x.ap.nivel === 'apoyo' ? 'bg-red-100 text-red-700' : x.ap.nivel === 'gestion' ? 'bg-orange-100 text-orange-800' : x.ap.nivel === 'atencion' ? 'bg-amber-100 text-amber-800' : 'bg-green-50 text-green-700'}>{x.ap.nivel === 'apoyo' ? 'Requiere apoyo' : x.ap.nivel === 'gestion' ? 'Falta de gestión' : x.ap.nivel === 'atencion' ? 'Atención' : 'Va bien'}</Pildora>}{x.ap && <div className="mt-0.5 text-[10.5px] text-tinta-tenue">proyecta {x.ap.metaProyectada}/{x.ap.meta}{x.ap.cumplimientoAns != null ? ` · ANS ${Math.round(x.ap.cumplimientoAns * 100)} %` : ''}</div>}</td>
                      <td className="px-4 py-2.5 tabular-nums">{x.g}</td>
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
            {ANALISIS.map((a) => <button key={a.id} onClick={() => setAnalisis(a.id)} className={cx('rounded-md px-2.5 py-1 font-medium', actual === a.id ? 'bg-primario text-white' : 'text-tinta-suave hover:text-tinta')}>{a.t}</button>)}
          </div>
        }>
          {actual === 'pronostico' && <PronosticoOperacion casos={activos} />}
          {actual === 'cuellos' && (cuellos.length
            ? <><BarrasH datos={cuellos} color={SERIE[1]} /><p className="mt-2 text-xs text-tinta-tenue">Actividades con más casos detenidos por encima de lo normal (más tiempo que 3 de cada 4 casos en esa actividad).</p></>
            : <p className="text-sm text-tinta-suave">No hay casos detenidos fuera de lo normal.</p>)}
          {actual === 'reparto' && <EquidadContacto />}
          {actual === 'calor' && <MapaCalorEquipo f={f} setF={setF} />}
          {actual === 'flujo' && <><Barras categorias={cortes} etiquetasX={cortes.map((k) => fmtCorto(k).replace(/ \d{4}$/, ''))} series={[{ id: 'cre', nombre: 'Asignados', color: SERIE[0] }, { id: 'fin', nombre: 'Radicaron mutación', color: SERIE[2] }]} valores={sem} /><p className="mt-2 text-xs text-tinta-tenue">Casos asignados por el banco frente a casos que radicaron la mutación, por semana.</p></>}
        </Tarjeta>
      </div>
    </div>
  );
}

/**
 * Alertas predictivas por persona, separadas por causa: sobrecarga (requiere apoyo) y falta de gestión (los contratos
 * requieren atención prioritaria). Cada tarjeta lista los contratos más desfasados: cuánto debía durar la actividad
 * según su ANS y cuánto lleva.
 */
function AlertasEquipo({ filas, onColab }: { filas: { u: Usuario; ap: PronosticoApoyo }[]; onColab: (id: string) => void }) {
  const grupos = [
    { nivel: 'apoyo' as const, titulo: 'Requieren apoyo por volumen de casos', sub: 'Gestionan al ritmo del equipo (o tienen más carga para su jornada) y aun así no alcanzan. Acción: redistribuir o asignar apoyo.', color: 'rojo', icono: 'users' },
    { nivel: 'gestion' as const, titulo: 'Contratos requieren atención prioritaria por falta de gestión', sub: 'Carga normal o baja frente al equipo, pero con menos gestión registrada: los contratos se atrasan. Acción: seguimiento a la persona.', color: 'naranja', icono: 'alert' },
  ];
  return (
    <div className="mt-5 space-y-5 border-t border-borde-suave pt-4">
      {grupos.map((g) => {
        const xs = filas.filter((x) => x.ap.nivel === g.nivel);
        if (!xs.length) return null;
        const rojo = g.color === 'rojo';
        return (
          <div key={g.nivel}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className={cx('grid h-7 w-7 place-items-center rounded-lg', rojo ? 'bg-red-50 text-rojo' : 'bg-orange-50 text-orange-700')}><Icon n={g.icono} className="h-4 w-4" /></span>
                <h3 className="text-sm font-semibold">{g.titulo}</h3>
                <span className={cx('rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white', rojo ? 'bg-rojo' : 'bg-orange-600')}>{xs.length}</span>
              </div>
              <span className="text-xs text-tinta-tenue" title="Pronóstico con sus casos activos, su jornada y lo que cerró y gestionó en las últimas 4 semanas, comparado con la mediana de su equipo.">{g.sub} <Icon n="help" className="inline h-3.5 w-3.5 align-[-2px]" /></span>
            </div>
            <div className="mt-3 grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]">
              {xs.map(({ u, ap }) => {
                const ans = ap.cumplimientoAns == null ? null : Math.round(ap.cumplimientoAns * 100);
                const ini = u.nombre.split(' ').slice(0, 2).map((s) => s[0]).join('');
                return (
                  <div key={u.id} className={cx('flex flex-col rounded-xl border border-borde border-l-4 bg-white p-3', rojo ? 'border-l-rojo' : 'border-l-orange-500')}>
                    <button type="button" onClick={() => onColab(u.id)} title={ap.motivos.join(' ')} className="flex items-center gap-2.5 text-left">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-fondo text-xs font-semibold text-tinta-suave">{ini}</span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-tinta hover:text-primario">{u.nombre}</span>
                        <span className="block truncate text-[11px] text-tinta-tenue">{u.grupo ? EQUIPO_NOMBRE[u.grupo] : ''} · {ap.activos} activos{ap.jornada < 1 ? ` · jornada ${Math.round(ap.jornada * 100)} %` : ''}</span>
                      </span>
                    </button>
                    <div className="mt-3 grid grid-cols-4 gap-1.5 border-t border-borde-suave pt-2.5 text-center">
                      {[
                        { t: 'Carga', v: `${Math.round(ap.cargaRelativa * 100)} %`, mal: ap.cargaRelativa >= 1.2, s: 'vs. equipo' },
                        { t: 'Gestión', v: `${Math.round(ap.gestionRelativa * 100)} %`, mal: ap.gestionRelativa < 0.8, s: 'vs. equipo' },
                        { t: 'ANS', v: ans == null ? '—' : `${ans} %`, mal: ans != null && ans < 80, s: 'en plazo' },
                        { t: 'Meta', v: `${ap.metaProyectada}/${ap.meta}`, mal: ap.metaProyectada < ap.meta * 0.9, s: 'proyectada' },
                      ].map((k) => (
                        <div key={k.t}>
                          <div className="text-[10px] font-medium uppercase tracking-wide text-tinta-tenue">{k.t}</div>
                          <div className={cx('text-base font-semibold tabular-nums', k.mal ? (rojo ? 'text-rojo' : 'text-orange-700') : 'text-tinta')}>{k.v}</div>
                          <div className="text-[10px] text-tinta-tenue">{k.s}</div>
                        </div>
                      ))}
                    </div>
                    {ap.atrasados.length > 0 && (
                      <div className="mt-2.5 border-t border-borde-suave pt-2">
                        <div className="mb-1 flex items-baseline justify-between text-[10.5px] font-medium uppercase tracking-wide text-tinta-tenue"><span>Contratos más desfasados</span><span>{ap.atrasados.length} fuera del ANS</span></div>
                        <ul className="space-y-1.5">
                          {ap.atrasados.slice(0, 3).map((a) => (
                            <li key={a.codigo} className="text-[11.5px] leading-tight">
                              <div className="flex items-baseline justify-between gap-2"><Link href={`/inmuebles/caso?id=${a.codigo}`} className="font-medium text-primario hover:underline">Contrato {a.contrato}</Link><b className={cx('tabular-nums', rojo ? 'text-rojo' : 'text-orange-700')}>+{a.desfase} d</b></div>
                              <div className="truncate text-[10.5px] text-tinta-tenue" title={a.actividad}>{a.actividad} · debía {a.debia} d, lleva {a.lleva} d</div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <button type="button" onClick={() => onColab(u.id)} className="mt-2 self-start text-[11px] font-medium text-primario hover:underline">Analizar a {u.nombre.split(' ')[0]} →</button>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
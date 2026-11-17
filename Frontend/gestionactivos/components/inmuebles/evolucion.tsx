'use client';
import { META_CONTRACTUAL } from '@/lib/inmuebles/dominio/indicadores';
import { prgActual } from '@/lib/inmuebles/dominio/motor';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ACT, ACTIVIDADES, ETAPAS_BIZAGI, etapaBizagi, RESPONSABLE_NOMBRE } from '@/lib/inmuebles/dominio/actividades';
import { aDia, deDia, fmt } from '@/lib/inmuebles/dominio/calendario';
import { actividadEnFecha, cortesPeriodo, cortesRango, diasEnActividad, estadoEnFecha, movimientosEntre, type Escala } from '@/lib/inmuebles/dominio/evolucion';
import type { Caso } from '@/lib/inmuebles/dominio/tipos';
import { descargarXlsx } from '@/lib/inmuebles/datos/excel';
import { useDatos } from '@/components/inmuebles/store';
import { ACTOR_COLOR, BarrasH, Lineas, SERIE } from './graficos';
import { Boton, cx, Icon, num, Pildora, Tarjeta, QuitarFiltros } from './ui';

type Universo = 'activos' | 'EN TRÁMITE' | 'SUSPENDIDO' | 'FINALIZADO';
const UNIVERSOS: [Universo, string][] = [['activos', 'Todos los activos'], ['EN TRÁMITE', 'En trámite'], ['SUSPENDIDO', 'Suspendidos'], ['FINALIZADO', 'Finalizados con mutación radicada']];
const ESTACIONADO = 30; // días calendario

/** Variación con flecha: ▲ sube (más casos en el proceso), ▼ baja. */
export const Variacion = ({ antes, ahora, invertir = false, sufijo = '' }: { antes: number; ahora: number; invertir?: boolean; sufijo?: string }) => {
  const d = ahora - antes; const p = antes ? d / antes : null;
  const bueno = invertir ? d > 0 : d < 0;
  if (!d) return <span className="text-xs text-tinta-tenue">= sin cambio</span>;
  return <span className={cx('inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums', bueno ? 'text-green-700' : 'text-red-700')}>{d > 0 ? '▲' : '▼'} {p == null ? `${d > 0 ? '+' : ''}${d}` : `${Math.abs(Math.round(p * 1000) / 10)} %`}{sufijo}</span>;
};

const rango = (ini: string, fin: string) => `${fmt(ini)} – ${fmt(fin)}`;

/**
 * Evolución de casos para el banco y la coordinación: cómo se movilizan los casos semana a semana (lunes a lunes),
 * por quincena o por mes. Por defecto compara los 2 últimos periodos; se puede ampliar. Permite hacer zoom en los
 * casos que se movieron y en los estacionados más de 30 días por actividad, para que el banco ayude a movilizarlos.
 */
export function EvolucionCasos({ casos, modo, hasta }: { casos: Caso[]; modo: 'gpa' | 'banco'; /** Fecha final de la evolución (sale del filtro de año/mes). */ hasta?: string }) {
  const { hoy, derivados } = useDatos();
  const [escala, setEscala] = useState<Escala>('semana');
  const [n, setN] = useState(2);
  // Rango opcional: si se eligen las dos fechas, manda sobre «Periodos».
  const [rIni, setRIni] = useState('');
  const [rFin, setRFin] = useState('');
  const conRango = !!rIni && !!rFin && rIni < rFin;
  const [universo, setUniverso] = useState<Universo>('activos');
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set());
  const [zoom, setZoom] = useState<{ tipo: 'mov' | 'est' | 'celda' | 'lista'; clave?: string; i?: number; titulo?: string; lista?: Caso[] } | null>(null);
  const corte = hasta && hasta < hoy ? hasta : hoy;
  const cortes = useMemo(() => (conRango ? cortesRango(escala, rIni, rFin > hoy ? hoy : rFin) : cortesPeriodo(escala, n, corte)), [escala, n, corte, conRango, rIni, rFin, hoy]);
  const enUni = (c: Caso, f: string) => { const e = estadoEnFecha(c, f); return !!e && (universo === 'activos' || e === universo) ? e : null; };
  // Matriz caso × corte → actividad (o null si no está en el universo en esa fecha)
  const matriz = useMemo(() => casos.map((c) => ({ c, acts: cortes.map((f) => (enUni(c, f) ? actividadEnFecha(c, f) : null)) })), [casos, cortes, universo]);
  const total = (i: number) => matriz.filter((m) => m.acts[i]).length;
  const ultimo = cortes.length - 1;
  const iniUlt = cortes[ultimo - 1], finUlt = cortes[ultimo], iniAnt = cortes[ultimo - 2] ?? deDia(aDia(cortes[ultimo - 1]) - (aDia(finUlt) - aDia(iniUlt)));
  const enUniverso = new Set(matriz.filter((m) => m.acts[ultimo] || m.acts[ultimo - 1]).map((m) => m.c.codigo));
  const movUlt = useMemo(() => movimientosEntre(casos.filter((c) => enUniverso.has(c.codigo)), iniUlt, finUlt), [casos, iniUlt, finUlt, universo]);
  const movAnt = useMemo(() => movimientosEntre(casos.filter((c) => enUniverso.has(c.codigo)), iniAnt, iniUlt), [casos, iniAnt, iniUlt, universo]);
  const casosMovUlt = new Set(movUlt.map((m) => m.caso.codigo)).size, casosMovAnt = new Set(movAnt.map((m) => m.caso.codigo)).size;
  const nuevos = matriz.filter((m) => m.acts[ultimo] && !m.acts[ultimo - 1]).length;
  const salieron = matriz.filter((m) => !m.acts[ultimo] && m.acts[ultimo - 1]).length;
  // Estacionados: llevan más de 30 días calendario en la misma actividad al último corte
  const estacionados = matriz.filter((m) => m.acts[ultimo] && diasEnActividad(m.c, finUlt) > ESTACIONADO).map((m) => ({ c: m.c, a: m.acts[ultimo]!, dias: diasEnActividad(m.c, finUlt) }));
  const estAnt = matriz.filter((m) => m.acts[ultimo - 1] && diasEnActividad(m.c, iniUlt) > ESTACIONADO).length;
  const estPorAct = ACTIVIDADES.map((a) => ({ a, l: estacionados.filter((e) => e.a === a.id) })).filter((x) => x.l.length).sort((x, y) => y.l.length - x.l.length);
  // Filas: etapa Bizagi → actividades
  const filas = ETAPAS_BIZAGI.map((eb) => {
    const ids = ACTIVIDADES.filter((a) => etapaBizagi(a.id) === eb && a.id !== 'mutacion-finalizada').map((a) => a.id);
    const conteo = (ids2: string[]) => cortes.map((_, i) => matriz.filter((m) => m.acts[i] && ids2.includes(m.acts[i]!)).length);
    return { eb, conteo: conteo(ids), acts: ids.map((id) => ({ id, conteo: conteo([id]), mov: movUlt.filter((m) => m.a === id).length })).filter((x) => x.conteo.some(Boolean)) };
  });
  const etiq = (i: number) => (escala === 'mes' ? fmt(deDia(aDia(cortes[i]) - 1)).slice(3) : fmt(cortes[i]).slice(0, 5));
  const hrefCaso = (c: Caso) => (modo === 'banco' ? `/banco?caso=${c.codigo}` : `/inmuebles/caso?id=${c.codigo}`);
  const listaZoom: { c: Caso; detalle: string }[] = !zoom ? [] : zoom.tipo === 'mov' ? movUlt.filter((m) => !zoom.clave || m.a === zoom.clave).map((m) => ({ c: m.caso, detalle: `${fmt(m.fecha)} · ${m.de ? ACT[m.de].nombre : 'Nuevo'} → ${ACT[m.a].nombre}` }))
    : zoom.tipo === 'est' ? estacionados.filter((e) => !zoom.clave || e.a === zoom.clave).sort((a, b) => b.dias - a.dias).map((e) => ({ c: e.c, detalle: `${e.dias} días en ${ACT[e.a].nombre} · ${RESPONSABLE_NOMBRE[ACT[e.a].responsable]}` }))
    : zoom.tipo === 'lista' ? (zoom.lista ?? []).map((c) => ({ c, detalle: `${ACT[c.actividadId].nombre} · ${RESPONSABLE_NOMBRE[ACT[c.actividadId].responsable]}` }))
    : matriz.filter((m) => m.acts[zoom.i!] && (ACT[zoom.clave!] ? m.acts[zoom.i!] === zoom.clave : etapaBizagi(m.acts[zoom.i!]!) === zoom.clave)).map((m) => ({ c: m.c, detalle: `${ACT[m.acts[zoom.i!]!].nombre} al ${fmt(cortes[zoom.i!])}` }));
  const abrirZoom = (z: NonNullable<typeof zoom>) => { setZoom(z); setTimeout(() => document.getElementById('zoom-evolucion')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); };

  // Análisis inteligente: qué está pasando y qué hacer (con botón para ver los casos de cada hallazgo).
  const hallazgos = useMemo(() => {
    const H: { nivel: 'alta' | 'media' | 'ok'; texto: string; paso: string; ver?: () => void }[] = [];
    const ahora = total(ultimo), antes = total(ultimo - 1);
    if (antes) {
      const v = (ahora - antes) / antes;
      if (v > 0.05) H.push({ nivel: 'media', texto: `El inventario en proceso creció ${Math.round(v * 100)} % (de ${antes} a ${ahora}): entraron ${nuevos} y salieron ${salieron}.`, paso: 'Revisar capacidad del equipo y priorizar los casos más antiguos para que salgan más de los que entran.' });
      else if (v < -0.05) H.push({ nivel: 'ok', texto: `El inventario bajó ${Math.round(-v * 100)} % (de ${antes} a ${ahora}).`, paso: 'Buen ritmo de salida: mantener el foco en los estacionados.' });
    }
    const tasa = antes ? casosMovUlt / antes : 0;
    if (antes && tasa < 0.2) H.push({ nivel: 'alta', texto: `Solo el ${Math.round(tasa * 100)} % de los casos cambió de actividad en el periodo (${casosMovUlt} de ${antes}).`, paso: 'Hay poca movilización: revisar con cada responsable los casos sin avance y registrar la gestión del día.', ver: () => abrirZoom({ tipo: 'est' }) });
    const top = estPorAct[0];
    if (top) {
      const resp = ACT[top.a.id].responsable;
      const paso = resp === 'BANCO' ? `Escalar con Bancolombia (finainmu@bancolombia.com.co) los ${top.l.length} casos de «${top.a.nombre}» para que respondan.`
        : resp === 'LOCATARIO' ? `Enviar recordatorio (plantilla 2) y agendar llamada a los ${top.l.length} locatarios de «${top.a.nombre}»; si no responden, escalar al banco.`
        : resp === 'NOTARIA' ? `Llamar a las notarías de los ${top.l.length} casos de «${top.a.nombre}» y dejar constancia.`
        : resp === 'REGISTRO' ? `Hacer seguimiento al turno en la ORIP y enviar la plantilla 8.1 a los ${top.l.length} casos de «${top.a.nombre}».`
        : resp === 'CATASTRO' ? `Seguimiento urgente con catastro de los ${top.l.length} casos de «${top.a.nombre}».`
        : `Priorizar con el equipo los ${top.l.length} casos de «${top.a.nombre}» (depende de GPA).`;
      H.push({ nivel: 'alta', texto: `«${top.a.nombre}» concentra ${top.l.length} casos detenidos más de ${ESTACIONADO} días (en manos de ${RESPONSABLE_NOMBRE[resp].toLowerCase()}).`, paso, ver: () => abrirZoom({ tipo: 'est', clave: top.a.id }) });
    }
    const crec = filas.map((f) => ({ eb: f.eb, d: f.conteo[ultimo] - f.conteo[ultimo - 1] })).sort((a, b) => b.d - a.d)[0];
    if (crec && crec.d > 0) H.push({ nivel: 'media', texto: `La etapa «${crec.eb}» sumó ${crec.d} casos frente al periodo anterior.`, paso: 'Puede volverse cuello de botella: revisar quién tiene esos casos y si hace falta reforzar.', ver: () => abrirZoom({ tipo: 'celda', clave: crec.eb, i: ultimo }) });
    const enUlt = matriz.filter((m) => m.acts[ultimo]).map((m) => m.c);
    const riesgo = enUlt.filter((c) => derivados.get(c.codigo)?.pronostico?.riesgo === 'alto' && (derivados.get(c.codigo)?.ans.diasCalendario ?? 0) <= META_CONTRACTUAL);
    if (riesgo.length) H.push({ nivel: 'alta', texto: `Pronóstico: ${riesgo.length} casos que hoy están dentro del ANS pasarían los ${META_CONTRACTUAL} días al ritmo actual.`, paso: 'Adelantar lo que depende de GPA en esos casos y anticipar al banco los que dependen de terceros.', ver: () => abrirZoom({ tipo: 'lista', titulo: 'Casos que pasarían los 90 días (pronóstico)', lista: riesgo }) });
    if (!H.length) H.push({ nivel: 'ok', texto: 'Sin novedades relevantes en el periodo.', paso: 'Mantener el seguimiento.' });
    return H;
  }, [matriz, cortes, estacionados.length, casosMovUlt, derivados]);
  const exportar = () => descargarXlsx(`evolucion_${escala}_${finUlt}.xlsx`, [
    { nombre: 'Evolución', filas: [['Etapa Bizagi / actividad', ...cortes.map((_, i) => `Corte ${fmt(cortes[i])}`), 'Variación último periodo'], ...filas.flatMap((f) => [[f.eb, ...f.conteo, f.conteo[ultimo] - f.conteo[ultimo - 1]], ...f.acts.map((a) => [`   ${ACT[a.id].nombre}`, ...a.conteo, a.conteo[ultimo] - a.conteo[ultimo - 1]])]), ['TOTAL', ...cortes.map((_, i) => total(i)), total(ultimo) - total(ultimo - 1)]] },
    { nombre: 'Movimientos', filas: [['Fecha', 'Caso', 'Contrato', 'Locatario', 'De', 'A'], ...movUlt.map((m) => [m.fecha, m.caso.codigo, m.caso.contratos.join(' - '), m.caso.locatario, m.de ? ACT[m.de].nombre : 'Nuevo', ACT[m.a].nombre])] },
    { nombre: `Detenidos +${ESTACIONADO}d`, filas: [['Caso', 'Contrato', 'Locatario', 'Actividad', 'Responsable', 'Días'], ...estacionados.map((e) => [e.c.codigo, e.c.contratos.join(' - '), e.c.locatario, ACT[e.a].nombre, RESPONSABLE_NOMBRE[ACT[e.a].responsable], e.dias])] },
  ]);
  const tarjeta = (t: string, v: number, antes: number | null, sub: React.ReactNode, onClick?: () => void, invertir = false) => (
    <button onClick={onClick} disabled={!onClick} className={cx('rounded-xl border border-borde bg-white p-4 text-left', onClick && 'hover:border-primario hover:shadow-sm')}>
      <div className="text-xs font-medium text-tinta-suave">{t}</div>
      <div className="mt-1 flex items-baseline gap-2"><span className="text-2xl font-semibold tabular-nums">{num(v)}</span>{antes != null && <Variacion antes={antes} ahora={v} invertir={invertir} />}</div>
      <div className="mt-1 text-[11px] text-tinta-tenue">{sub}</div>
    </button>
  );
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-borde bg-white px-4 py-3">
        <div className="flex rounded-lg border border-borde p-0.5 text-xs">{([['semana', 'Semanal'], ['quincena', 'Quincenal'], ['mes', 'Mensual']] as const).map(([id, t]) => <button key={id} onClick={() => setEscala(id)} className={cx('rounded-md px-3 py-1 font-medium', escala === id ? 'bg-primario text-white' : 'text-tinta-suave')}>{t}</button>)}</div>
        <div className="flex items-center gap-1 text-xs"><span className="text-tinta-tenue">Periodos:</span>{[2, 4, 8, 12, 26].map((k) => <button key={k} onClick={() => setN(k)} className={cx('rounded-full px-2.5 py-1 font-medium', n === k ? 'bg-tinta text-white' : 'bg-fondo text-tinta-suave')}>{k === 2 ? 'Últimos 2' : k}</button>)}</div>
        <div className="flex flex-wrap gap-1 text-xs">{UNIVERSOS.map(([id, t]) => <button key={id} onClick={() => setUniverso(id)} className={cx('rounded-full px-2.5 py-1 font-medium', universo === id ? 'bg-primario-suave text-primario ring-1 ring-primario' : 'bg-fondo text-tinta-suave')}>{t}</button>)}</div>
        <div className="flex items-center gap-1.5 text-xs"><span className="text-tinta-tenue">Rango:</span><input type="date" aria-label="Fecha inicial" value={rIni} max={rFin || hoy} onChange={(e) => setRIni(e.target.value)} className="rounded-md border border-borde px-2 py-1" /><span className="text-tinta-tenue">a</span><input type="date" aria-label="Fecha final" value={rFin} min={rIni} max={hoy} onChange={(e) => setRFin(e.target.value)} className="rounded-md border border-borde px-2 py-1" /></div>
        <QuitarFiltros activo={escala !== 'semana' || n !== 2 || universo !== 'activos' || !!rIni || !!rFin} onClick={() => { setEscala('semana'); setN(2); setUniverso('activos'); setRIni(''); setRFin(''); }} />
        <Boton v="secundario" icono="download" className="ml-auto" onClick={exportar}>Descargar</Boton>
      </div>
      <p className="rounded-lg bg-fondo px-3 py-2 text-[11px] text-tinta-suave"><b className="text-tinta">Cómo se lee:</b> el % compara los 2 últimos periodos {escala === 'mes' ? 'mensuales' : `con corte de lunes a lunes (${escala === 'quincena' ? 'quincenas' : 'semanas'})`}: <b className="text-tinta">{rango(iniUlt, finUlt)}</b> frente a <b className="text-tinta">{rango(iniAnt, iniUlt)}</b>. ▲ más casos en proceso · ▼ menos casos. Universo: {UNIVERSOS.find((u) => u[0] === universo)![1].toLowerCase()} (los finalizados cuentan mientras la mutación esté pendiente o radicada).</p>
      <Tarjeta titulo="Análisis y pasos a seguir">
        <ul className="space-y-2">
          {hallazgos.map((h, i) => (
            <li key={i} className={cx('flex flex-wrap items-start gap-3 rounded-lg border p-3 text-sm', h.nivel === 'alta' ? 'border-red-200 bg-red-50/50' : h.nivel === 'media' ? 'border-amber-200 bg-amber-50/50' : 'border-green-200 bg-green-50/50')}>
              <Icon n={h.nivel === 'ok' ? 'check' : 'alert'} className={cx('mt-0.5 h-4 w-4 shrink-0', h.nivel === 'alta' ? 'text-rojo' : h.nivel === 'media' ? 'text-amber-700' : 'text-verde')} />
              <div className="min-w-[240px] flex-1"><div className="font-medium">{h.texto}</div><div className="text-xs text-tinta-suave"><b>Paso a seguir:</b> {h.paso}</div></div>
              {h.ver && <button onClick={h.ver} className="text-xs font-medium text-primario hover:underline">Ver los casos</button>}
            </li>
          ))}
        </ul>
      </Tarjeta>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {tarjeta('Casos en proceso al corte', total(ultimo), total(ultimo - 1), `al ${fmt(finUlt)}`)}
        {tarjeta('Casos que se movieron', casosMovUlt, casosMovAnt, 'cambiaron de actividad en el periodo · ver cuáles', () => abrirZoom({ tipo: 'mov' }), true)}
        {tarjeta('Entraron', nuevos, null, 'nuevos en el universo en el periodo')}
        {tarjeta('Salieron', salieron, null, 'mutación finalizada, desistidos o cambio de estado')}
        {tarjeta(`Detenidos +${ESTACIONADO} días`, estacionados.length, estAnt, 'misma actividad hace más de 30 días · ver cuáles', () => abrirZoom({ tipo: 'est' }))}
      </div>
      {n > 2 && (
        <Tarjeta titulo="Tendencia">
          <Lineas categorias={cortes} etiquetasX={cortes.map((_, i) => etiq(i))} series={[{ id: 't', nombre: 'En proceso', color: SERIE[0], valores: cortes.map((_, i) => total(i)) }, { id: 'e', nombre: `Estacionados +${ESTACIONADO} d`, color: SERIE[7], valores: cortes.map((f, i) => matriz.filter((m) => m.acts[i] && diasEnActividad(m.c, f) > ESTACIONADO).length) }]} alto={200} />
        </Tarjeta>
      )}
      <Tarjeta titulo="Evolución por etapa Bizagi y actividad" cuerpo="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-fondo text-xs text-tinta-suave"><tr><th className="sticky left-0 bg-fondo px-4 py-2 text-left font-medium">Etapa Bizagi / actividad</th>{cortes.map((c, i) => <th key={c} className="px-2 py-2 text-right font-medium" title={`Corte ${fmt(c)}`}>{etiq(i)}</th>)}<th className="px-3 py-2 text-right font-medium">Variación</th><th className="px-3 py-2 text-right font-medium" title="Casos que llegaron a esa actividad en el último periodo">Llegaron en el periodo</th></tr></thead>
            <tbody>
              {filas.map((f) => (
                <FilaEtapa key={f.eb} f={f} abierta={abiertas.has(f.eb)} onToggle={() => { const s = new Set(abiertas); s.has(f.eb) ? s.delete(f.eb) : s.add(f.eb); setAbiertas(s); }} ultimo={ultimo} onZoom={(clave, i) => abrirZoom({ tipo: 'celda', clave, i })} onMov={(clave) => abrirZoom({ tipo: 'mov', clave })} />
              ))}
              <tr className="border-t border-borde bg-fondo font-semibold"><td className="sticky left-0 bg-fondo px-4 py-2">TOTAL</td>{cortes.map((_, i) => <td key={i} className="px-2 py-2 text-right tabular-nums">{num(total(i))}</td>)}<td className="px-3 py-2 text-right"><Variacion antes={total(ultimo - 1)} ahora={total(ultimo)} /></td><td className="px-3 py-2 text-right tabular-nums">{num(movUlt.length)}</td></tr>
            </tbody>
          </table>
        </div>
      </Tarjeta>
      <Tarjeta titulo={`Alerta de estacionalidad: casos con más de ${ESTACIONADO} días en la misma actividad`}>
        {estPorAct.length ? <BarrasH datos={estPorAct.map((x) => ({ etiqueta: x.a.nombre, valor: x.l.length, sub: RESPONSABLE_NOMBRE[x.a.responsable], color: ACTOR_COLOR[x.a.responsable], clave: x.a.id }))} onClick={(clave) => abrirZoom({ tipo: 'est', clave })} /> : <p className="text-sm text-tinta-suave">No hay casos estacionados más de {ESTACIONADO} días.</p>}
      </Tarjeta>
      {zoom && (
        <div id="zoom-evolucion">
        <Tarjeta titulo={zoom.tipo === 'lista' ? `${zoom.titulo} · ${listaZoom.length}` : zoom.tipo === 'mov' ? `Casos que se movieron · ${rango(iniUlt, finUlt)}${zoom.clave ? ` · ${ACT[zoom.clave].nombre}` : ''}` : zoom.tipo === 'est' ? `Estacionados más de ${ESTACIONADO} días${zoom.clave ? ` · ${ACT[zoom.clave].nombre}` : ''}` : `${ACT[zoom.clave!]?.nombre ?? zoom.clave} · corte ${fmt(cortes[zoom.i!])}`} acciones={<button onClick={() => setZoom(null)} className="text-xs font-medium text-primario hover:underline">Cerrar</button>} cuerpo="p-0">
          <ul className="max-h-[360px] divide-y divide-borde-suave overflow-auto">
            {listaZoom.slice(0, 300).map((x, i) => <li key={x.c.codigo + i} className="flex flex-wrap items-center gap-3 px-4 py-2 text-sm"><Link href={hrefCaso(x.c)} className="w-28 font-semibold text-primario hover:underline">{x.c.contratos[0] ?? x.c.codigo}<span className="block text-[10px] font-normal text-tinta-tenue">{prgActual(x.c)}</span></Link><span className="min-w-[180px] flex-1 truncate">{x.c.locatario}</span><span className="text-xs text-tinta-suave">{x.detalle}</span></li>)}
            {!listaZoom.length && <li className="px-4 py-4 text-sm text-tinta-suave">Sin casos.</li>}
          </ul>
        </Tarjeta>
        </div>
      )}
    </div>
  );
}

function FilaEtapa({ f, abierta, onToggle, ultimo, onZoom, onMov }: { f: { eb: string; conteo: number[]; acts: { id: string; conteo: number[]; mov: number }[] }; abierta: boolean; onToggle: () => void; ultimo: number; onZoom: (clave: string, i: number) => void; onMov: (clave: string) => void }) {
  const celda = (v: number, clave: string, i: number) => <td key={i} className="px-2 py-2 text-right tabular-nums">{v ? <button className="hover:text-primario hover:underline" onClick={() => onZoom(clave, i)}>{num(v)}</button> : <span className="text-tinta-tenue">·</span>}</td>;
  return (
    <>
      <tr className="border-t border-borde-suave bg-white font-medium">
        <td className="sticky left-0 bg-white px-4 py-2"><span className="flex items-center gap-1"><button onClick={onToggle} className="rounded p-0.5 hover:bg-fondo" aria-label={abierta ? 'Plegar actividades' : 'Ver actividades'} title={abierta ? 'Plegar actividades' : 'Ver actividades'}><Icon n={abierta ? 'down' : 'right'} className="h-3.5 w-3.5" /></button><button onClick={() => onZoom(f.eb, ultimo)} className="text-left hover:text-primario hover:underline" title="Ver los casos de esta etapa al último corte">{f.eb}</button></span></td>
        {f.conteo.map((v, i) => celda(v, f.eb, i))}
        <td className="px-3 py-2 text-right"><Variacion antes={f.conteo[ultimo - 1]} ahora={f.conteo[ultimo]} /></td>
        <td className="px-3 py-2 text-right tabular-nums">{f.acts.reduce((s, a) => s + a.mov, 0) || ''}</td>
      </tr>
      {abierta && f.acts.map((a) => (
        <tr key={a.id} className="border-t border-borde-suave text-tinta-suave">
          <td className="sticky left-0 bg-white py-1.5 pl-9 pr-4 text-[13px]"><button onClick={() => onZoom(a.id, ultimo)} className="text-left hover:text-primario hover:underline" title="Ver los casos de esta actividad al último corte">{ACT[a.id].nombre}</button> <Pildora className="ml-1 bg-fondo text-[10px]">{RESPONSABLE_NOMBRE[ACT[a.id].responsable]}</Pildora></td>
          {a.conteo.map((v, i) => celda(v, a.id, i))}
          <td className="px-3 py-1.5 text-right"><Variacion antes={a.conteo[ultimo - 1]} ahora={a.conteo[ultimo]} /></td>
          <td className="px-3 py-1.5 text-right tabular-nums">{a.mov ? <button className="hover:text-primario hover:underline" onClick={() => onMov(a.id)}>{a.mov}</button> : ''}</td>
        </tr>
      ))}
    </>
  );
}


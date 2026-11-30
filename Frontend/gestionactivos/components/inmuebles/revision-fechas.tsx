'use client';
import { useMemo, useState, useEffect } from 'react';
import { descargarXlsx } from '@/lib/inmuebles/datos/excel';
import { dudasPendientes, ORDEN_HITOS, type DecisionFecha } from '@/lib/inmuebles/datos/coherencia-fechas';
import { ACT } from '@/lib/inmuebles/dominio/actividades';
import { fmt } from '@/lib/inmuebles/dominio/calendario';
import type { Caso, DudaFecha } from '@/lib/inmuebles/dominio/tipos';
import { useDatos } from '@/components/inmuebles/store';
import { avisar, Boton, cx, Entrada, Kpi, num, Pildora, Selector, Tarjeta, Vacio } from './ui';

const FUENTE: Record<NonNullable<DudaFecha['fuente']>, string> = { TRAZABILIDAD: 'Según la trazabilidad', DIA_MES: 'Día y mes invertidos', ANIO: 'Error de año' };
type Fila = { caso: Caso; duda: DudaFecha };

/**
 * Revisión de fechas del cargue inicial: la plataforma hila las fechas con la trazabilidad y propone, pero la
 * coordinación decide. Nada cambia hasta que se aprueba y la fecha original de la base siempre queda registrada.
 */
export function RevisionFechas() {
  const { casos, resolverFechas } = useDatos();
  const [estado, setEstado] = useState<'pendiente' | 'resuelta'>('pendiente');
  const [fuente, setFuente] = useState('');
  const [tipo, setTipo] = useState('');
  const [hito, setHito] = useState('');
  const [abierto, setAbierto] = useState<string | null>(null);
  const [manual, setManual] = useState<Record<string, string>>({});
  const [n, setN] = useState(100);
  const [confirma, setConfirma] = useState<'PROPUESTA' | 'ORIGINAL' | null>(null);
  const todas = useMemo<Fila[]>(() => casos.flatMap((caso) => (caso.revisionFechas ?? []).map((duda) => ({ caso, duda }))), [casos]);
  const pendientes = todas.filter((x) => !x.duda.resolucion);
  const conPropuesta = pendientes.filter((x) => x.duda.propuesta).length;
  const casosPend = casos.filter((c) => dudasPendientes(c).length).length;
  const hitos = useMemo(() => [...new Map(todas.map((x) => [x.duda.hito, x.duda.etiqueta])).entries()], [todas]);
  const vis = todas.filter(({ duda: d }) => (estado === 'pendiente' ? !d.resolucion : !!d.resolucion)
    && (!tipo || d.tipo === tipo) && (!hito || d.hito === hito)
    && (!fuente || (fuente === 'SIN' ? !d.fuente : d.fuente === fuente)));
  const decidir = (filas: Fila[], accion: DecisionFecha['accion'], fecha?: string) => {
    const porCaso = new Map<string, DecisionFecha[]>();
    for (const { caso, duda } of filas) porCaso.set(caso.codigo, [...(porCaso.get(caso.codigo) ?? []), { id: duda.id, accion, fecha }]);
    resolverFechas([...porCaso.entries()].map(([codigo, decisiones]) => ({ codigo, decisiones })));
  };
  if (!todas.length) return <Tarjeta><Vacio titulo="Sin fechas por revisar" texto="Cuando el cargue inicial encuentre fechas que no cuadran, aparecerán aquí para que las apruebes." icono="check" /></Tarjeta>;
  const aplicables = vis.filter((x) => !x.duda.resolucion && x.duda.propuesta);
  const pendVis = vis.filter((x) => !x.duda.resolucion);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi etiqueta="Casos por revisar" valor={num(casosPend)} tono={casosPend ? 'ambar' : 'verde'} icono="layers" />
        <Kpi etiqueta="Fechas por decidir" valor={num(pendientes.length)} tono={pendientes.length ? 'ambar' : 'verde'} icono="clock" />
        <Kpi etiqueta="Con propuesta" valor={num(conPropuesta)} icono="check" />
        <Kpi etiqueta="Ya decididas" valor={num(todas.length - pendientes.length)} tono="verde" icono="flag" />
      </div>
      <Tarjeta titulo="Revisión de fechas del cargue" cuerpo="p-0"
        acciones={<Boton v="secundario" icono="download" onClick={() => descargarXlsx('revision_fechas_cargue.xlsx', [{ nombre: 'Fechas', filas: [['CÓDIGO', 'FECHA', 'PROBLEMA', 'EN LA BASE', 'PROPUESTA', 'ORIGEN', 'DECISIÓN', 'FECHA FINAL'], ...vis.map(({ caso, duda: d }) => [caso.codigo, d.etiqueta, d.tipo === 'ANTES_ASIGNACION' ? 'Antes de la asignación' : 'Fuera de orden', d.original, d.propuesta ?? '', d.fuente ? FUENTE[d.fuente] : '', d.resolucion?.accion ?? 'Pendiente', d.resolucion?.fecha ?? ''])], anchos: [12, 34, 22, 12, 12, 22, 12, 12] }])}>Descargar lista</Boton>}>
        <div className="flex flex-wrap items-center gap-2 border-b border-borde-suave px-4 py-3">
          <Selector value={estado} onChange={(e) => { setEstado(e.target.value as typeof estado); setN(100); }} className="w-40" aria-label="Estado"><option value="pendiente">Por decidir</option><option value="resuelta">Ya decididas</option></Selector>
          <Selector value={tipo} onChange={(e) => { setTipo(e.target.value); setN(100); }} className="w-52" aria-label="Problema"><option value="">Todos los problemas</option><option value="ANTES_ASIGNACION">Antes de la asignación</option><option value="DESORDEN">Etapas fuera de orden</option></Selector>
          <Selector value={fuente} onChange={(e) => { setFuente(e.target.value); setN(100); }} className="w-52" aria-label="Origen de la propuesta"><option value="">Todas las propuestas</option><option value="TRAZABILIDAD">Según la trazabilidad</option><option value="DIA_MES">Día y mes invertidos</option><option value="ANIO">Error de año</option><option value="SIN">Sin propuesta</option></Selector>
          <Selector value={hito} onChange={(e) => { setHito(e.target.value); setN(100); }} className="w-64" aria-label="Fecha"><option value="">Todas las fechas</option>{hitos.map(([h, t]) => <option key={h} value={h}>{t}</option>)}</Selector>
          <span className="ml-auto text-xs text-tinta-suave">{num(vis.length)} en esta lista</span>
        </div>
        {estado === 'pendiente' && pendVis.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-borde-suave bg-fondo px-4 py-2.5 text-xs">
            {!confirma && <><Boton disabled={!aplicables.length} icono="check" onClick={() => setConfirma('PROPUESTA')}>Aprobar las {num(aplicables.length)} propuestas de esta lista</Boton><Boton v="secundario" onClick={() => setConfirma('ORIGINAL')}>Mantener las {num(pendVis.length)} como están</Boton></>}
            {confirma && <><span className="mr-2"><b>{confirma === 'PROPUESTA' ? `Se cambiarán ${num(aplicables.length)} fechas.` : `Se mantendrán ${num(pendVis.length)} fechas como están en la base.`}</b> Queda registrado quién lo aprobó y la fecha original.</span><Boton onClick={() => { decidir(confirma === 'PROPUESTA' ? aplicables : pendVis, confirma); avisar('Decisión registrada.'); setConfirma(null); }}>Confirmar</Boton><Boton v="secundario" onClick={() => setConfirma(null)}>Cancelar</Boton></>}
          </div>
        )}
        <div className="max-h-[620px] overflow-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 z-10 bg-fondo text-left text-xs text-tinta-suave"><tr>{['Caso', 'Fecha', 'En la base', 'Propuesta', 'Por qué', estado === 'pendiente' ? 'Decisión' : 'Decidido'].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>{vis.slice(0, n).map((x) => {
              const { caso, duda: d } = x; const k = `${caso.codigo}-${d.id}`;
              return (
                <FilaDuda key={k} fila={x} abierta={abierto === k} onAbrir={() => setAbierto(abierto === k ? null : k)} manual={manual[k] ?? ''} onManual={(v) => setManual({ ...manual, [k]: v })} onDecidir={(a, f) => { decidir([x], a, f); avisar('Decisión registrada.'); }} />
              );
            })}</tbody>
          </table>
          {vis.length > n && <button type="button" onClick={() => setN(n + 200)} className="w-full border-t border-borde-suave py-2 text-xs font-medium text-primario hover:bg-fondo">Ver 200 más ({num(vis.length - n)} restantes)</button>}
          {!vis.length && <p className="px-4 py-4 text-xs text-tinta-suave">Nada que mostrar con estos filtros.</p>}
        </div>
      </Tarjeta>
    </div>
  );
}

function FilaDuda({ fila, abierta, onAbrir, manual, onManual, onDecidir }: { fila: Fila; abierta: boolean; onAbrir: () => void; manual: string; onManual: (v: string) => void; onDecidir: (a: DecisionFecha['accion'], f?: string) => void }) {
  const { caso, duda: d } = fila;
  // La trazabilidad completa del caso se pide al desplegarlo (la lista la trae sin ella)
  const { asegurarCompleto } = useDatos();
  useEffect(() => { if (abierta) void asegurarCompleto(caso.codigo); }, [abierta, caso.codigo, asegurarCompleto]);
  const linea = useMemo(() => {
    if (!abierta) return [];
    const hitos = ORDEN_HITOS.filter((h) => caso.hitos[h]).map((h) => ({ f: caso.hitos[h]!, t: caso.revisionFechas?.find((x) => x.hito === h)?.etiqueta ?? h, marcada: h === d.hito }));
    return [{ f: caso.fechaAsignacion, t: 'Asignación', marcada: false }, ...hitos];
  }, [abierta, caso, d.hito]);
  const fueraDeVentana = manual && (manual < caso.fechaAsignacion);
  return (
    <>
      <tr className="border-t border-borde-suave align-top">
        <td className="whitespace-nowrap px-3 py-2"><button type="button" onClick={onAbrir} className="font-medium text-primario hover:underline">{caso.codigo}</button><div className="text-[11px] text-tinta-tenue">{ACT[caso.actividadId].nombre}</div></td>
        <td className="px-3 py-2 text-xs"><div className="font-medium">{d.etiqueta}</div><Pildora className={d.tipo === 'ANTES_ASIGNACION' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'}>{d.tipo === 'ANTES_ASIGNACION' ? `Antes de la asignación (${fmt(caso.fechaAsignacion)})` : 'Fuera de orden'}</Pildora></td>
        <td className="whitespace-nowrap px-3 py-2 tabular-nums">{fmt(d.original)}</td>
        <td className="whitespace-nowrap px-3 py-2 font-semibold tabular-nums">{d.propuesta ? fmt(d.propuesta) : <span className="font-normal text-tinta-tenue">Sin propuesta</span>}</td>
        <td className="max-w-[320px] px-3 py-2 text-xs text-tinta-suave">{d.fuente && <div className="font-medium text-tinta">{FUENTE[d.fuente]}</div>}{d.evidencia && <div className="line-clamp-2" title={d.evidencia}>«{d.evidencia}»</div>}{!d.fuente && <div>Debería estar entre {fmt(d.desde)} y {fmt(d.hasta)}. La trazabilidad no da con qué ubicarla.</div>}{d.trazabilidadAntes && <div className="mt-1 text-amber-800">La trazabilidad tiene gestiones antes de la asignación: quizá la que está mal es la fecha de asignación.</div>}</td>
        <td className="px-3 py-2">
          {d.resolucion ? <div className="text-xs"><b>{d.resolucion.accion === 'ORIGINAL' ? 'Se mantuvo' : d.resolucion.accion === 'PROPUESTA' ? 'Propuesta aprobada' : 'Fecha manual'}</b><div className="tabular-nums text-tinta-suave">{fmt(d.resolucion.fecha)}</div></div> : (
            <div className="flex flex-wrap items-center gap-1.5">
              {d.propuesta && <Boton onClick={() => onDecidir('PROPUESTA')}>Aprobar</Boton>}
              <Boton v="secundario" onClick={() => onDecidir('ORIGINAL')}>Mantener</Boton>
              <Entrada type="date" value={manual} onChange={(e) => onManual(e.target.value)} className="w-36" aria-label={`Otra fecha para ${d.etiqueta}`} />
              {manual && <Boton v="secundario" disabled={!!fueraDeVentana} onClick={() => onDecidir('MANUAL', manual)}>Usar</Boton>}
            </div>
          )}
        </td>
      </tr>
      {abierta && (
        <tr className="bg-fondo/60"><td colSpan={6} className="px-4 py-3 text-xs">
          <div className="mb-1.5 font-semibold text-tinta-suave">Línea de tiempo del caso, en el orden en que deberían ir las etapas</div>
          <ol className="flex flex-wrap gap-1.5">{linea.map((l, i) => { const roto = i > 0 && l.f < linea[0].f; return <li key={`${l.t}-${i}`} className={cx('rounded-md border px-2 py-1', l.marcada ? 'border-primario bg-primario-suave font-medium' : roto ? 'border-red-200 bg-red-50' : 'border-borde bg-white')}><span className="tabular-nums">{fmt(l.f)}</span> · {l.t}</li>; })}</ol>
          <div className="mt-3 font-semibold text-tinta-suave">Trazabilidad</div>
          <ul className="mt-1 max-h-48 space-y-1 overflow-auto">{caso.gestiones.filter((g) => g.origen === 'MIGRACION').map((g) => <li key={g.id}><span className="font-medium tabular-nums">{fmt(g.fecha.slice(0, 10))}</span> {g.comentario}</li>)}</ul>
        </td></tr>
      )}
    </>
  );
}

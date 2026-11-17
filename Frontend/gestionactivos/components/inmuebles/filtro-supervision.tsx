'use client';
import { EQUIPO_NOMBRE } from '@/lib/inmuebles/datos/catalogos';
import { useDatos } from '@/components/inmuebles/store';
import { requiereSeguimiento } from '@/lib/inmuebles/dominio/indicadores';
import type { Diagnostico } from '@/lib/inmuebles/dominio/prioridad';
import type { Caso, Grupo, Usuario } from '@/lib/inmuebles/dominio/tipos';
import { FILTROS_SENAL } from './cola';
import { cx, Icon, Selector, QuitarFiltros } from './ui';

/**
 * Filtro del modo supervisión para tomar decisiones: equipo, colaborador (analista o abogada), estado del caso y tipo
 * de alerta. Aplica a Resumen de hoy y Colaboradores (equipo y colaborador también a los Tableros, que tienen además
 * sus propios filtros de estado y alerta).
 */
export interface Filtro { colab: string; equipo: '' | Grupo; estado: '' | 'EN TRÁMITE' | 'SUSPENDIDO' | 'FINALIZADO'; alerta: string }
export const filtroVacio: Filtro = { colab: '', equipo: '', estado: '', alerta: '' };

const ORDEN_EQUIPOS: Grupo[] = ['CONTACTO', 'JURIDICO', 'ESCRITURACION', 'CATASTRO'];

/** Personas que se supervisan (incluye a quien coordina, como una colaboradora más de su equipo). */
export const colaboradores = (usuarios: Usuario[], f?: Filtro) => usuarios
  .filter((u) => u.grupo && u.rol !== 'BANCO' && (!f?.equipo || u.grupo === f.equipo) && (!f?.colab || u.id === f.colab))
  .sort((a, b) => ORDEN_EQUIPOS.indexOf(a.grupo!) - ORDEN_EQUIPOS.indexOf(b.grupo!) || (a.ordenReparto ?? 9) - (b.ordenReparto ?? 9));

/** Estado «FINALIZADO» = con la mutación radicada y en seguimiento hasta la mutación finalizada. */
export const pasaFiltro = (f: Filtro, usuarios: Usuario[], diag?: Map<string, Diagnostico>) => (c: Caso) =>
  (!f.colab || c.analistaId === f.colab) && (!f.equipo || usuarios.find((u) => u.id === c.analistaId)?.grupo === f.equipo)
  && (!f.estado || (c.estado === f.estado && requiereSeguimiento(c)))
  && (!f.alerta || !diag || !!diag.get(c.codigo)?.senales.some((s) => s.id === f.alerta));

/** Parámetro para llevar el filtro a la bandeja de casos. */
export const qsFiltro = (f: Filtro) => (f.colab ? `&analista=${f.colab}` : '') + (f.estado ? `&estado=${f.estado}` : '');

export function FiltroSupervision({ f, setF, soloPersonas }: { f: Filtro; setF: (f: Filtro) => void; /** En Tableros, estado y alerta van en el filtro del tablero. */ soloPersonas?: boolean }) {
  const { usuarios } = useDatos();
  const todos = colaboradores(usuarios);
  const activo = !!(f.colab || f.equipo || f.estado || f.alerta);
  return (
    <div className={cx('flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2', activo ? 'border-primario bg-primario-suave' : 'border-borde bg-white')}>
      <Icon n="filter" className="h-4 w-4 text-tinta-suave" />
      <Selector value={f.equipo} onChange={(e) => setF({ ...f, equipo: e.target.value as Filtro['equipo'], colab: '' })} className="w-48" aria-label="Equipo">
        <option value="">Todos los equipos</option>
        {ORDEN_EQUIPOS.map((g) => <option key={g} value={g}>{EQUIPO_NOMBRE[g]}</option>)}
      </Selector>
      <Selector value={f.colab} onChange={(e) => setF({ ...f, colab: e.target.value })} className="w-60" aria-label="Analista o abogada">
        <option value="">Todos: analistas y abogadas</option>
        {ORDEN_EQUIPOS.filter((g) => !f.equipo || g === f.equipo).map((g) => (
          <optgroup key={g} label={EQUIPO_NOMBRE[g]}>
            {todos.filter((u) => u.grupo === g).map((u) => <option key={u.id} value={u.id}>{u.nombre}{u.rol === 'COORDINADOR' ? ' (sus casos como abogada)' : ''}{!u.activo ? ' · retirado' : ''}</option>)}
          </optgroup>
        ))}
      </Selector>
      {!soloPersonas && <>
      <Selector value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value as Filtro['estado'] })} className="w-48" aria-label="Estado del caso">
        <option value="">Todos los estados activos</option>
        <option value="EN TRÁMITE">En trámite</option>
        <option value="SUSPENDIDO">Suspendidos</option>
        <option value="FINALIZADO">Radicados (en seguimiento)</option>
      </Selector>
      <Selector value={f.alerta} onChange={(e) => setF({ ...f, alerta: e.target.value })} className="w-56" aria-label="Tipo de alerta">
        <option value="">Todas las alertas</option>
        {FILTROS_SENAL.map((s) => <option key={s.id} value={s.id}>{s.t}</option>)}
      </Selector>
      </>}
      <QuitarFiltros activo={activo} onClick={() => setF(filtroVacio)} />
    </div>
  );
}

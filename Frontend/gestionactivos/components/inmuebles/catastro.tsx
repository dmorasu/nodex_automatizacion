'use client';
/**
 * Vista de trabajo de mutación catastral. Anexo Operativo: 5 días hábiles para radicar desde el buen registro; ya
 * radicada, seguimiento hasta la mutación finalizada. Los tiempos son parámetros. Por radicar y radicadas van separadas.
 */
import { diasMutacion, textoPlazoMutacion, TIEMPOS } from '@/lib/inmuebles/dominio/parametros';
import Link from 'next/link';
import { useState } from 'react';
import { diasHabiles, fmt } from '@/lib/inmuebles/dominio/calendario';
import { prgActual } from '@/lib/inmuebles/dominio/motor';
import type { Caso } from '@/lib/inmuebles/dominio/tipos';
import { useDatos } from '@/components/inmuebles/store';
import { CeldaComentario } from './casos';
import { cx, Pildora, Tarjeta } from './ui';

const POR_RADICAR = ['pendiente-radicacion'];

export function MutacionesCatastro({ casos }: { casos: Caso[] }) {
  const { hoy } = useDatos();
  const [tab, setTab] = useState<'radicar' | 'radicadas'>('radicar');
  const radicar = casos.filter((c) => POR_RADICAR.includes(c.actividadId)).map((c) => {
    const desde = c.hitos.envioBuenRegistro ?? c.historial[c.historial.length - 1].entrada;
    const lleva = diasHabiles(desde, hoy);
    return { c, desde, lleva, quedan: TIEMPOS.ansRadicacion - lleva };
  }).sort((a, b) => a.quedan - b.quedan);
  const radicadas = casos.filter((c) => c.actividadId === 'mutacion-radicada' && c.hitos.solicitudMutacion).map((c) => ({ c, dias: diasMutacion(c.hitos.solicitudMutacion!, hoy) })).sort((a, b) => b.dias - a.dias);
  const vencidas = radicar.filter((x) => x.quedan < 0).length;
  const fuera = radicadas.filter((x) => x.dias > TIEMPOS.mutacion).length;
  const contrato = (c: Caso) => <Link href={`/inmuebles/caso?id=${c.codigo}`} className="font-semibold text-primario hover:underline">{c.contratos[0] ?? c.codigo}</Link>;
  const th = (t: string[]) => <thead className="bg-fondo text-left text-xs text-tinta-suave"><tr>{t.map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}</tr></thead>;
  return (
    <Tarjeta titulo="Mutaciones" cuerpo="p-0" acciones={
      <div className="flex rounded-lg border border-borde bg-white p-0.5 text-xs">{([['radicar', `Por radicar (${radicar.length})`], ['radicadas', `Radicadas (${radicadas.length})`]] as const).map(([id, t]) => <button key={id} onClick={() => setTab(id)} className={cx('rounded-md px-2.5 py-1 font-medium', tab === id ? 'bg-primario text-white' : 'text-tinta-suave')}>{t}</button>)}</div>}>
      {tab === 'radicar' ? (
        <div className="max-h-[420px] overflow-auto">
          {vencidas > 0 && <p className="border-b border-borde-suave bg-red-50 px-4 py-2 text-xs font-medium text-red-800">{vencidas} {vencidas === 1 ? 'caso superó' : 'casos superaron'} los {TIEMPOS.ansRadicacion} días hábiles para radicar.</p>}
          <table className="w-full text-xs">{th(['Contrato', 'PRG', 'Matrícula', 'Locatario', 'Buen registro', 'ANS de radicación', 'Último comentario'])}
            <tbody>{radicar.map(({ c, desde, lleva, quedan }) => <tr key={c.codigo} className="border-t border-borde-suave"><td className="px-3 py-2">{contrato(c)}</td><td className="whitespace-nowrap px-3 py-2 text-xs">{prgActual(c)}</td><td className="whitespace-nowrap px-3 py-2">{c.matricula}</td><td className="max-w-[240px] truncate px-3 py-2">{c.locatario}</td><td className="px-3 py-2 tabular-nums">{fmt(desde)}</td><td className="whitespace-nowrap px-3 py-2"><Pildora className={quedan < 0 ? 'bg-red-100 text-red-700' : quedan <= 1 ? 'bg-amber-100 text-amber-800' : 'bg-green-50 text-green-700'}>{quedan < 0 ? `Vencido hace ${-quedan} d` : quedan === 0 ? 'Vence hoy' : `Quedan ${quedan} d`}</Pildora><span className="ml-2 text-xs tabular-nums text-tinta-tenue">{lleva} de {TIEMPOS.ansRadicacion}</span></td><td className="px-3 py-2"><CeldaComentario c={c} /></td></tr>)}</tbody>
          </table>
          {!radicar.length && <p className="px-4 py-6 text-center text-xs text-tinta-suave">No tienes mutaciones por radicar.</p>}
        </div>
      ) : (
        <div className="max-h-[420px] overflow-auto">
          {fuera > 0 && <p className="border-b border-borde-suave bg-red-50 px-4 py-2 text-xs font-medium text-red-800">{fuera} {fuera === 1 ? 'mutación lleva' : 'mutaciones llevan'} más de {TIEMPOS.mutacion} días: van de primeras.</p>}
          <table className="w-full text-xs">{th(['Contrato', 'PRG', 'Matrícula', 'Locatario', 'Radicado', 'Radicada el', 'Días desde la radicación', 'Último comentario'])}
            <tbody>{radicadas.map(({ c, dias }) => <tr key={c.codigo} className="border-t border-borde-suave"><td className="px-3 py-2">{contrato(c)}</td><td className="whitespace-nowrap px-3 py-2 text-xs">{prgActual(c)}</td><td className="whitespace-nowrap px-3 py-2">{c.matricula}</td><td className="max-w-[240px] truncate px-3 py-2">{c.locatario}</td><td className="whitespace-nowrap px-3 py-2 text-xs">{c.escritura.numeroRadicadoMutacion ?? '—'}</td><td className="px-3 py-2 tabular-nums">{fmt(c.hitos.solicitudMutacion)}</td><td className="whitespace-nowrap px-3 py-2"><Pildora className={dias > TIEMPOS.mutacion ? 'bg-red-100 text-red-700' : TIEMPOS.mutacion - dias <= TIEMPOS.porVencerMutacion ? 'bg-amber-100 text-amber-800' : 'bg-green-50 text-green-700'}>{dias} días</Pildora></td><td className="px-3 py-2"><CeldaComentario c={c} /></td></tr>)}</tbody>
          </table>
          {!radicadas.length && <p className="px-4 py-6 text-center text-xs text-tinta-suave">No tienes mutaciones radicadas en seguimiento.</p>}
        </div>
      )}
    </Tarjeta>
  );
}

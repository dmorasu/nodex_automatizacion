'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ACT, RESPONSABLE_NOMBRE } from '@/lib/inmuebles/dominio/actividades';
import type { Diagnostico, Gravedad, Nivel } from '@/lib/inmuebles/dominio/prioridad';
import type { Caso } from '@/lib/inmuebles/dominio/tipos';
import { aDia, fmt } from '@/lib/inmuebles/dominio/calendario';
import { nombreUsuario, rolDe, useDatos } from '@/components/inmuebles/store';
import { ACTIVIDADES_GUIADAS } from './gestion-guiada';
import { Boton, cx, Icon } from './ui';

export const NIVEL_ESTILO: Record<Nivel, { borde: string; fondo: string; texto: string; icono: string; etiqueta: string }> = {
  vencido: { borde: 'border-l-red-600', fondo: 'bg-red-50', texto: 'text-red-700', icono: 'alert', etiqueta: 'Vencido' },
  hoy: { borde: 'border-l-amber-500', fondo: 'bg-amber-50', texto: 'text-amber-800', icono: 'clock', etiqueta: 'Para hoy' },
  pronto: { borde: 'border-l-blue-500', fondo: 'bg-blue-50', texto: 'text-blue-800', icono: 'calendar', etiqueta: 'Próximo' },
  'al-dia': { borde: 'border-l-green-600', fondo: 'bg-green-50', texto: 'text-green-800', icono: 'check', etiqueta: 'Al día' },
  'sin-seguimiento': { borde: 'border-l-slate-400', fondo: 'bg-slate-50', texto: 'text-slate-700', icono: 'flag', etiqueta: 'Sin seguimiento' },
};

const GRAV: Record<Gravedad, string> = { critica: 'bg-red-600', alta: 'bg-amber-500', media: 'bg-blue-500', info: 'bg-slate-400' };

const PASO_BREVE: Record<string, string> = {
  'contacto-inicial': 'Llama hoy (máximo el siguiente día hábil). Confirma que recibió el correo y registra el resultado.',
  'segundo-contacto': 'Envía el recordatorio y llama hoy. Tras 3 intentos sin respuesta, coordinación revisa el caso.',
  'contacto-no-efectivo': 'Reintenta en otro día y franja. Tras 3 intentos sin respuesta, coordinación revisa posible escalamiento.',
  ilocalizado: 'Solicita datos de contacto actualizados al banco y registra la respuesta.',
  'contacto-ok': 'Cada 5 días hábiles: llama y reenvía el recordatorio de entrega de documentos.',
  'escalado-banco': 'Espera la respuesta del banco y registra la decisión.',
};

/** Qué hacer ahora en el caso (va en el reloj principal de la cabecera de la ficha). */
export const pasoSiguiente = (caso: Caso, dg: Diagnostico) => PASO_BREVE[caso.actividadId.startsWith('escalado-banco') ? 'escalado-banco' : caso.actividadId] ?? dg.queHacer;

/**
 * Barra de acciones de la ficha (rediseño del 2026-11-17, decisión del usuario): a la izquierda las alertas y la
 * cita de firma; a la derecha la acción principal, dos más y el resto en «Más acciones». Cada botón abre el panel
 * lateral de gestión ya preparado. El estado y el siguiente paso están en los relojes de la cabecera.
 */
export function Situacion({ caso, dg, onActividad, onDocs, onComentar, onNotificar, onAgendar, onLlamada }: {
  caso: Caso; dg: Diagnostico; onActividad: (id: string) => void; onDocs: () => void; onComentar: () => void; onNotificar?: () => void; onAgendar?: () => void; onLlamada?: () => void;
}) {
  const { hoy } = useDatos();
  const cerrado = dg.siguientes.length === 0 && dg.nivel === 'sin-seguimiento';
  // ANS, plazo de etapa y proyección ya están en los relojes; aquí solo las demás alertas.
  const otras = dg.senales.filter((s) => !['vencido', 'hoy', 'pronto', 'ans', 'prediccion'].includes(s.id));
  const cita = ['coordinacion-firmas', 'firma-locatario'].includes(caso.actividadId) ? caso.citaFirma : undefined;
  const esContacto = ACT[caso.actividadId].grupo === 'CONTACTO';
  const acciones: { id: string; t: string; icono: string; onClick: () => void; principal?: boolean }[] = [];
  if (onLlamada && caso.llamadaAgendada && aDia(caso.llamadaAgendada.fecha) <= aDia(hoy)) acciones.push({ id: 'llamada', t: 'Realicé la llamada agendada', icono: 'phone', onClick: onLlamada, principal: true });
  acciones.push({ id: 'seguimiento', t: esContacto ? 'Registrar llamada o seguimiento' : 'Registrar seguimiento', icono: esContacto ? 'phone' : 'edit', onClick: onComentar, principal: !acciones.length });
  if (onNotificar) acciones.push({ id: 'correo', t: 'Enviar correo', icono: 'mail', onClick: onNotificar });
  if (otras.some((s) => s.id === 'docs')) acciones.push({ id: 'docs', t: 'Revisar documentos', icono: 'file', onClick: onDocs });
  if (otras.some((s) => s.id === 'faltan-docs')) acciones.push({ id: 'cargar', t: 'Cargar documentos', icono: 'upload', onClick: onDocs });
  if (!ACTIVIDADES_GUIADAS.includes(caso.actividadId)) for (const id of dg.siguientes) acciones.push({ id, t: `Pasar a ${ACT[id].nombre}`, icono: 'arrow', onClick: () => onActividad(id) });
  if (onAgendar) acciones.push({ id: 'agendar', t: caso.llamadaAgendada ? 'Reprogramar llamada' : 'Agendar llamada', icono: 'calendar', onClick: onAgendar });
  const visibles = acciones.slice(0, 3), mas = acciones.slice(3);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-slate-100 px-5 py-3.5">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
        {otras.length > 0 && (
          <details className="group relative">
            <summary className={cx('inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold', otras.some((s) => s.gravedad === 'critica') ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800')}>
              <Icon n="alert" className="h-3.5 w-3.5" />{otras.length} {otras.length === 1 ? 'alerta' : 'alertas'}<Icon n="right" className="h-3 w-3 transition group-open:rotate-90" />
            </summary>
            <ul className="absolute left-0 z-30 mt-1.5 w-[min(420px,85vw)] space-y-1.5 rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
              {otras.map((s) => (
                <li key={s.id} className="flex gap-2.5">
                  <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', GRAV[s.gravedad])} />
                  <span className="text-slate-600">{s.texto}{s.accion && <> {s.accion}</>}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        {cita && <span className="inline-flex items-center gap-1.5 text-slate-600"><Icon n="calendar" className="h-3.5 w-3.5 text-primario" />Firma en notaría el <b className="text-slate-800">{fmt(cita.fecha)}</b>{cita.historial.length > 0 && <span className="text-slate-400">· la cambió {cita.historial.length} {cita.historial.length === 1 ? 'vez' : 'veces'}</span>}</span>}
        {!otras.length && !cita && !cerrado && <span className="text-slate-400">Sin alertas</span>}
      </div>
      {!cerrado && (
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {visibles.map((x) => <Boton key={x.id} v={x.principal ? 'primario' : 'secundario'} icono={x.icono} onClick={x.onClick} className="max-sm:w-full">{x.t}</Boton>)}
          {mas.length > 0 && <MasAcciones acciones={mas} />}
        </div>
      )}
    </div>
  );
}

/** Menú desplegable con las acciones que no caben a la vista. */
function MasAcciones({ acciones }: { acciones: { id: string; t: string; icono: string; onClick: () => void }[] }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  // Se cierra con un clic afuera o con Escape (antes se cerraba al salir el mouse y se perdía al bajar al menú).
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false); };
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', tecla); };
  }, [abierto]);
  return (
    <div ref={caja} className="relative max-sm:w-full">
      <Boton v="secundario" onClick={() => setAbierto((v) => !v)} aria-expanded={abierto} className="max-sm:w-full">Más acciones<Icon n="right" className={cx('h-3.5 w-3.5 transition', abierto ? '-rotate-90' : 'rotate-90')} /></Boton>
      {abierto && (
        <ul className="absolute right-0 z-40 mt-1 w-max min-w-[240px] max-w-[min(320px,90vw)] rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {acciones.map((x) => <li key={x.id}><button type="button" onClick={() => { setAbierto(false); x.onClick(); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"><Icon n={x.icono} className="h-4 w-4 shrink-0 text-slate-400" />{x.t}</button></li>)}
        </ul>
      )}
    </div>
  );
}

/** Barra de "modo cola": muestra la posición del caso en la cola del usuario y el siguiente. */
export function BarraCola({ codigo }: { codigo: string }) {
  const { cola, diag, gestionesHoy } = useDatos();
  const i = cola.findIndex((c) => c.codigo === codigo);
  // El siguiente es otro contrato: los PRG del mismo contrato ya se gestionan juntos en esta ficha.
  const contrato = cola[i]?.contratos[0] ?? cola.find((c) => c.codigo === codigo)?.contratos[0];
  const otro = (c: (typeof cola)[number]) => c.codigo !== codigo && (!contrato || c.contratos[0] !== contrato);
  const sig = cola.find((c, j) => otro(c) && j > i) ?? cola.find(otro);
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl bg-tinta px-4 py-2.5 text-xs text-white">
      <Icon n="bolt" className="h-4 w-4 text-amber-300" />
      <span>{i >= 0 ? <>Caso <b>{i + 1}</b> de <b>{cola.length}</b> en tu cola</> : <>Caso gestionado · quedan <b>{cola.length}</b> en tu cola</>}</span>
      <span className="text-white/60">· {gestionesHoy} {gestionesHoy === 1 ? 'gestión registrada' : 'gestiones registradas'} hoy</span>
      <span className="ml-auto flex items-center gap-2">
        <Link href="/inmuebles" className="rounded-lg px-2.5 py-1 text-white/80 hover:bg-white/10">Salir de la cola</Link>
        {sig ? (
          <Link href={`/inmuebles/caso?id=${sig.codigo}&cola=1`} className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1 font-medium text-tinta hover:bg-white/90">
            Siguiente: {sig.contratos[0] ? `contrato ${sig.contratos[0]}` : sig.codigo} <span className="hidden text-xs text-tinta-suave sm:inline">· {diag.get(sig.codigo)?.titular}</span><Icon n="right" className="h-3.5 w-3.5" />
          </Link>
        ) : <span className="rounded-lg bg-green-500 px-3 py-1 font-medium">¡Cola al día!</span>}
      </span>
    </div>
  );
}

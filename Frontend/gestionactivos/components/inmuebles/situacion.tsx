'use client';
import Link from 'next/link';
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

/** Panel de situación de la ficha: estado, qué hacer, por qué y atajos de acción. */
export function Situacion({ caso, dg, onActividad, onDocs, onComentar, onNotificar, onAgendar, onLlamada }: {
  caso: Caso; dg: Diagnostico; onActividad: (id: string) => void; onDocs: () => void; onComentar: () => void; onNotificar?: () => void; onAgendar?: () => void; onLlamada?: () => void;
}) {
  const e = NIVEL_ESTILO[dg.nivel];
  const a = ACT[caso.actividadId];
  const cerrado = dg.siguientes.length === 0 && dg.nivel === 'sin-seguimiento';
  // ANS, plazo de etapa y proyección ya tienen un bloque propio en la ficha; no repetirlos aquí.
  const otras = dg.senales.filter((s) => !['vencido', 'hoy', 'pronto', 'ans', 'prediccion'].includes(s.id));
  const principal = dg.senales.find((s) => ['vencido', 'hoy', 'pronto'].includes(s.id));
  const { hoy } = useDatos();
  const cita = ['coordinacion-firmas', 'firma-locatario'].includes(caso.actividadId) ? caso.citaFirma : undefined;
  const pasoBreve: Record<string, string> = {
    'contacto-inicial': 'Llama hoy (máximo el siguiente día hábil). Confirma que recibió el correo y registra el resultado.',
    'segundo-contacto': 'Envía el recordatorio y llama hoy. Tras 3 intentos sin respuesta, coordinación revisa el caso.',
    'contacto-no-efectivo': 'Reintenta en otro día y franja. Tras 3 intentos sin respuesta, coordinación revisa posible escalamiento.',
    ilocalizado: 'Solicita datos de contacto actualizados al banco y registra la respuesta.',
    'contacto-ok': 'Cada 5 días hábiles: llama y reenvía el recordatorio de entrega de documentos.',
    'escalado-banco': 'Espera la respuesta del banco y registra la decisión.',
  };
  return (
    <section className={cx('overflow-hidden rounded-xl border border-borde border-l-4 bg-white', e.borde)}>
      <div className={cx('flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5', e.fondo)}>
        <Icon n={e.icono} className={cx('h-5 w-5', e.texto)} />
        <span className={cx('text-base font-semibold', e.texto)}>{dg.titular}</span>
        {principal && <span className="text-sm text-tinta-suave">{principal.texto}</span>}
        <span className="ml-auto text-xs text-tinta-suave">En manos de <b className="text-tinta">{RESPONSABLE_NOMBRE[a.responsable]}</b>{caso.analistaId && <> · Caso en gestión de <b className="text-tinta">{nombreUsuario(caso.analistaId)}</b> ({rolDe(caso.analistaId)})</>}</span>
      </div>
      <div className="space-y-3 px-4 py-3">
        <div className="flex gap-2.5">
          <Icon n="sparkle" className="mt-0.5 h-4 w-4 shrink-0 text-primario" />
          <div className="text-sm"><b>Siguiente paso: </b>{pasoBreve[caso.actividadId.startsWith('escalado-banco') ? 'escalado-banco' : caso.actividadId] ?? dg.queHacer}</div>
        </div>
        {cita && <div className="flex gap-2.5 text-sm"><Icon n="calendar" className="mt-0.5 h-4 w-4 shrink-0 text-primario" /><div><b>Firma en notaría:</b> el locatario dijo que va el <b>{fmt(cita.fecha)}</b>{cita.historial.length > 0 && <span className="text-tinta-suave"> · la cambió {cita.historial.length} {cita.historial.length === 1 ? 'vez' : 'veces'} (antes: {cita.historial.map((h) => fmt(h.fecha)).join(', ')})</span>}.</div></div>}
        {otras.length > 0 && (
          <ul className="space-y-1.5 border-t border-borde-suave pt-3">
            {otras.map((s) => (
              <li key={s.id} className="flex gap-2.5 text-sm">
                <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', GRAV[s.gravedad])} />
                <span>{s.texto}{s.accion && <span className="text-tinta-suave"> {s.accion}</span>}</span>
              </li>
            ))}
          </ul>
        )}
        {!cerrado && (
          <div className="flex flex-wrap items-center gap-2 border-t border-borde-suave pt-3">
            {onLlamada && caso.llamadaAgendada && aDia(caso.llamadaAgendada.fecha) <= aDia(hoy) && <Boton icono="phone" onClick={onLlamada} className="h-8 px-3 text-xs">Realicé la llamada agendada</Boton>}
            <Boton v="secundario" icono="edit" onClick={onComentar} className="h-8 px-3 text-xs">Registrar seguimiento</Boton>
            {onAgendar && <Boton v="fantasma" icono="calendar" onClick={onAgendar} className="h-8 px-3 text-xs ring-1 ring-primario/40 text-primario">{caso.llamadaAgendada ? 'Reprogramar llamada' : 'Agendar llamada'}</Boton>}
            {!ACTIVIDADES_GUIADAS.includes(caso.actividadId) && dg.siguientes.map((id) => (
              <Boton key={id} v="fantasma" icono="arrow" onClick={() => onActividad(id)} className="h-8 px-3 text-xs ring-1 ring-borde">Pasar a {ACT[id].nombre}</Boton>
            ))}
            {otras.some((s) => s.id === 'docs') && <Boton v="fantasma" icono="file" onClick={onDocs} className="h-8 px-3 text-xs ring-1 ring-borde">Revisar documentos</Boton>}
            {otras.some((s) => s.id === 'faltan-docs') && <Boton v="fantasma" icono="upload" onClick={onDocs} className="h-8 px-3 text-xs ring-1 ring-borde">Cargar documentos</Boton>}
          </div>
        )}
      </div>
    </section>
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
    <div className="flex flex-wrap items-center gap-3 rounded-xl bg-tinta px-4 py-2.5 text-sm text-white">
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

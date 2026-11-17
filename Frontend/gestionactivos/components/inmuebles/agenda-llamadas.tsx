'use client';
/**
 * Agenda de llamadas (coordinación): lo que pidieron los locatarios (desde el portal o en una llamada) y si se hizo.
 *  - Programadas: llamadas pendientes de hoy en adelante.
 *  - No realizadas: pasó el día y nadie marcó «Realicé la llamada».
 *  - Solicitudes del portal sin atender (sin día elegido = el siguiente día hábil).
 *  - Realizadas / canceladas / reprogramadas: historial con quién la cerró y cuándo.
 */
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { aDia } from '@/lib/inmuebles/dominio/calendario';
import { intentosSinContactoEfectivo, requiereEscalamientoContacto } from '@/lib/inmuebles/dominio/contactabilidad';
import type { AgendaLlamada, Caso } from '@/lib/inmuebles/dominio/tipos';
import { nombreUsuario, useDatos } from '@/components/inmuebles/store';
import { Kpi, QuitarFiltros, Selector, Tarjeta, Vacio } from './ui';
import { CalendarioAgendaLlamadas } from './calendario-llamadas';

type Estado = 'NO_REALIZADA' | 'HOY' | 'PROGRAMADA' | 'PORTAL' | AgendaLlamada['estado'];
interface Fila { caso: Caso; fecha: string; franja: string; nota: string; origen: string; estado: Estado; responsable: string | null; cerradaPor?: string; cerradaEl?: string; telefono?: string }

const ESTADO: Record<Estado, { t: string; c: string }> = {
  NO_REALIZADA: { t: 'No realizada', c: 'bg-red-100 text-red-700' },
  HOY: { t: 'Para hoy', c: 'bg-amber-100 text-amber-800' },
  PROGRAMADA: { t: 'Programada', c: 'bg-blue-50 text-blue-700' },
  PORTAL: { t: 'Pidió contacto (portal)', c: 'bg-orange-100 text-orange-800' },
  PENDIENTE: { t: 'Pendiente', c: 'bg-blue-50 text-blue-700' },
  REALIZADA: { t: 'Realizada', c: 'bg-green-50 text-green-700' },
  CANCELADA: { t: 'Cancelada', c: 'bg-slate-100 text-slate-600' },
  REPROGRAMADA: { t: 'Reprogramada', c: 'bg-slate-100 text-slate-600' },
};

export function AgendaLlamadas() {
  const { casos, hoy, usuarios } = useDatos();
  const [estado, setEstado] = useState('');
  const [persona, setPersona] = useState('');
  const filas = useMemo(() => {
    const out: Fila[] = [];
    for (const c of casos) {
      for (const a of c.agenda ?? []) {
        const pend = a.estado === 'PENDIENTE';
        const dif = aDia(a.fecha) - aDia(hoy);
        out.push({ caso: c, fecha: a.fecha, franja: a.franja, nota: a.nota, origen: a.origen === 'PORTAL' ? 'Portal' : 'Llamada / correo', responsable: c.analistaId ?? null, cerradaPor: a.cerradaPor, cerradaEl: a.cerradaEl,
          estado: pend ? (dif < 0 ? 'NO_REALIZADA' : dif === 0 ? 'HOY' : 'PROGRAMADA') : a.estado });
      }
      // Agendas anteriores al historial (datos migrados) y solicitudes del portal sin día.
      if (c.llamadaAgendada && !(c.agenda ?? []).some((a) => a.estado === 'PENDIENTE')) {
        const dif = aDia(c.llamadaAgendada.fecha) - aDia(hoy);
        out.push({ caso: c, fecha: c.llamadaAgendada.fecha, franja: c.llamadaAgendada.franja, nota: c.llamadaAgendada.nota, origen: c.llamadaAgendada.origen === 'PORTAL' ? 'Portal' : 'Llamada / correo', responsable: c.analistaId ?? null, estado: dif < 0 ? 'NO_REALIZADA' : dif === 0 ? 'HOY' : 'PROGRAMADA' });
      }
      if (c.solicitudPortal && !c.solicitudPortal.dia) out.push({ caso: c, fecha: c.solicitudPortal.fecha.slice(0, 10), franja: c.solicitudPortal.franja.split(' (')[0], nota: c.solicitudPortal.motivo, origen: c.solicitudPortal.tipo === 'JURIDICA' ? 'Portal · jurídica' : 'Portal', responsable: c.analistaId ?? null, estado: 'PORTAL', telefono: c.solicitudPortal.telefono });
    }
    const orden: Estado[] = ['NO_REALIZADA', 'PORTAL', 'HOY', 'PROGRAMADA', 'PENDIENTE', 'REALIZADA', 'REPROGRAMADA', 'CANCELADA'];
    return out.sort((a, b) => orden.indexOf(a.estado) - orden.indexOf(b.estado) || (a.estado === 'REALIZADA' ? b.fecha.localeCompare(a.fecha) : a.fecha.localeCompare(b.fecha)));
  }, [casos, hoy]);
  const n = (e: Estado) => new Set(filas.filter((x) => x.estado === e).map((x) => `${x.caso.contratos[0] ?? x.caso.codigo}|${x.fecha}`)).size;
  const mes = hoy.slice(0, 7);
  const realizadasMes = filas.filter((x) => x.estado === 'REALIZADA' && x.cerradaEl?.startsWith(mes)).length;
  const vencidasMes = filas.filter((x) => x.fecha.startsWith(mes) && (x.estado === 'NO_REALIZADA' || x.estado === 'REALIZADA'));
  const cumplimiento = vencidasMes.length ? Math.round((vencidasMes.filter((x) => x.estado === 'REALIZADA').length / vencidasMes.length) * 100) : null;
  const vis = filas.filter((x) => (!estado || x.estado === estado) && (!persona || x.responsable === persona));
  const personas = usuarios.filter((u) => u.grupo && filas.some((x) => x.responsable === u.id));
  const alertasContacto = casos.filter(requiereEscalamientoContacto);
  return (
    <div className="space-y-5">
      {alertasContacto.length > 0 && <Tarjeta titulo={`Contactabilidad para revisar · ${alertasContacto.length}`}>
        <div className="divide-y divide-borde-suave">{alertasContacto.map((c) => { const ultimo = [...c.gestiones].reverse().find((g) => g.contacto)?.contacto?.resultado; const motivo = ultimo === 'TELEFONO_INVALIDO' ? 'Teléfono inválido · solicitud simulada a Marbel y Michael' : ultimo === 'TELEFONO_NO_CORRESPONDE' ? 'Número no corresponde · solicitud simulada a Marbel y Michael' : ultimo === 'REBOTE_CORREO' ? 'Correo rebotado · solicitud simulada a Marbel y Michael' : ultimo === 'SOLICITA_PLAZO_MAYOR_5' ? 'Plazo solicitado mayor al permitido · requiere validación del banco' : `${intentosSinContactoEfectivo(c)} intentos sin respuesta · revisar y escalar`;
          return <div key={c.codigo} className="flex flex-wrap items-center justify-between gap-3 py-2.5"><div><Link href={`/inmuebles/caso?id=${c.codigo}&cola=1`} className="font-semibold text-primario hover:underline">Contrato {c.contratos[0] ?? c.codigo}</Link><div className="text-xs text-tinta-suave">{c.locatario} · asignado a {nombreUsuario(c.analistaId)}</div><div className="text-xs font-medium text-amber-800">{motivo}</div></div><Link href={`/inmuebles/caso?id=${c.codigo}&cola=1`} className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-50">Revisar contacto</Link></div>;
        })}</div>
      </Tarjeta>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi etiqueta="No realizadas" valor={n('NO_REALIZADA')} tono={n('NO_REALIZADA') ? 'rojo' : 'verde'} icono="alert" onClick={() => setEstado(estado === 'NO_REALIZADA' ? '' : 'NO_REALIZADA')} activo={estado === 'NO_REALIZADA'} />
        <Kpi etiqueta="Pidieron contacto" valor={n('PORTAL')} tono={n('PORTAL') ? 'ambar' : 'verde'} icono="phone" onClick={() => setEstado(estado === 'PORTAL' ? '' : 'PORTAL')} activo={estado === 'PORTAL'} />
        <Kpi etiqueta="Para hoy" valor={n('HOY')} tono="azul" icono="clock" onClick={() => setEstado(estado === 'HOY' ? '' : 'HOY')} activo={estado === 'HOY'} />
        <Kpi etiqueta="Programadas" valor={n('PROGRAMADA')} icono="calendar" onClick={() => setEstado(estado === 'PROGRAMADA' ? '' : 'PROGRAMADA')} activo={estado === 'PROGRAMADA'} />
        <Kpi etiqueta="Realizadas este mes" valor={realizadasMes} tono="verde" icono="check" sub={cumplimiento == null ? 'sin llamadas vencidas este mes' : `${cumplimiento} % de las del mes se hicieron`} onClick={() => setEstado(estado === 'REALIZADA' ? '' : 'REALIZADA')} activo={estado === 'REALIZADA'} />
      </div>
      <Tarjeta titulo="Agenda de llamadas" cuerpo="p-0"
        acciones={<div className="flex flex-wrap items-center gap-2">
          <Selector value={estado} onChange={(e) => setEstado(e.target.value)} className="w-48"><option value="">Todos los estados</option>{(Object.keys(ESTADO) as Estado[]).filter((e) => e !== 'PENDIENTE').map((e) => <option key={e} value={e}>{ESTADO[e].t} ({n(e)})</option>)}</Selector>
          <Selector value={persona} onChange={(e) => setPersona(e.target.value)} className="w-56"><option value="">Todas las personas</option>{personas.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}</Selector>
          <QuitarFiltros activo={!!estado || !!persona} onClick={() => { setEstado(''); setPersona(''); }} />
        </div>}>
        {vis.length === 0 ? <Vacio titulo="Sin llamadas con estos filtros" icono="calendar" /> : <div className="p-3"><CalendarioAgendaLlamadas eventos={vis.map((x) => ({ caso: x.caso, fecha: x.fecha, franja: x.franja, nota: x.nota || x.origen, estado: ESTADO[x.estado].t, responsable: nombreUsuario(x.responsable) }))} hoy={hoy} /></div>}
      </Tarjeta>
    </div>
  );
}

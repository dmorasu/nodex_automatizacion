'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {Suspense, useState } from 'react';
import { CargueInicial } from '@/components/inmuebles/cargue-inicial';
import { Encabezado } from '@/components/inmuebles/shell';
import { avisar, Boton, Campo, cx, Entrada, Icon, Modal, Pestanas, Pildora, Selector, Tarjeta, Vacio } from '@/components/inmuebles/ui';
import { Asignaciones, Catalogos, Parametros, Plantillas } from '@/components/inmuebles/config-editores';
import { ACT, ACTIVIDADES, ETAPA_CORTA } from '@/lib/inmuebles/dominio/actividades';
import { esElegible, REGLA_REPARTO } from '@/lib/inmuebles/dominio/asignacion';
import { logroDe, metaDe, METRICA, sugerirMeta } from '@/lib/inmuebles/dominio/metas';
import { fmt } from '@/lib/inmuebles/dominio/calendario';
import type { Grupo, Horario, Usuario } from '@/lib/inmuebles/dominio/tipos';
import { requiereSeguimiento } from '@/lib/inmuebles/dominio/indicadores';
import { EQUIPO_NOMBRE } from '@/lib/inmuebles/datos/catalogos';
import { nombreUsuario, useDatos } from '@/components/inmuebles/store';

type Tab = 'cargue' | 'ausencias' | 'equipos' | 'metas' | 'contratos' | 'usuarios' | 'asignaciones' | 'catalogos' | 'parametros' | 'plantillas';

const GRUPO_TXT: Record<Grupo, string> = {
  CONTACTO: 'Reparto por contrato: cada contrato con una sola analista, alternando por posición',
  ESCRITURACION: 'Reparto por ocupación',
  JURIDICO: 'Reparto por ocupación (menos casos activos)',
  CATASTRO: 'Reparto por ocupación',
};

function Ausencias() {
  const { usuarios, ausencias, registrarAusencia, terminarAusencia, hoy, casos } = useDatos();
  const equipo = usuarios.filter((u) => u.grupo && u.rol !== 'BANCO');
  const [f, setF] = useState({ usuarioId: '', reemplazoId: '', desde: hoy, hasta: hoy, motivo: 'Vacaciones' });
  const ausente = equipo.find((u) => u.id === f.usuarioId);
  const candidatos = equipo.filter((u) => u.id !== f.usuarioId);
  const mismos = candidatos.filter((u) => u.grupo === ausente?.grupo);
  const nCasos = (id: string) => casos.filter((c) => c.analistaId === id && (c.estado === 'EN TRÁMITE' || c.estado === 'SUSPENDIDO' || c.actividadId === 'mutacion-radicada')).length;
  const error = !f.usuarioId ? 'Elige a la persona ausente.' : !f.reemplazoId ? 'Elige quién la cubre.' : f.hasta < f.desde ? 'La fecha final no puede ser anterior a la inicial.' : f.hasta < hoy ? 'La ausencia ya terminó.' : '';
  const guardar = async () => {
    if (error) return avisar(error, 'error');
    if (!(await registrarAusencia({ ...f }))) return;
    avisar(`Listo: ${nombreUsuario(f.reemplazoId)} verá los ${nCasos(f.usuarioId)} casos de ${nombreUsuario(f.usuarioId)} del ${fmt(f.desde)} al ${fmt(f.hasta)}.`);
    setF({ ...f, usuarioId: '', reemplazoId: '' });
  };
  const estado = (a: (typeof ausencias)[number]) => (a.terminadaEl ? 'Terminada' : a.hasta < hoy ? 'Vencida' : a.desde > hoy ? 'Programada' : 'Vigente');
  return (
    <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
      <Tarjeta titulo="Registrar ausencia">
        <div className="space-y-3">
          <Campo etiqueta="¿Quién se ausenta?" req>
            <Selector value={f.usuarioId} onChange={(e) => setF({ ...f, usuarioId: e.target.value, reemplazoId: '' })}>
              <option value="">Selecciona…</option>
              {equipo.map((u) => <option key={u.id} value={u.id}>{u.nombre}{casos.length ? ` · ${nCasos(u.id)} casos activos` : ''}</option>)}
            </Selector>
          </Campo>
          <Campo etiqueta="¿Quién la cubre?" req ayuda={ausente ? 'Se sugieren primero las personas del mismo equipo.' : undefined}>
            <Selector value={f.reemplazoId} onChange={(e) => setF({ ...f, reemplazoId: e.target.value })} disabled={!ausente}>
              <option value="">Selecciona…</option>
              {mismos.length > 0 && <optgroup label="Mismo equipo">{mismos.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}</optgroup>}
              <optgroup label="Otros">{candidatos.filter((u) => !mismos.includes(u)).map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}</optgroup>
            </Selector>
          </Campo>
          <div className="grid grid-cols-2 gap-3">
            <Campo etiqueta="Desde" req><Entrada type="date" value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value })} /></Campo>
            <Campo etiqueta="Hasta (inclusive)" req><Entrada type="date" value={f.hasta} min={f.desde} onChange={(e) => setF({ ...f, hasta: e.target.value })} /></Campo>
          </div>
          <Campo etiqueta="Motivo">
            <Selector value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })}>{['Vacaciones', 'Incapacidad', 'Permiso', 'Capacitación', 'Otro'].map((m) => <option key={m}>{m}</option>)}</Selector>
          </Campo>
          <div className="rounded-lg bg-fondo p-3 text-xs leading-relaxed text-tinta-suave">
            <b className="text-tinta">Cómo funciona:</b> durante esas fechas los casos del ausente aparecen en «Mis casos» de quien cubre, marcados como «cubriendo». El analista asignado no cambia, cada gestión queda a nombre de quien la hizo y, al terminar la ausencia, los casos vuelven solos. Si el caso debe cambiar de dueño definitivamente, usa «Reasignar» en la ficha del caso.
          </div>
          <Boton icono="check" onClick={guardar} className="w-full justify-center">Registrar ausencia</Boton>
        </div>
      </Tarjeta>
      <Tarjeta titulo="Ausencias registradas" cuerpo="p-0">
        {ausencias.length === 0 ? <Vacio titulo="No hay ausencias registradas" texto="Cuando registres una, aparecerá aquí con su estado." icono="users" /> : (
          <table className="w-full text-sm">
            <thead className="bg-fondo text-left text-xs text-tinta-suave"><tr>{['Ausente', 'Cubre', 'Fechas', 'Motivo', 'Estado', ''].map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {[...ausencias].reverse().map((a) => {
                const e = estado(a);
                return (
                  <tr key={a.id} className="border-t border-borde-suave">
                    <td className="px-4 py-2.5 font-medium">{nombreUsuario(a.usuarioId)}</td>
                    <td className="px-4 py-2.5">{nombreUsuario(a.reemplazoId)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">{fmt(a.desde)} → {fmt(a.hasta)}</td>
                    <td className="px-4 py-2.5 text-tinta-suave">{a.motivo}</td>
                    <td className="px-4 py-2.5"><Pildora className={e === 'Vigente' ? 'bg-amber-100 text-amber-800' : e === 'Programada' ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-600'}>{e}</Pildora></td>
                    <td className="px-4 py-2.5 text-right">{(e === 'Vigente' || e === 'Programada') && <Boton v="fantasma" onClick={async () => { if (!(await terminarAusencia(a.id))) return; avisar('Ausencia terminada: los casos vuelven a su analista.'); }}>Terminar</Boton>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Tarjeta>
      <div className="lg:col-span-2"><ReasignarLote /></div>
    </div>
  );
}

const TIPOS_VENC: { id: string; t: string }[] = [
  { id: '', t: 'Todos los casos activos' }, { id: 'vencido', t: 'Seguimiento vencido' }, { id: 'hoy', t: 'Vencen hoy' }, { id: 'pronto', t: 'Próximos a vencer' },
  { id: 'ans', t: 'ANS contractual en riesgo o vencido' }, { id: 'estacionado', t: 'Detenidos más de lo normal' }, { id: 'agendada', t: 'Con llamada agendada' },
];

/**
 * Reasignación por lote (ausencias largas, retiros o para equilibrar): toma los casos de una persona filtrados por
 * etapa, actividad o tipo de vencimiento y los pasa a otra. Queda en la trazabilidad de cada caso con el motivo.
 */
function ReasignarLote() {
  const { usuarios, casos, diag, reasignar } = useDatos();
  const equipo = usuarios.filter((u) => u.grupo && u.rol !== 'BANCO');
  const [f, setF] = useState({ origen: '', etapa: '', actividad: '', venc: '', destino: '', motivo: '' });
  const [ver, setVer] = useState(false);
  const activos = casos.filter((c) => c.analistaId === f.origen && requiereSeguimiento(c));
  const lote = activos.filter((c) => (!f.etapa || ACT[c.actividadId].etapa === f.etapa) && (!f.actividad || c.actividadId === f.actividad)
    && (!f.venc || diag.get(c.codigo)?.nivel === f.venc || diag.get(c.codigo)?.senales.some((s) => s.id === f.venc)));
  const etapas = [...new Set(activos.map((c) => ACT[c.actividadId].etapa))];
  const acts = [...new Set(activos.filter((c) => !f.etapa || ACT[c.actividadId].etapa === f.etapa).map((c) => c.actividadId))];
  const destinos = equipo.filter((u) => u.id !== f.origen && u.activo);
  const origen = usuarios.find((u) => u.id === f.origen);
  const error = !f.origen ? 'Elige de quién son los casos.' : !lote.length ? 'No hay casos con esos filtros.' : !f.destino ? 'Elige a quién pasan.' : !f.motivo.trim() ? 'Escribe el motivo (queda en la trazabilidad).' : '';
  const ejecutar = () => {
    if (error) return avisar(error, 'error');
    // Contacto se reparte por contrato: basta reasignar un PRG por contrato (el resto del contrato lo sigue).
    const vistos = new Set<string>();
    let n = 0;
    for (const c of lote) { const k = c.contratos[0] ?? c.codigo; if (vistos.has(k)) continue; vistos.add(k); reasignar(c.codigo, f.destino, `Reasignación por lote: ${f.motivo.trim()}`); n++; }
    avisar(`Listo: ${n} contratos (${lote.length} casos) pasan de ${nombreUsuario(f.origen)} a ${nombreUsuario(f.destino)}.`);
    setF({ ...f, destino: '', motivo: '' }); setVer(false);
  };
  return (
    <Tarjeta titulo="Reasignar casos por etapa, actividad o vencimiento">
      <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Campo etiqueta="De" req><Selector value={f.origen} onChange={(e) => setF({ ...f, origen: e.target.value, etapa: '', actividad: '', destino: '' })}><option value="">Selecciona…</option>{equipo.map((u) => <option key={u.id} value={u.id}>{u.nombre}{casos.length ? ` · ${casos.filter((c) => c.analistaId === u.id && requiereSeguimiento(c)).length} activos` : ''}</option>)}</Selector></Campo>
        <Campo etiqueta="Etapa"><Selector value={f.etapa} disabled={!f.origen} onChange={(e) => setF({ ...f, etapa: e.target.value, actividad: '' })}><option value="">Todas</option>{etapas.map((e) => <option key={e} value={e}>{ETAPA_CORTA[e]}</option>)}</Selector></Campo>
        <Campo etiqueta="Actividad"><Selector value={f.actividad} disabled={!f.origen} onChange={(e) => setF({ ...f, actividad: e.target.value })}><option value="">Todas</option>{acts.map((a) => <option key={a} value={a}>{ACT[a].nombre}</option>)}</Selector></Campo>
        <Campo etiqueta="Tipo de vencimiento"><Selector value={f.venc} disabled={!f.origen} onChange={(e) => setF({ ...f, venc: e.target.value })}>{TIPOS_VENC.map((t) => <option key={t.id} value={t.id}>{t.t}</option>)}</Selector></Campo>
        <Campo etiqueta="A" req><Selector value={f.destino} disabled={!f.origen} onChange={(e) => setF({ ...f, destino: e.target.value })}><option value="">Selecciona…</option>{destinos.filter((u) => u.grupo === origen?.grupo).length > 0 && <optgroup label="Mismo equipo">{destinos.filter((u) => u.grupo === origen?.grupo).map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}</optgroup>}<optgroup label="Otros">{destinos.filter((u) => u.grupo !== origen?.grupo).map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}</optgroup></Selector></Campo>
        <Campo etiqueta="Motivo" req><Entrada value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} placeholder="Ej.: vacaciones de 3 semanas" /></Campo>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <span className="text-sm text-tinta-suave">{f.origen ? <><b className="text-tinta">{lote.length}</b> casos ({new Set(lote.map((c) => c.contratos[0] ?? c.codigo)).size} contratos) cumplen los filtros.</> : 'Elige una persona para ver sus casos.'}</span>
        {lote.length > 0 && <button type="button" onClick={() => setVer(!ver)} className="text-xs font-medium text-primario hover:underline">{ver ? 'Ocultar' : 'Ver'} los casos</button>}
        <Boton className="ml-auto" icono="users" disabled={!!error} onClick={ejecutar}>Reasignar {lote.length || ''} casos</Boton>
      </div>
      {ver && lote.length > 0 && (
        <div className="mt-3 max-h-64 overflow-auto rounded-lg border border-borde-suave">
          <table className="w-full text-xs"><thead className="sticky top-0 bg-fondo text-left text-tinta-suave"><tr>{['Contrato', 'Locatario', 'Actividad', 'Estado del seguimiento'].map((h) => <th key={h} className="px-3 py-1.5 font-medium">{h}</th>)}</tr></thead>
            <tbody>{lote.map((c) => <tr key={c.codigo} className="border-t border-borde-suave"><td className="px-3 py-1.5">{c.contratos[0] ?? c.codigo}</td><td className="px-3 py-1.5">{c.locatario}</td><td className="px-3 py-1.5">{ACT[c.actividadId].nombre}</td><td className="px-3 py-1.5">{diag.get(c.codigo)?.titular}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </Tarjeta>
  );
}

const DIAS_SEM = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
const JORNADAS = [{ v: 1, t: 'Tiempo completo' }, { v: 0.75, t: 'Tres cuartos de tiempo (75 %)' }, { v: 0.5, t: 'Medio tiempo (50 %)' }, { v: 0.25, t: 'Un cuarto de tiempo (25 %)' }];
const textoHorario = (h?: Horario) => (!h ? 'Tiempo completo · L a V' : `${JORNADAS.find((j) => j.v === h.fraccion)?.t ?? `${Math.round(h.fraccion * 100)} %`} · ${h.dias.map((d) => DIAS_SEM[d]).join(' ')} · ${h.entrada}–${h.salida}`);

/** Horario de una persona: la jornada ajusta su capacidad en el pronóstico (no se le exige lo mismo a medio tiempo). */
function EditarHorario({ u, onCerrar }: { u: Usuario; onCerrar: () => void }) {
  const { fijarHorario } = useDatos();
  const [h, setH] = useState<Horario>(u.horario ?? { fraccion: 1, dias: [1, 2, 3, 4, 5], entrada: '07:30', salida: '17:00' });
  return (
    <Modal abierto onCerrar={onCerrar} titulo={`Horario de ${u.nombre}`} pie={<><Boton v="secundario" onClick={async () => { if (!(await fijarHorario(u.id, null))) return; avisar('Queda en tiempo completo.'); onCerrar(); }}>Tiempo completo</Boton><Boton onClick={async () => { if (!h.dias.length) return avisar('Elige al menos un día.', 'error'); if (!(await fijarHorario(u.id, h))) return; avisar(`Horario de ${u.nombre} guardado.`); onCerrar(); }}>Guardar</Boton></>}>
      <div className="space-y-3">
        <Campo etiqueta="Jornada" ayuda="El pronóstico de apoyo compara su carga y su gestión con el equipo según esta jornada."><Selector value={String(h.fraccion)} onChange={(e) => setH({ ...h, fraccion: Number(e.target.value) })}>{JORNADAS.map((j) => <option key={j.v} value={j.v}>{j.t}</option>)}</Selector></Campo>
        <Campo etiqueta="Días que trabaja"><div className="flex gap-1.5">{[1, 2, 3, 4, 5, 6].map((d) => <button key={d} type="button" onClick={() => setH({ ...h, dias: h.dias.includes(d) ? h.dias.filter((x) => x !== d) : [...h.dias, d].sort() })} className={cx('h-8 w-8 rounded-full text-xs font-semibold ring-1', h.dias.includes(d) ? 'bg-primario text-white ring-primario' : 'bg-white text-tinta-suave ring-borde')}>{DIAS_SEM[d]}</button>)}</div></Campo>
        <div className="grid grid-cols-2 gap-3"><Campo etiqueta="Entrada"><Entrada type="time" value={h.entrada} onChange={(e) => setH({ ...h, entrada: e.target.value })} /></Campo><Campo etiqueta="Salida"><Entrada type="time" value={h.salida} onChange={(e) => setH({ ...h, salida: e.target.value })} /></Campo></div>
        <Campo etiqueta="Nota"><Entrada value={h.nota ?? ''} onChange={(e) => setH({ ...h, nota: e.target.value })} placeholder="Ej.: apoya en la tarde a contacto" /></Campo>
      </div>
    </Modal>
  );
}

// Personas de la línea con su horario. Crear personas, cambiar perfiles y pasar la coordinación se hace
// en Administración (decisión del usuario, 2026-11-17)
function Usuarios() {
  const { usuarios, casos } = useDatos();
  const [horario, setHorario] = useState<Usuario | null>(null);
  const ROL: Record<string, string> = { COORDINADOR: 'Coordinación', ANALISTA: 'Analista', ABOGADO: 'Abogado', BANCO: 'Banco (consulta)' };
  return (
    <div className="space-y-5">
      <Tarjeta titulo="Personas y horarios" acciones={<Link href="/administracion"><Boton v="secundario" icono="users">Perfiles en Administración</Boton></Link>} cuerpo="p-0">
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="bg-fondo text-left text-xs text-tinta-suave"><tr>{['Nombre', 'Correo', 'Perfil', 'Equipo', 'Cargo', 'Horario', 'Casos activos'].map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {usuarios.map((u) => (
              <tr key={u.id} className="border-t border-borde-suave">
                <td className="px-4 py-2.5 font-medium">{u.nombre}</td>
                <td className="px-4 py-2.5 text-tinta-suave">{u.correo}</td>
                <td className="px-4 py-2.5">{ROL[u.rol]}</td>
                <td className="px-4 py-2.5 text-tinta-suave">{u.grupo ? EQUIPO_NOMBRE[u.grupo] : '—'}</td>
                <td className="px-4 py-2.5 text-tinta-suave">{u.cargo || '—'}</td>
                <td className="px-4 py-2.5">{u.rol !== 'BANCO' ? <button type="button" onClick={() => setHorario(u)} className="text-left text-xs text-tinta-suave hover:text-primario"><span className={cx(u.horario && u.horario.fraccion < 1 && 'font-semibold text-amber-800')}>{textoHorario(u.horario)}</span> <Icon n="edit" className="inline h-3 w-3" /></button> : '—'}</td>
                <td className="px-4 py-2.5 tabular-nums">{casos.filter((c) => c.analistaId === u.id && (c.estado === 'EN TRÁMITE' || c.estado === 'SUSPENDIDO')).length || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </Tarjeta>
      {horario && <EditarHorario u={horario} onCerrar={() => setHorario(null)} />}
    </div>
  );
}

const GRUPOS: Grupo[] = ['CONTACTO', 'ESCRITURACION', 'JURIDICO', 'CATASTRO'];

/** Equipos por etapa: agregar o retirar personas sin perder la trazabilidad de quién gestionó antes. */
function Equipos() {
  const { usuarios, casos, movimientosEquipo, agregarAEquipo, retirarDeEquipo } = useDatos();
  const [agregar, setAgregar] = useState<Grupo | null>(null);
  const [f, setF] = useState({ id: '', nombre: '', correo: '', motivo: '' });
  const [retirar, setRetirar] = useState<string | null>(null);
  const [motivoR, setMotivoR] = useState('');
  const activos = (id: string) => casos.filter((c) => c.analistaId === id && (c.estado === 'EN TRÁMITE' || c.estado === 'SUSPENDIDO')).length;
  // Solo personas que ya tienen perfil en la línea (las altas van por Administración)
  const candidatos = (g: Grupo) => usuarios.filter((u) => u.rol !== 'BANCO' && u.grupo !== g);
  const guardar = async () => {
    if (!agregar) return;
    if (!f.id) return avisar('Elige una persona.', 'error');
    if (!(await agregarAEquipo(agregar, { id: f.id }, f.motivo.trim() || undefined))) return;
    avisar(`${nombreUsuario(f.id)} ahora hace parte de ${EQUIPO_NOMBRE[agregar]}.`);
    setAgregar(null);
  };
  return (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-2">
        {GRUPOS.map((g) => {
          const miembros = usuarios.filter((u) => u.activo && u.grupo === g).sort((a, b) => (a.ordenReparto ?? 9) - (b.ordenReparto ?? 9));
          return (
            <Tarjeta key={g} titulo={EQUIPO_NOMBRE[g]} sub={GRUPO_TXT[g]} acciones={<Boton v="secundario" icono="plus" onClick={() => { setF({ id: '', nombre: '', correo: '', motivo: '' }); setAgregar(g); }}>Agregar</Boton>} cuerpo="p-0">
              <ul className="divide-y divide-borde-suave">
                {miembros.map((u, i) => (
                  <li key={u.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primario-suave text-xs font-semibold text-primario">{u.nombre.split(' ').map((p) => p[0]).slice(0, 2).join('')}</span>
                    <div className="min-w-0 flex-1"><div className="font-medium">{u.nombre}</div><div className="text-xs text-tinta-tenue">{casos.length > 0 && `${activos(u.id)} casos activos`}{g === 'CONTACTO' && `${casos.length ? ' · ' : ''}reparto: ${miembros.length === 1 ? 'todos los contratos' : miembros.length === 2 ? (i === 0 ? '1.º, 3.º, 5.º… contrato que llega' : '2.º, 4.º, 6.º… contrato que llega') : `turno ${i + 1} de cada ${miembros.length} contratos`}`}</div></div>
                    {u.rol !== 'COORDINADOR' && <Boton v="fantasma" onClick={() => { setMotivoR(''); setRetirar(u.id); }}>Retirar</Boton>}
                  </li>
                ))}
                {!miembros.length && <li className="px-5 py-4 text-sm text-rojo">Sin personas: los casos nuevos de esta etapa quedarán sin asignar.</li>}
              </ul>
            </Tarjeta>
          );
        })}
      </div>
      <Tarjeta titulo="Historial de cambios de los equipos" cuerpo="p-0">
        {movimientosEquipo.length === 0 ? <Vacio titulo="Sin cambios registrados" texto="Cuando agregues o retires a alguien, quedará aquí." icono="users" /> : (
          <table className="w-full text-sm">
            <thead className="bg-fondo text-left text-xs text-tinta-suave"><tr>{['Fecha', 'Equipo', 'Cambio', 'Persona', 'Hecho por', 'Motivo'].map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>{[...movimientosEquipo].reverse().map((m) => <tr key={m.id} className="border-t border-borde-suave"><td className="px-4 py-2 tabular-nums">{fmt(m.fecha)}</td><td className="px-4 py-2">{EQUIPO_NOMBRE[m.grupo]}</td><td className="px-4 py-2"><Pildora className={m.accion === 'AGREGAR' ? 'bg-green-50 text-green-700' : 'bg-slate-100 text-slate-600'}>{m.accion === 'AGREGAR' ? 'Entra' : 'Sale'}</Pildora></td><td className="px-4 py-2 font-medium">{nombreUsuario(m.usuarioId)}</td><td className="px-4 py-2">{nombreUsuario(m.porId)}</td><td className="px-4 py-2 text-tinta-suave">{m.motivo ?? '—'}</td></tr>)}</tbody>
          </table>
        )}
      </Tarjeta>
      <Modal abierto={!!agregar} onCerrar={() => setAgregar(null)} titulo={`Agregar a ${agregar ? EQUIPO_NOMBRE[agregar] : ''}`} pie={<><Boton v="secundario" onClick={() => setAgregar(null)}>Cancelar</Boton><Boton onClick={guardar}>Agregar</Boton></>}>
        {agregar && (
          <div className="space-y-3">
            <Campo etiqueta="Persona"><Selector value={f.id} onChange={(e) => setF({ ...f, id: e.target.value })}><option value="">Elige…</option>{candidatos(agregar).map((u) => <option key={u.id} value={u.id}>{u.nombre}{u.activo && u.grupo ? ` (hoy en ${EQUIPO_NOMBRE[u.grupo]})` : ' (sin equipo)'}</option>)}</Selector></Campo>
                        <Campo etiqueta="Motivo"><Entrada value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} placeholder="Ej.: refuerzo por volumen" /></Campo>
                      </div>
        )}
      </Modal>
      <Modal abierto={!!retirar} onCerrar={() => setRetirar(null)} titulo={`Retirar a ${nombreUsuario(retirar)}`} pie={<><Boton v="secundario" onClick={() => setRetirar(null)}>Cancelar</Boton><Boton v="peligro" disabled={!motivoR.trim()} onClick={async () => { if (!(await retirarDeEquipo(retirar!, motivoR.trim()))) return; avisar(`${nombreUsuario(retirar)} sale del equipo. Su historial se conserva.`); setRetirar(null); }}>Retirar</Boton></>}>
        <div className="space-y-3">
          <p className="text-sm text-tinta-suave">Deja de recibir casos nuevos. Sus <b>{retirar ? activos(retirar) : 0} casos activos</b> siguen a su nombre hasta que los reasignes (con «Reasignar» en la ficha del caso); su trazabilidad no se borra.</p>
          <Campo etiqueta="Motivo" req><Entrada value={motivoR} onChange={(e) => setMotivoR(e.target.value)} placeholder="Ej.: cambio de proceso" /></Campo>
        </div>
      </Modal>
    </div>
  );
}

/** Metas mensuales por persona: la coordinación las fija; la plataforma sugiere una realista con lo que hay en fábrica. */
function Metas() {
  const { usuarios, casos, metas, fijarMeta, hoy } = useDatos();
  const meses = [0, 1].map((k) => { const [y, m] = hoy.split('-').map(Number); const d = new Date(y, m - 1 + k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  const [mes, setMes] = useState(meses[0]);
  const [val, setVal] = useState<Record<string, string>>({});
  const equipo = usuarios.filter((u) => u.activo && u.grupo && u.rol !== 'BANCO');
  const filas = equipo.map((u) => {
    const s = sugerirMeta(casos, u, usuarios, mes);
    const actual = metaDe(metas, u.id, mes);
    const logrado = casos.filter((c) => logroDe(c, u)?.startsWith(mes)).length;
    return { u, s, actual, logrado };
  });
  const guardar = async (id: string, v: number, sug: number) => { if (!(v > 0)) return avisar('La meta debe ser mayor que cero.', 'error'); if (!(await fijarMeta(id, mes, Math.round(v), sug))) return; setVal((x) => ({ ...x, [id]: '' })); avisar(`Meta de ${nombreUsuario(id)} para ${mes}: ${Math.round(v)}.`); };
  const nombreMes = (m: string) => `${['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
  if (!casos.length) return <Tarjeta titulo="Metas del mes por persona"><Vacio titulo="Aún no hay casos" texto="Las metas se podrán fijar cuando entre el primer caso." icono="layers" /></Tarjeta>;
  return (
    <Tarjeta titulo="Metas del mes por persona" acciones={
      <div className="flex items-center gap-2">
        <div className="flex rounded-lg border border-borde bg-white p-0.5 text-xs">{meses.map((m) => <button key={m} onClick={() => setMes(m)} className={cx('rounded-md px-2.5 py-1 font-medium capitalize', mes === m ? 'bg-primario text-white' : 'text-tinta-suave')}>{nombreMes(m)}</button>)}</div>
        <Boton v="secundario" onClick={async () => { for (const f of filas) if (!f.actual && !(await fijarMeta(f.u.id, mes, f.s.sugerida, f.s.sugerida))) return; avisar('Se fijaron las metas sugeridas a quienes no tenían meta.'); }}>Usar sugeridas</Boton>
      </div>
    } cuerpo="p-0">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-fondo text-left text-xs text-tinta-suave"><tr>{['Persona', 'Mide', 'En fábrica', 'Promedio 3 meses', 'Sugerida', 'Meta del mes', 'Logrado', ''].map((h) => <th key={h} className="whitespace-nowrap px-4 py-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {filas.map(({ u, s, actual, logrado }) => (
              <tr key={u.id} className="border-t border-borde-suave align-top">
                <td className="px-4 py-2.5"><div className="font-medium">{u.nombre}</div><div className="text-xs text-tinta-tenue">{EQUIPO_NOMBRE[u.grupo!]}</div></td>
                <td className="px-4 py-2.5 text-xs">{METRICA[u.grupo!].nombre}</td>
                <td className="px-4 py-2.5 tabular-nums" title={METRICA[u.grupo!].descFabrica}>{s.fabrica}</td>
                <td className="px-4 py-2.5 tabular-nums">{s.promedio}</td>
                <td className="px-4 py-2.5 tabular-nums font-medium text-primario">{s.sugerida}</td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-1.5">
                    <Entrada className="w-20" inputMode="numeric" value={val[u.id] ?? String(actual?.valor ?? '')} placeholder={String(s.sugerida)} onChange={(e) => setVal({ ...val, [u.id]: e.target.value.replace(/\D/g, '') })} />
                    <Boton v="fantasma" onClick={() => guardar(u.id, Number(val[u.id] || actual?.valor || s.sugerida), s.sugerida)}>Fijar</Boton>
                  </div>
                  <div className="mt-0.5 text-[11px] text-tinta-tenue">{actual ? `Fijada por ${nombreUsuario(actual.porId)} el ${fmt(actual.fecha)}` : 'Sin fijar (usa la sugerida)'}</div>
                </td>
                <td className="px-4 py-2.5 tabular-nums">{logrado}{(actual?.valor ?? s.sugerida) > 0 && <span className="ml-1 text-xs text-tinta-tenue">({Math.round((logrado / (actual?.valor ?? s.sugerida)) * 100)} %)</span>}</td>
                <td className="px-4 py-2.5 text-[11px] text-tinta-tenue">{(actual?.valor ?? 0) > s.fabrica + logrado ? <span className="text-ambar">Mayor que lo que tiene en fábrica</span> : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Tarjeta>
  );
}

/** Consulta de la asignación por contrato (reparto de contacto): analista actual e historial de cambios. */
function AsignacionContratos() {
  const { asignaciones, usuarios, casos, reasignar } = useDatos();
  const [q, setQ] = useState('');
  const [cambiar, setCambiar] = useState<{ contrato: string; analistaId: string; nuevoId: string; motivo: string } | null>(null);
  // Se reasigna el contrato completo: todos sus PRG dentro de la regla de reparto.
  const casoDelContrato = (contrato: string) => casos.find((c) => c.contratos.some((k) => k.replace(/\D/g, '') === contrato) && esElegible(c.estado, c.actividadId));
  const guardarCambio = () => {
    if (!cambiar) return;
    if (!cambiar.nuevoId || cambiar.nuevoId === cambiar.analistaId) return avisar('Elige otra analista.', 'error');
    if (!cambiar.motivo.trim()) return avisar('Escribe el motivo.', 'error');
    const caso = casoDelContrato(cambiar.contrato);
    if (!caso) return avisar('Este contrato no tiene casos dentro de la regla de reparto: reasígnalo desde la ficha del caso.', 'error');
    reasignar(caso.codigo, cambiar.nuevoId, cambiar.motivo.trim());
    avisar(`Contrato ${cambiar.contrato} asignado a ${nombreUsuario(cambiar.nuevoId)}.`);
    setCambiar(null);
  };
  const ORIGEN: Record<string, string> = { HISTORICO: 'Distribución anterior', AUTOMATICA: 'Automática', MANUAL: 'Manual' };
  const actuales = [...asignaciones.actual.values()];
  const equipo = usuarios.filter((u) => actuales.some((r) => r.analistaId === u.id));
  const t = q.replace(/\D/g, '');
  const lista = (t ? asignaciones.historial.filter((r) => r.contrato.includes(t)) : asignaciones.historial).slice().reverse().slice(0, 200);
  return (
    <div className="space-y-5">
      <Tarjeta titulo="Reparto por contrato · etapa de contacto" sub={`Cada contrato queda con una sola analista. Se conserva la distribución anterior (corte ${fmt(REGLA_REPARTO.corteHistorico)}); los contratos nuevos se alternan por posición; los ajustes manuales quedan con quién, cuándo y por qué.`}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {equipo.map((u) => {
            const r = actuales.filter((x) => x.analistaId === u.id);
            return <div key={u.id} className="rounded-lg bg-fondo p-3"><div className="text-sm font-medium">{u.nombre}{!u.activo && <span className="ml-1 text-xs text-tinta-tenue">(retirada)</span>}</div><div className="text-2xl font-semibold tabular-nums">{r.length}</div><div className="text-xs text-tinta-suave">contratos · {(['HISTORICO', 'AUTOMATICA', 'MANUAL'] as const).map((o) => `${r.filter((x) => x.origen === o).length} ${ORIGEN[o].toLowerCase()}`).join(' · ')}</div></div>;
          })}
        </div>
        <div className="mt-4 rounded-lg border border-borde p-3 text-xs leading-relaxed text-tinta-suave">
          <b className="text-tinta">Alcance de la regla:</b> estados {REGLA_REPARTO.estados.join(', ')}; actividades {REGLA_REPARTO.actividades.map((a) => ACTIVIDADES.find((x) => x.id === a)?.nombre).join(', ')}; y en Escrituración, «Seguimiento entrega minuta - Actualización Docs y/o Paz y Salvos». Sin actividad o con Mutación catastral finalizada no se asigna por esta regla.
        </div>
      </Tarjeta>
      <Tarjeta titulo="Historial de asignaciones" acciones={<div className="relative w-56"><Icon n="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-tenue" /><Entrada value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar contrato" className="pl-9" inputMode="numeric" /></div>} cuerpo="p-0">
        <div className="max-h-[480px] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-fondo text-left text-xs text-tinta-suave"><tr>{['Fecha', 'Contrato', 'Analista', 'Origen', 'Regla aplicada', 'Por', 'Motivo', ''].map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>{lista.map((r, i) => <tr key={i} className="border-t border-borde-suave"><td className="px-4 py-2 tabular-nums">{fmt(r.fecha)}</td><td className="px-4 py-2 tabular-nums font-medium">{r.contrato}</td><td className="px-4 py-2">{nombreUsuario(r.analistaId)}</td><td className="px-4 py-2"><Pildora className={r.origen === 'MANUAL' ? 'bg-violet-50 text-violet-700' : r.origen === 'HISTORICO' ? 'bg-slate-100 text-slate-600' : 'bg-blue-50 text-blue-700'}>{ORIGEN[r.origen]}</Pildora></td><td className="px-4 py-2 text-xs text-tinta-suave">{r.regla}</td><td className="px-4 py-2 text-xs">{nombreUsuario(r.usuarioId)}</td><td className="px-4 py-2 text-xs text-tinta-suave">{r.motivo ?? ''}</td><td className="px-4 py-2 text-right">{asignaciones.actual.get(r.contrato) === r && <Boton v="fantasma" className="h-7 whitespace-nowrap px-2 text-xs" icono="edit" onClick={() => setCambiar({ contrato: r.contrato, analistaId: r.analistaId, nuevoId: '', motivo: '' })}>Cambiar analista</Boton>}</td></tr>)}</tbody>
          </table>
          {!lista.length && <Vacio titulo="Sin registros para ese contrato" icono="search" />}
        </div>
      </Tarjeta>
      {cambiar && (
        <Modal abierto onCerrar={() => setCambiar(null)} titulo={`Cambiar analista · contrato ${cambiar.contrato}`} pie={<><Boton v="secundario" onClick={() => setCambiar(null)}>Cancelar</Boton><Boton icono="check" onClick={guardarCambio}>Guardar</Boton></>}>
          <div className="space-y-3">
            <p className="text-sm text-tinta-suave">Hoy lo tiene <b>{nombreUsuario(cambiar.analistaId)}</b>. Pasan todos los PRG del contrato que estén dentro de la regla de reparto; lo gestionado antes queda a nombre de quien lo hizo.</p>
            <Campo etiqueta="Nueva analista" req><Selector value={cambiar.nuevoId} onChange={(e) => setCambiar({ ...cambiar, nuevoId: e.target.value })}><option value="">Elegir…</option>{usuarios.filter((u) => u.activo && u.grupo === 'CONTACTO' && u.id !== cambiar.analistaId).map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}</Selector></Campo>
            <Campo etiqueta="Motivo" req><Entrada value={cambiar.motivo} onChange={(e) => setCambiar({ ...cambiar, motivo: e.target.value })} placeholder="Ej.: redistribución de carga" /></Campo>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Config() {
  const sp = useSearchParams();
  const [tab, setTab] = useState<Tab>((sp.get('tab') as Tab) || 'ausencias');
  const { ausenciasVigentes, usuario, tieneCoordinacion } = useDatos();
  if (usuario && usuario.rol !== 'COORDINADOR' && !tieneCoordinacion) return <Tarjeta><Vacio titulo="Sin permiso de coordinación" texto="La configuración la maneja la persona con el permiso de coordinación." icono="lock" /></Tarjeta>;
  return (
    <>
      <Encabezado titulo="Configuración" />
      <Pestanas className="mb-5" activa={tab} onCambio={setTab} items={[
        { id: 'ausencias', t: 'Ausencias y coberturas', n: ausenciasVigentes.length || undefined, icono: 'users' },
        { id: 'cargue', t: 'Cargue inicial', icono: 'upload' },
        { id: 'equipos', t: 'Equipos por etapa', icono: 'users' },
        { id: 'metas', t: 'Metas del mes', icono: 'flag' },
        { id: 'contratos', t: 'Asignación por contrato', icono: 'link' },
        { id: 'usuarios', t: 'Personas y horarios', icono: 'user' },
        { id: 'asignaciones', t: 'Tabla de asignaciones', icono: 'layers' },
        { id: 'catalogos', t: 'Catálogos', icono: 'file' },
        { id: 'parametros', t: 'Parámetros', icono: 'settings' },
        { id: 'plantillas', t: 'Plantillas de correo', icono: 'mail' },
      ]} />
      {tab === 'plantillas' && <Plantillas />}
      {tab === 'ausencias' && <Ausencias />}
      {tab === 'cargue' && <CargueInicial />}
      {tab === 'equipos' && <Equipos />}
      {tab === 'metas' && <Metas />}
      {tab === 'contratos' && <AsignacionContratos />}
      {tab === 'usuarios' && <Usuarios />}
      {tab === 'asignaciones' && <Asignaciones />}
      {tab === 'catalogos' && <Catalogos />}
      {tab === 'parametros' && <Parametros />}
    </>
  );
}

/** Vista previa de las plantillas automáticas con los datos de un caso real de la operación. */
export default function PaginaConfiguracion() {
  return <Suspense fallback={null}><Config /></Suspense>;
}

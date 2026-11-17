'use client';
import { tiempoEnMutacion } from '@/lib/inmuebles/dominio/parametros';
import { flujoDe, FLUJOS_ASIGNACION } from '@/lib/inmuebles/dominio/actividades';
import Link from 'next/link';
import React, { useMemo, useState } from 'react';
import { ACT, ACTIVIDADES, ETAPAS, ETAPA_CORTA, RESPONSABLES, RESPONSABLE_NOMBRE, etapaBizagi } from '@/lib/inmuebles/dominio/actividades';
import { aDia, fmt } from '@/lib/inmuebles/dominio/calendario';
import { prgActual } from '@/lib/inmuebles/dominio/motor';
import { trazabilidadCompleta, ultimoComentario } from '@/lib/inmuebles/dominio/tipificacion';
import { ordenGestion } from '@/lib/inmuebles/dominio/prioridad';
import { requiereSeguimiento, META_CONTRACTUAL } from '@/lib/inmuebles/dominio/indicadores';
import { actividadEnFecha } from '@/lib/inmuebles/dominio/evolucion';
import { alertaGestion, cambioDeActividad, diasEnGestion, textoEstacionamiento, TIPO_CONTRATO_NOMBRE } from '@/lib/inmuebles/dominio/informe';
import type { NormaEtapa } from '@/lib/inmuebles/dominio/plazos';
import type { AlertaActualizacion, Caso, Estado, Etapa } from '@/lib/inmuebles/dominio/tipos';
import { EQUIPO_NOMBRE, REGIONALES } from '@/lib/inmuebles/datos/catalogos';
import { enGestionDe, nombreUsuario, useDatos, type Derivados } from '@/components/inmuebles/store';
import { ALERTA_ESTILO, cx, miles, Entrada, EtiquetaAlerta, EtiquetaEstado, EtiquetaResponsable, Icon, Selector, QuitarFiltros } from './ui';

export interface Filtros {
  q: string; estado: string; etapa: string; actividad: string; flujo: string; regional: string; analista: string; alerta: string; responsable: string; vista: 'mis' | 'todos';
}
export const FILTROS_VACIOS: Filtros = { q: '', estado: 'ACTIVOS', etapa: '', actividad: '', flujo: '', regional: '', analista: '', alerta: '', responsable: '', vista: 'todos' };

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** cubiertos: personas ausentes cuyos casos cubre el usuario (aparecen en "Mis casos"). */
export const filtrarCasos = (casos: Caso[], d: Map<string, Derivados>, f: Filtros, usuarioId?: string, cubiertos: string[] = []) => {
  const q = norm(f.q.trim());
  return casos.filter((c) => {
    if (f.vista === 'mis' && usuarioId && c.analistaId !== usuarioId && !cubiertos.includes(c.analistaId ?? '')) return false;
    // Al buscar (p. ej. un contrato) se ven todos sus PRG, también los ya cerrados.
    if (f.estado === 'ACTIVOS') { if (!q && !requiereSeguimiento(c)) return false; }
    else if (f.estado && c.estado !== f.estado) return false;
    if (f.etapa && ACT[c.actividadId].etapa !== f.etapa) return false;
    if (f.actividad && c.actividadId !== f.actividad) return false;
    if (f.flujo && flujoDe(c) !== f.flujo) return false;
    if (f.regional && c.regional !== f.regional) return false;
    if (f.analista && c.analistaId !== f.analista) return false;
    if (f.responsable && ACT[c.actividadId].responsable !== f.responsable) return false;
    if (f.alerta && d.get(c.codigo)?.alerta !== f.alerta) return false;
    if (q) {
      const txt = norm([c.codigo, c.locatario, c.documento, c.matricula, ...c.contratos, ...c.prgs.map((p) => p.prg), ACT[c.actividadId].nombre, ACT[c.actividadId].etapa].join(' '));
      if (!q.split(/\s+/).every((t) => txt.includes(t))) return false;
    }
    return true;
  });
};

/**
 * universo: casos sobre los que se filtra (p. ej. los de la persona). Si se indica, cada lista solo muestra las
 * opciones que existen en esos casos, con su cantidad: menos ruido y nunca un filtro que da cero.
 * mostrarColaborador: filtro por colaborador (supervisión).
 */
export function BarraFiltros({ f, setF, mostrarVista, mostrarColaborador = mostrarVista, compacto, universo }: { f: Filtros; setF: (f: Filtros) => void; mostrarVista?: boolean; mostrarColaborador?: boolean; compacto?: boolean; universo?: Caso[] }) {
  const { usuarios } = useDatos();
  const set = (k: keyof Filtros, v: string) => setF({ ...f, [k]: v, ...(k === 'etapa' ? { actividad: '' } : {}) });
  const cuenta = useMemo(() => {
    if (!universo) return null;
    const m = new Map<string, number>();
    const suma = (k: string) => m.set(k, (m.get(k) ?? 0) + 1);
    for (const c of universo) { const a = ACT[c.actividadId]; suma('e:' + a.etapa); suma('a:' + a.id); suma('r:' + a.responsable); suma('g:' + c.regional); suma('u:' + (c.analistaId ?? '')); }
    return m;
  }, [universo]);
  const n = (k: string) => (cuenta ? ` (${miles(cuenta.get(k) ?? 0)})` : '');
  const hayOpcion = (k: string, actual: string) => !cuenta || cuenta.has(k) || actual === k.slice(2);
  const acts = ACTIVIDADES.filter((a) => (!f.etapa || a.etapa === f.etapa) && hayOpcion('a:' + a.id, f.actividad));
  const hay = Object.entries(f).some(([k, v]) => k !== 'vista' && v !== FILTROS_VACIOS[k as keyof Filtros]);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[260px] flex-1">
          <Icon n="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-tenue" />
          <Entrada value={f.q} onChange={(e) => set('q', e.target.value)} placeholder="Buscar por contrato, PRG, matrícula, locatario, documento, etapa o actividad" className="pl-9" />
        </div>
        {mostrarVista && (
          <div className="flex rounded-lg border border-borde bg-white p-0.5 text-sm">
            {(['mis', 'todos'] as const).map((v) => <button key={v} onClick={() => setF({ ...f, vista: v })} className={cx('rounded-md px-3 py-1.5 font-medium', f.vista === v ? 'bg-primario text-white' : 'text-tinta-suave')}>{v === 'mis' ? 'Mis casos' : 'Todos'}</button>)}
          </div>
        )}
        <QuitarFiltros activo={hay} onClick={() => setF({ ...FILTROS_VACIOS, vista: f.vista })} />
      </div>
      <div className={cx('grid gap-2', compacto ? 'grid-cols-2 md:grid-cols-4' : mostrarColaborador ? 'grid-cols-2 md:grid-cols-4 xl:grid-cols-8' : 'grid-cols-2 md:grid-cols-3 xl:grid-cols-6')}>
        <Selector value={f.estado} onChange={(e) => set('estado', e.target.value)} aria-label="Estado">
          <option value="ACTIVOS">Activos (requieren gestión)</option><option value="">Todos los estados</option>
          {(['EN TRÁMITE', 'SUSPENDIDO', 'FINALIZADO', 'DESISTIDO'] as Estado[]).map((e) => <option key={e} value={e}>{e}</option>)}
        </Selector>
        <Selector value={f.etapa} onChange={(e) => set('etapa', e.target.value)} aria-label="Etapa"><option value="">Todas las etapas</option>{ETAPAS.filter((e) => hayOpcion('e:' + e, f.etapa)).map((e) => <option key={e} value={e}>{ETAPA_CORTA[e]}{n('e:' + e)}</option>)}</Selector>
        <Selector value={f.actividad} onChange={(e) => set('actividad', e.target.value)} aria-label="Actividad"><option value="">Todas las actividades</option>{acts.map((a) => <option key={a.id} value={a.id}>{a.nombre}{n('a:' + a.id)}</option>)}</Selector>
        <Selector value={f.responsable} onChange={(e) => set('responsable', e.target.value)} aria-label="Responsable"><option value="">Todos los responsables</option>{RESPONSABLES.filter((r) => hayOpcion('r:' + r, f.responsable)).map((r) => <option key={r} value={r}>{RESPONSABLE_NOMBRE[r]}{n('r:' + r)}</option>)}</Selector>
        <Selector value={f.alerta} onChange={(e) => set('alerta', e.target.value)} aria-label="Alerta"><option value="">Todas las alertas</option>{(Object.keys(ALERTA_ESTILO) as AlertaActualizacion[]).map((a) => <option key={a} value={a}>{a}</option>)}</Selector>
        <Selector value={f.flujo} onChange={(e) => set('flujo', e.target.value)} aria-label="Flujo de asignación"><option value="">Todos los flujos</option>{FLUJOS_ASIGNACION.map((x) => <option key={x}>{x}</option>)}</Selector>
        <Selector value={f.regional} onChange={(e) => set('regional', e.target.value)} aria-label="Regional"><option value="">Todas las regionales</option>{REGIONALES.filter((r) => hayOpcion('g:' + r, f.regional)).map((r) => <option key={r} value={r}>{r}{n('g:' + r)}</option>)}</Selector>
        {mostrarColaborador && (
          <Selector value={f.analista} onChange={(e) => set('analista', e.target.value)} aria-label="Colaborador" className={compacto ? '' : 'xl:col-span-2'}>
            <option value="">Todos los colaboradores</option>
            {(['CONTACTO', 'JURIDICO', 'ESCRITURACION', 'CATASTRO'] as const).map((g) => (
              <optgroup key={g} label={EQUIPO_NOMBRE[g]}>{usuarios.filter((u) => u.grupo === g).map((u) => <option key={u.id} value={u.id}>{u.nombre}{n('u:' + u.id)}</option>)}</optgroup>
            ))}
          </Selector>
        )}
      </div>
    </div>
  );
}

type ColId = 'codigo' | 'asignacion' | 'contrato' | 'prg' | 'matricula' | 'ciudad' | 'regional' | 'locatario' | 'documento' | 'estado' | 'etapa' | 'bizagi' | 'actividad' | 'responsable' | 'analista' | 'proxima' | 'proxBizagi' | 'venc' | 'alerta' | 'dias' | 'comentario'
  | 'flujo' | 'prgAnteriores' | 'tipoContrato' | 'finalizacion' | 'diasGestion' | 'alertaGestion' | 'tipoDoc' | 'numDoc' | 'diasAns' | 'alerta90' | 'tCliente' | 'tBanco' | 'tNotaria' | 'tRegistro' | 'tGpa' | 'tCatastro' | 'diasCatastro' | 'estacionamiento' | 'alertaInterna';
const COLS: { id: ColId; t: string; orden?: (c: Caso, d: Derivados) => string | number }[] = [
  { id: 'codigo', t: 'Contrato', orden: (c) => c.contratos[0] ?? c.codigo },
  { id: 'asignacion', t: 'F. asignación', orden: (c) => c.fechaAsignacion },
  { id: 'contrato', t: 'Contrato', orden: (c) => c.contratos[0] },
  { id: 'prg', t: 'PRG actual' },
  { id: 'matricula', t: 'Matrícula', orden: (c) => c.matricula },
  { id: 'ciudad', t: 'Ciudad', orden: (c) => c.municipio },
  { id: 'regional', t: 'Regional', orden: (c) => c.regional },
  { id: 'locatario', t: 'Locatario', orden: (c) => c.locatario },
  { id: 'documento', t: 'Documento' },
  { id: 'estado', t: 'Estado', orden: (c) => c.estado },
  { id: 'etapa', t: 'Etapa', orden: (c) => ACT[c.actividadId].orden },
  { id: 'bizagi', t: 'Etapa Bizagi', orden: (c) => ACT[c.actividadId].orden },
  { id: 'actividad', t: 'Subetapa / actividad', orden: (c) => ACT[c.actividadId].orden },
  { id: 'responsable', t: 'Responsable', orden: (c) => ACT[c.actividadId].responsable },
  { id: 'analista', t: 'Caso en gestión de', orden: (c) => nombreUsuario(c.analistaId) },
  { id: 'proxima', t: 'Próx. gestión GPA', orden: (_c, d) => d.proxima ?? '9999' },
  { id: 'proxBizagi', t: 'Próx. Bizagi', orden: (c) => c.proximaGestionBizagi ?? '9999' },
  // Orden de gestión: franja de atraso del contrato y, dentro de ella, el contrato con más PRG (ordenGestion).
  { id: 'venc', t: 'Vencido', orden: () => 0 },
  { id: 'alerta', t: 'Alerta', orden: (_c, d) => ALERTA_ESTILO[d.alerta].orden },
  { id: 'dias', t: 'Días hábiles', orden: (_c, d) => d.tiempos.total },
  { id: 'comentario', t: 'Último comentario' },
  { id: 'flujo', t: 'Flujo asignación', orden: (c) => flujoDe(c) },
  { id: 'prgAnteriores', t: 'PRG anteriores' },
  { id: 'tipoContrato', t: 'Tipo de contrato', orden: (c) => c.tipoContrato },
  { id: 'finalizacion', t: 'Fecha finalización', orden: (c) => c.hitos.solicitudMutacion ?? '9999' },
  { id: 'diasGestion', t: 'Días en gestión' },
  { id: 'alertaGestion', t: 'Alerta' },
  { id: 'tipoDoc', t: 'Tipo documento', orden: (c) => c.tipoDocumento },
  { id: 'numDoc', t: 'Documento locatario' },
  { id: 'diasAns', t: 'Días calendario ANS', orden: (_c, d) => d.ans.diasCalendario },
  { id: 'alerta90', get t() { return `Alerta ${META_CONTRACTUAL} días`; }, orden: (_c, d) => (d.ans.cumpleContractual ? 1 : 0) },
  { id: 'tCliente', t: 'Tiempo cliente', orden: (_c, d) => d.tiempos.LOCATARIO },
  { id: 'tBanco', t: 'Tiempo banco', orden: (_c, d) => d.tiempos.BANCO },
  { id: 'tNotaria', t: 'Tiempo notaría', orden: (_c, d) => d.tiempos.NOTARIA },
  { id: 'tRegistro', t: 'Tiempo registro', orden: (_c, d) => d.tiempos.REGISTRO },
  { id: 'tGpa', t: 'Tiempo interno GPA', orden: (_c, d) => d.tiempos.GPA },
  { id: 'tCatastro', t: 'Tiempo catastro', orden: (_c, d) => d.tiempos.CATASTRO },
  { id: 'diasCatastro', t: 'Días en mutación', orden: (c) => (c.hitos.solicitudMutacion ? 9000 - aDia(c.hitos.solicitudMutacion) : 0) },
  { id: 'estacionamiento', t: 'Estacionamiento' },
  { id: 'alertaInterna', t: 'Alerta interna', orden: (_c, d) => ALERTA_ESTILO[d.alerta].orden },
];
/** Vista del equipo: lo necesario para decidir qué gestionar; el resto está en la ficha y en los filtros. */
export const COLS_EQUIPO: ColId[] = ['codigo', 'prg', 'matricula', 'locatario', 'actividad', 'venc', 'proxima', 'alerta'];
/** Vista de la coordinación: el contrato y sus alertas internas de vencimiento, y luego la misma estructura del informe al banco. */
export const COLS_BANDEJA: ColId[] = ['codigo', 'prg', 'venc', 'proxima', 'proxBizagi', 'alertaInterna', 'asignacion', 'flujo', 'prgAnteriores', 'tipoContrato', 'matricula', 'ciudad', 'regional', 'estado', 'bizagi', 'etapa', 'actividad', 'responsable', 'analista', 'finalizacion', 'diasGestion', 'alertaGestion', 'locatario', 'tipoDoc', 'numDoc', 'diasAns', 'alerta90', 'tCliente', 'tBanco', 'tNotaria', 'tRegistro', 'tGpa', 'tCatastro', 'diasCatastro', 'dias', 'estacionamiento'];

/** Último comentario para el último campo de las tablas: una línea, con el texto completo al pasar el cursor. */
export function CeldaComentario({ c, internos = true }: { c: Caso; internos?: boolean }) {
  const g = ultimoComentario(c, internos);
  if (!g) return <span className="text-tinta-tenue">—</span>;
  return <span className="block w-[300px] truncate text-xs text-tinta-suave" title={`${fmt(g.fecha.slice(0, 10))}: ${g.comentario}`}><b className="font-medium tabular-nums">{fmt(g.fecha.slice(0, 10))}</b> · {g.comentario}</span>;
}

/**
 * Referencia de un caso en cualquier lista: el CONTRATO es el protagonista (es lo que se gestiona, con todos sus PRG);
 * debajo el PRG. El código interno (COD) no se muestra: queda solo como dato de consulta (title) y en la ficha.
 */
export function RefCaso({ c, href, className }: { c: Caso; href?: string | null; className?: string }) {
  const contrato = c.contratos[0] ?? '—';
  return (
    <span className={cx('inline-block whitespace-nowrap leading-tight', className)} title={`Código interno ${c.codigo}`}>
      {href ? <Link href={href} className="font-semibold text-primario hover:underline">Contrato {contrato}</Link> : <b>Contrato {contrato}</b>}
      <span className="block text-[10.5px] font-normal text-tinta-tenue">{prgActual(c)}</span>
    </span>
  );
}

export function TablaCasos({ casos, columnas, seleccion, onSeleccion, porPagina = 25, hrefCaso = (c: Caso) => `/inmuebles/caso?id=${c.codigo}`, ordenInicial = 'venc', vacio, comentariosInternos }: {
  /** Falso en las vistas del banco: el último comentario no incluye los internos de GPA. */
  comentariosInternos?: boolean;
  casos: Caso[]; columnas?: ColId[]; seleccion?: Set<string>; onSeleccion?: (s: Set<string>) => void; porPagina?: number; hrefCaso?: ((c: Caso) => string) | null; ordenInicial?: ColId; vacio?: React.ReactNode;
}) {
  const { derivados, ausenciasVigentes, usuario, casos: todos, hoy: hoyIso, diag, modo, tieneCoordinacion, normasEtapa } = useDatos();
  const supervision = tieneCoordinacion && modo === 'supervision'; // en supervisión no hay gestión masiva
  const cubiertos = new Set(ausenciasVigentes.filter((a) => a.reemplazoId === usuario?.id).map((a) => a.usuarioId));
  // PRG activos de cada contrato (para «N PRG juntos»).
  const porContrato = useMemo(() => { const m = new Map<string, Caso[]>(); for (const c of todos) if (requiereSeguimiento(c) && c.contratos[0]) m.set(c.contratos[0], [...(m.get(c.contratos[0]) ?? []), c]); return m; }, [todos]);
  const [orden, setOrden] = useState<{ id: ColId; asc: boolean }>({ id: ordenInicial, asc: true });
  const [pag, setPag] = useState(0);
  const ordenados = useMemo(() => {
    const col = COLS.find((c) => c.id === orden.id);
    if (orden.id === 'venc') { const o = ordenGestion(casos, diag).flatMap((g) => g.casos); return orden.asc ? o : [...o].reverse(); }
    if (!col?.orden) return casos;
    const k = (c: Caso) => col.orden!(c, derivados.get(c.codigo)!);
    return [...casos].sort((a, b) => { const x = k(a), y = k(b); const r = x < y ? -1 : x > y ? 1 : 0; return orden.asc ? r : -r; });
  }, [casos, orden, derivados, diag]);
  const paginas = Math.max(1, Math.ceil(ordenados.length / porPagina));
  const p = Math.min(pag, paginas - 1);
  const vis = ordenados.slice(p * porPagina, (p + 1) * porPagina);
  // El último campo de toda tabla de casos es el último comentario.
  const cols = [...(columnas ?? (usuario?.rol === 'COORDINADOR' ? COLS_BANDEJA : COLS_EQUIPO)).filter((id) => id !== 'comentario'), 'comentario' as const].map((id) => COLS.find((c) => c.id === id)!);
  const verInternos = comentariosInternos ?? usuario?.rol !== 'BANCO';
  const todosSel = seleccion && vis.length > 0 && vis.every((c) => seleccion.has(c.codigo));
  const toggle = (cod: string) => { if (!seleccion || !onSeleccion) return; const s = new Set(seleccion); s.has(cod) ? s.delete(cod) : s.add(cod); onSeleccion(s); };
  const celda = (id: ColId, c: Caso, d: Derivados) => {
    const a = ACT[c.actividadId];
    switch (id) {
      // Una fila por caso (PRG + matrícula): se entra por el CONTRATO, que se repite en cada PRG suyo.
      case 'codigo': {
        const hermanos = porContrato.get(c.contratos[0] ?? '') ?? [];
        return (
          <div className="whitespace-nowrap leading-tight" title={`Código interno ${c.codigo}`}>
            {hrefCaso ? <Link href={hrefCaso(c)} className="font-semibold text-primario hover:underline">{c.contratos.join(' · ') || c.codigo}</Link> : <b>{c.contratos.join(' · ') || c.codigo}</b>}
            {hermanos.length > 1 && <div className="text-[10.5px] text-tinta-tenue">{hermanos.length} PRG en el contrato</div>}
          </div>
        );
      }
      case 'asignacion': return fmt(c.fechaAsignacion);
      case 'contrato': return <span className="whitespace-nowrap tabular-nums">{c.contratos.join(' · ')}</span>;
      case 'prg': return <span className="text-[11px] tabular-nums text-tinta-suave" title={c.prgs.map((x) => x.prg).join(' → ')}>{prgActual(c)}{c.prgs.length > 1 && <sup className="ml-0.5 text-primario">{c.prgs.length}</sup>}</span>;
      case 'matricula': return <span className="whitespace-nowrap tabular-nums">{c.matricula}</span>;
      case 'ciudad': return <span className="whitespace-nowrap">{c.municipio.split(',')[0]}</span>;
      case 'regional': return <span className="whitespace-nowrap text-tinta-suave">{c.regional}</span>;
      case 'locatario': return <span className="block max-w-[220px] truncate" title={c.locatario}>{c.locatario}</span>;
      case 'documento': return <span className="whitespace-nowrap tabular-nums text-tinta-suave">{c.tipoDocumento} {c.documento}</span>;
      case 'estado': return <EtiquetaEstado e={c.estado} />;
      case 'etapa': return <span className="whitespace-nowrap">{ETAPA_CORTA[a.etapa]}</span>;
      case 'bizagi': return <span className="whitespace-nowrap text-tinta-suave">{etapaBizagi(c.actividadId)}</span>;
      case 'actividad': return <span className="block max-w-[230px] truncate" title={a.nombre}>{a.nombre}</span>;
      case 'responsable': return <EtiquetaResponsable r={a.responsable} />;
      case 'analista': return <span className="whitespace-nowrap">{nombreUsuario(c.analistaId)}{cubiertos.has(c.analistaId ?? '') && <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800" title="Lo cubres mientras está ausente">cubriendo</span>}</span>;
      case 'venc': { const dg = diag.get(c.codigo); return dg?.nivel === 'vencido' ? <span className="font-semibold tabular-nums text-rojo">{Math.max(1, dg.diasAtraso)} d</span> : dg?.nivel === 'hoy' ? <span className="text-amber-700">hoy</span> : <span className="text-tinta-tenue">—</span>; }
      case 'proxima': return <span className="tabular-nums">{fmt(d.proxima)}</span>;
      case 'proxBizagi': return <span className={cx('tabular-nums', c.proximaGestionBizagi && c.proximaGestionBizagi <= hoyIso && 'font-semibold text-rojo')}>{fmt(c.proximaGestionBizagi)}</span>;
      case 'alerta': return <EtiquetaAlerta a={d.alerta} />;
      case 'dias': return <span className="tabular-nums">{d.tiempos.total}</span>;
      case 'comentario': return <CeldaComentario c={c} internos={verInternos} />;
      case 'flujo': return <span className="whitespace-nowrap">{flujoDe(c)}</span>;
      case 'prgAnteriores': return <span className="whitespace-nowrap text-[11px] tabular-nums text-tinta-suave">{c.prgs.slice(0, -1).map((x) => x.prg).join(' / ') || '—'}</span>;
      case 'tipoContrato': return <span className="whitespace-nowrap">{TIPO_CONTRATO_NOMBRE[c.tipoContrato]}</span>;
      case 'finalizacion': return <span className="tabular-nums">{c.hitos.solicitudMutacion ? fmt(c.hitos.solicitudMutacion) : '—'}</span>;
      case 'diasGestion': return <span className="tabular-nums">{diasEnGestion(c, hoyIso)}</span>;
      case 'alertaGestion': return <span className="whitespace-nowrap text-xs">{alertaGestion(c, hoyIso) || '—'}</span>;
      case 'tipoDoc': return c.tipoDocumento;
      case 'numDoc': return <span className="whitespace-nowrap tabular-nums text-tinta-suave">{c.documento}</span>;
      case 'diasAns': return c.estado === 'DESISTIDO' ? '—' : <span className="tabular-nums">{d.ans.diasCalendario}</span>;
      case 'alerta90': return c.estado === 'DESISTIDO' ? '—' : <span className={cx('whitespace-nowrap text-xs', !d.ans.cumpleContractual && 'font-semibold text-rojo')}>{d.ans.cumpleContractual ? `≤${META_CONTRACTUAL} días` : `>${META_CONTRACTUAL} días`}</span>;
      case 'tCliente': return <span className="tabular-nums">{d.tiempos.LOCATARIO}</span>;
      case 'tBanco': return <span className="tabular-nums">{d.tiempos.BANCO}</span>;
      case 'tNotaria': return <span className="tabular-nums">{d.tiempos.NOTARIA}</span>;
      case 'tRegistro': return <span className="tabular-nums">{d.tiempos.REGISTRO}</span>;
      case 'tGpa': return <span className="tabular-nums">{d.tiempos.GPA}</span>;
      case 'tCatastro': return <span className="tabular-nums">{d.tiempos.CATASTRO}</span>;
      case 'diasCatastro': { const t = tiempoEnMutacion(c, hoyIso, a.etapa === 'MUTACIÓN CATASTRAL'); return t ? <span className={cx('whitespace-nowrap text-xs tabular-nums', t.fuera && 'font-semibold text-rojo')} title="Se mide aparte: no suma al ANS del banco.">{t.texto}</span> : <span className="text-tinta-tenue">—</span>; }
      case 'estacionamiento': return <span className="block max-w-[220px] truncate text-xs" title={textoEstacionamiento(c, hoyIso, normasEtapa)}>{textoEstacionamiento(c, hoyIso, normasEtapa)}</span>;
      case 'alertaInterna': return <EtiquetaAlerta a={d.alerta} />;
    }
  };
  if (!casos.length) return <>{vacio ?? <div className="py-10 text-center text-sm text-tinta-tenue">No hay casos con estos filtros.</div>}</>;
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-borde bg-fondo/60 text-left text-[11px] tracking-wide text-tinta-suave">
              {seleccion && <th className="w-9 px-3 py-2"><input type="checkbox" aria-label="Seleccionar página" checked={!!todosSel} onChange={() => { const s = new Set(seleccion); vis.forEach((c) => (todosSel ? s.delete(c.codigo) : s.add(c.codigo))); onSeleccion!(s); }} /></th>}
              {cols.map((c) => (
                <th key={c.id} className="whitespace-nowrap px-3 py-2 font-semibold">
                  {c.orden ? <button className="inline-flex items-center gap-1 hover:text-tinta" onClick={() => setOrden({ id: c.id, asc: orden.id === c.id ? !orden.asc : true })}>{c.t}{orden.id === c.id && <Icon n={orden.asc ? 'up' : 'down'} className="h-3 w-3" />}</button> : c.t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {vis.map((c) => {
              const d = derivados.get(c.codigo)!;
              const contrato = c.contratos[0] ?? '';
              const hermanos = porContrato.get(contrato) ?? [];
              return (
                <React.Fragment key={c.codigo}>
                <tr className={cx('border-b border-borde-suave hover:bg-primario-suave/40', seleccion?.has(c.codigo) && 'bg-primario-suave/60')}>
                  {seleccion && <td className="px-3 py-2"><input type="checkbox" aria-label={`Seleccionar ${c.codigo}`} checked={seleccion.has(c.codigo)} onChange={() => toggle(c.codigo)} /></td>}
                  {cols.map((col) => <td key={col.id} className="px-3 py-2 align-middle">{celda(col.id, c, d)}</td>)}
                </tr>
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between px-3 py-2.5 text-xs text-tinta-suave">
        <span>{miles(p * porPagina + 1)}–{miles(Math.min(ordenados.length, (p + 1) * porPagina))} de {ordenados.length.toLocaleString('es-CO')} casos</span>
        <div className="flex items-center gap-1">
          <button disabled={p === 0} onClick={() => setPag(p - 1)} className="rounded-md border border-borde bg-white px-2 py-1 disabled:opacity-40" aria-label="Anterior"><Icon n="left" className="h-3.5 w-3.5" /></button>
          <span className="px-2">Página {p + 1} de {paginas}</span>
          <button disabled={p >= paginas - 1} onClick={() => setPag(p + 1)} className="rounded-md border border-borde bg-white px-2 py-1 disabled:opacity-40" aria-label="Siguiente"><Icon n="right" className="h-3.5 w-3.5" /></button>
        </div>
      </div>
    </div>
  );
}

/** Filas para el informe descargable: mismas columnas de la base actual. */
const nombreTraza = (id: string) => (id === 'sistema' ? 'Plataforma' : id === 'portal' ? 'Locatario' : nombreUsuario(id));

export const filasInforme = (casos: Caso[], d: Map<string, Derivados>, interno: boolean, prgSeparado = false, informe?: { hoy: string; normas: Record<Etapa, NormaEtapa>; corte: string | null }, operativo = false) => {
  // prgSeparado (Buscar casos): una fila por PRG, con el contrato de primero y el PRG y la matrícula propios de esa fila.
  if (prgSeparado) {
    const encabezado = ['CONTRATO', 'PRG ACTUAL', 'PRG ANTERIORES', 'MATRÍCULA', 'FECHA ASIGNACIÓN', 'FLUJO ASIGNACIÓN', 'TIPO DE CONTRATO', 'LOCATARIO', 'TIPO DOCUMENTO', 'DOCUMENTO LOCATARIO', 'CONTACTO PRINCIPAL', 'CELULAR', 'TELÉFONO FIJO', 'CORREO', 'CIUDAD', 'REGIONAL', 'TIPO INMUEBLE', 'DESCRIPCIÓN INMUEBLE', 'OPCIÓN DE COMPRA', 'ESTADO DEL CASO', 'ETAPA', 'ETAPA BIZAGI', 'ACTIVIDAD ACTUAL', 'ACTIVIDAD ACTUAL BANCO', 'RESPONSABLE', ...(interno ? ['CASO EN GESTIÓN DE'] : []), 'FECHA ÚLTIMA GESTIÓN', 'FECHA PRÓXIMA GESTIÓN GPA', 'ALERTA ACTUALIZACIÓN BASE', 'FECHA ENVÍO BUEN REGISTRO', 'FECHA RADICACIÓN MUTACIÓN', 'DÍAS CALENDARIO ANS', 'ALERTA 90 DÍAS', 'CÓDIGO INTERNO', 'TRAZABILIDAD (LA MÁS RECIENTE PRIMERO)'];
    // Operativo y abogado: sin las columnas que solo usa la coordinación.
    const quitar = operativo ? ['ACTIVIDAD ACTUAL BANCO', 'FECHA ENVÍO BUEN REGISTRO', 'FECHA RADICACIÓN MUTACIÓN', 'CÓDIGO INTERNO'].map((t) => encabezado.indexOf(t)) : [];
    const sinCols = <T,>(f: T[]) => f.filter((_, i) => !quitar.includes(i));
    return [sinCols(encabezado), ...casos.map((c) => {
      const x = d.get(c.codigo)!; const a = ACT[c.actividadId]; const k = c.contactos[0];
      const ult = [...c.gestiones].reverse().find((g) => interno || !g.interno);
      return sinCols<string | number>([c.contratos.join(' - '), prgActual(c), c.prgs.slice(0, -1).map((p) => p.prg).join(' / '), c.matricula, c.fechaAsignacion, flujoDe(c), c.tipoContrato, c.locatario, c.tipoDocumento, c.documento, k?.nombre ?? '', k?.telefono ?? '', k?.telefonoFijo ?? '', k?.correo ?? '', c.municipio, c.regional, c.tipoInmueble, c.descripcionInmueble, c.opcionCompra, c.estado, a.etapa, etapaBizagi(c.actividadId), a.nombre, a.actividadBanco, RESPONSABLE_NOMBRE[a.responsable], ...(interno ? [enGestionDe(c.analistaId)] : []), ult?.fecha.slice(0, 10) ?? '', x.proxima ?? '', x.alerta === 'Sin alerta' ? '' : x.alerta, c.hitos.envioBuenRegistro ?? '', c.hitos.solicitudMutacion ?? '', c.estado === 'DESISTIDO' ? '' : x.ans.diasCalendario, c.estado === 'DESISTIDO' ? '' : x.ans.cumpleContractual ? `≤${META_CONTRACTUAL} días calendario` : `>${META_CONTRACTUAL} días calendario`, c.codigo, trazabilidadCompleta(c, interno, nombreTraza)]);
    })];
  }
  // Informe al banco: la estructura del informe manual (BD Asignación diaria cancelados) con lo que aporta la plataforma.
  const { hoy, normas, corte } = informe!;
  const enc = ['FECHA ASIGNACIÓN', 'FLUJO ASIGNACIÓN', 'PRG', 'PRG ACTUAL', 'TIPO DE CONTRATO', '# CONTRATO LEASING', 'MATRÍCULA', 'CIUDAD', 'REGIONAL', 'ESTADO DEL CASO', 'ETAPA BIZAGI', 'ETAPA', 'ACTIVIDAD ACTUAL', 'RESPONSABLE', ...(interno ? ['CASO EN GESTIÓN DE'] : []), 'TRAZABILIDAD DE GESTIÓN', 'FECHA FINALIZACIÓN', 'DÍAS EN GESTIÓN', 'ALERTA', 'LOCATARIO', 'TIPO DOCUMENTO', 'DOCUMENTO LOCATARIO', 'DÍAS CALENDARIO ANS', 'ALERTA 90 DÍAS', 'TIEMPO CLIENTE', 'TIEMPO BANCO', 'TIEMPO NOTARÍA', 'TIEMPO REGISTRO', 'TIEMPO INTERNO GPA', 'TIEMPO CATASTRO', 'TOTAL DÍAS HÁBILES', 'ESTACIONAMIENTO', ...(corte ? [`ACTIVIDAD AL CORTE ${fmt(corte)}`, 'CAMBIO DE ACTIVIDAD'] : [])];
  const filas = casos.map((c) => {
    const x = d.get(c.codigo)!; const a = ACT[c.actividadId];
    const anteriores = c.prgs.slice(0, -1).map((p) => p.prg).join(' / ');
    const enCorte = corte ? actividadEnFecha(c, corte) : null;
    return [c.fechaAsignacion, flujoDe(c), anteriores, prgActual(c), TIPO_CONTRATO_NOMBRE[c.tipoContrato], c.contratos.join(' - '), c.matricula, c.municipio, c.regional, c.estado, etapaBizagi(c.actividadId), a.etapa, a.nombre, RESPONSABLE_NOMBRE[a.responsable], ...(interno ? [enGestionDe(c.analistaId)] : []), trazabilidadCompleta(c, interno, nombreTraza),
      c.hitos.solicitudMutacion ?? '', diasEnGestion(c, hoy), alertaGestion(c, hoy), c.locatario, c.tipoDocumento, c.documento,
      c.estado === 'DESISTIDO' ? '' : x.ans.diasCalendario, c.estado === 'DESISTIDO' ? '' : x.ans.cumpleContractual ? `≤${META_CONTRACTUAL} días calendario` : `>${META_CONTRACTUAL} días calendario`, x.tiempos.LOCATARIO, x.tiempos.BANCO, x.tiempos.NOTARIA, x.tiempos.REGISTRO, x.tiempos.GPA, x.tiempos.CATASTRO, x.tiempos.total, textoEstacionamiento(c, hoy, normas),
      ...(corte ? [enCorte ? ACT[enCorte].nombre : 'Sin caso al corte', cambioDeActividad(c, corte)] : [])];
  });
  return [enc, ...filas];
};

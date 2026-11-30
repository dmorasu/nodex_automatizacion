'use client';
import { tiempoEnMutacion } from '@/lib/inmuebles/dominio/parametros';
import { flujoDe, FLUJOS_ASIGNACION } from '@/lib/inmuebles/dominio/actividades';
import Link from 'next/link';
import React, { useEffect, useMemo, useRef, useState } from 'react';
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
          <div className="flex rounded-lg border border-borde bg-white p-0.5 text-xs">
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
  const [abierto, setAbierto] = useState<string | null>(null);
  // La tabla suele ser más ancha que la pantalla (desplazamiento horizontal): el detalle abierto se queda
  // pegado a la izquierda con el ancho visible para que no se corte.
  const refScroll = useRef<HTMLDivElement>(null);
  const [anchoVisible, setAnchoVisible] = useState<number | null>(null);
  const sinCasos = casos.length === 0;
  useEffect(() => {
    const el = refScroll.current;
    if (!el) return;
    const obs = new ResizeObserver(() => setAnchoVisible(el.clientWidth));
    obs.observe(el);
    return () => obs.disconnect();
  }, [sinCasos]); // sin casos la tabla no existe: se vuelve a medir cuando aparece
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
  if (!casos.length) return <>{vacio ?? <div className="py-10 text-center text-xs text-tinta-tenue">No hay casos con estos filtros.</div>}</>;
  // Fila que se abre con el detalle, como las tablas de Nodex Gastos: clic en cualquier parte de la fila
  // (menos enlaces, botones y casillas, que hacen lo suyo).
  const alClicFila = (e: React.MouseEvent, cod: string) => {
    if ((e.target as HTMLElement).closest('a, button, input, label')) return;
    setAbierto((x) => (x === cod ? null : cod));
  };
  const nCols = cols.length + (seleccion ? 1 : 0);
  return (
    <div>
      <div ref={refScroll} className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr className="border-b border-borde">
              {seleccion && <th className="w-9 px-4 py-3"><input type="checkbox" aria-label="Seleccionar página" checked={!!todosSel} onChange={() => { const s = new Set(seleccion); vis.forEach((c) => (todosSel ? s.delete(c.codigo) : s.add(c.codigo))); onSeleccion!(s); }} /></th>}
              {cols.map((c, i) => (
                <th key={c.id} className={cx('whitespace-nowrap px-3 py-3 font-semibold', i === 0 && !seleccion && 'pl-4')}>
                  {c.orden ? <button className={cx('inline-flex items-center gap-1 uppercase tracking-wide hover:text-slate-700', orden.id === c.id && 'text-cyan-700')} onClick={() => setOrden({ id: c.id, asc: orden.id === c.id ? !orden.asc : true })}>{c.t}{orden.id === c.id && <Icon n={orden.asc ? 'up' : 'down'} className="h-3 w-3" />}</button> : c.t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {vis.map((c) => {
              const d = derivados.get(c.codigo)!;
              const expandido = abierto === c.codigo;
              return (
                <React.Fragment key={c.codigo}>
                  <tr onClick={(e) => alClicFila(e, c.codigo)} aria-expanded={expandido}
                    className={cx('cursor-pointer transition-colors', expandido ? 'bg-cyan-50/50' : seleccion?.has(c.codigo) ? 'bg-primario-suave/60' : 'hover:bg-slate-50')}>
                    {seleccion && <td className="px-4 py-3.5"><input type="checkbox" aria-label={`Seleccionar ${c.codigo}`} checked={seleccion.has(c.codigo)} onChange={() => toggle(c.codigo)} /></td>}
                    {cols.map((col, i) => (
                      <td key={col.id} className={cx('px-3 py-3.5 align-middle text-slate-600', i === 0 && !seleccion && 'pl-4')}>
                        {i === 0 ? (
                          <div className="flex items-center gap-2">
                            <Icon n="right" className={cx('h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200', expandido && 'rotate-90 text-cyan-600')} />
                            {celda(col.id, c, d)}
                          </div>
                        ) : celda(col.id, c, d)}
                      </td>
                    ))}
                  </tr>
                  {expandido && (
                    <tr className="bg-cyan-50/30">
                      <td colSpan={nCols} className="p-0">
                        <div className="sticky left-0 px-4 pb-4 pt-1" style={anchoVisible ? { width: anchoVisible } : undefined}>
                          <DetalleFila c={c} d={d} href={hrefCaso ? hrefCaso(c) : null} internos={verInternos} />
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-borde-suave px-4 py-3 text-xs text-slate-500">
        <span><b className="font-semibold text-slate-700">{miles(p * porPagina + 1)}–{miles(Math.min(ordenados.length, (p + 1) * porPagina))}</b> de {miles(ordenados.length)} casos</span>
        <div className="flex items-center gap-2">
          <span>Página {p + 1} de {paginas}</span>
          <button disabled={p === 0} onClick={() => setPag(p - 1)} className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white px-2 text-slate-600 transition hover:bg-slate-50 disabled:opacity-40" aria-label="Anterior"><Icon n="left" className="h-3.5 w-3.5" /></button>
          <button disabled={p >= paginas - 1} onClick={() => setPag(p + 1)} className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white px-2 text-slate-600 transition hover:bg-slate-50 disabled:opacity-40" aria-label="Siguiente"><Icon n="right" className="h-3.5 w-3.5" /></button>
        </div>
      </div>
    </div>
  );
}

/**
 * Detalle que se abre debajo de la fila: lo que se necesita para decidir sin entrar al caso (locatario y
 * contacto, inmueble, en qué va con sus etapas y tiempos, y las últimas gestiones). Al banco no se le muestran
 * contactos, persona a cargo ni comentarios internos.
 */
function DetalleFila({ c, d, href, internos }: { c: Caso; d: Derivados; href: string | null; internos: boolean }) {
  const { usuario, diag } = useDatos();
  const banco = usuario?.rol === 'BANCO';
  const a = ACT[c.actividadId];
  const iActual = ETAPAS.indexOf(a.etapa);
  const fin = c.actividadId === 'mutacion-finalizada';
  const k = c.contactos[0];
  const dg = diag.get(c.codigo);
  const ans = c.estado === 'DESISTIDO' ? null : d.ans.diasCalendario;
  const gestiones = [...c.gestiones].filter((g) => (internos || !g.interno) && g.comentario).sort((x, y) => y.fecha.localeCompare(x.fecha)).slice(0, 3);
  const bloque = (icono: string, titulo: string, contenido: React.ReactNode) => (
    <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-3.5">
      <div className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400"><Icon n={icono} className="h-3.5 w-3.5" />{titulo}</div>
      {contenido}
    </div>
  );
  const dato = (t: string, v: React.ReactNode) => (
    <div className="flex items-baseline justify-between gap-3 py-0.5"><span className="shrink-0 text-slate-400">{t}</span><span className="min-w-0 truncate text-right font-medium text-slate-700">{v || '—'}</span></div>
  );
  return (
    <div className="ml-5 space-y-3 rounded-xl border border-cyan-100 bg-white/70 p-3 shadow-sm">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {bloque('user', 'Locatario', <>
          <div className="truncate text-sm font-semibold text-slate-800" title={c.locatario}>{c.locatario}</div>
          <div className="text-slate-500">{c.tipoDocumento} {c.documento}</div>
          {!banco && k && (
            <div className="mt-2 space-y-0.5 border-t border-slate-100 pt-2 text-slate-600">
              {k.telefono && <div className="flex items-center gap-1.5"><Icon n="phone" className="h-3.5 w-3.5 text-slate-400" /><span className="tabular-nums">{k.telefono}</span></div>}
              {k.correo && <div className="flex items-center gap-1.5"><Icon n="mail" className="h-3.5 w-3.5 text-slate-400" /><span className="truncate">{k.correo}</span></div>}
            </div>
          )}
        </>)}
        {bloque('building', 'Inmueble', <div className="text-slate-600">
          {dato('Matrícula', <span className="tabular-nums">{c.matricula}</span>)}
          {dato('Tipo', c.tipoInmueble)}
          {dato('Ciudad', c.municipio.split(',')[0])}
          {dato('Regional', c.regional)}
        </div>)}
        {bloque('layers', 'En qué va', <>
          <div className="flex gap-1">{ETAPAS.map((e, i) => <span key={e} title={ETAPA_CORTA[e]} className={cx('h-1.5 flex-1 rounded-full', i < iActual || fin ? 'bg-emerald-500' : i === iActual ? 'bg-cyan-500' : 'bg-slate-200')} />)}</div>
          <div className="mt-2 text-[11px] font-semibold text-cyan-700">{ETAPA_CORTA[a.etapa]}</div>
          <div className="truncate text-sm font-semibold text-slate-800" title={a.nombre}>{a.nombre}</div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5"><EtiquetaResponsable r={a.responsable} />{c.estado !== 'EN TRÁMITE' && <EtiquetaEstado e={c.estado} />}</div>
          {!banco && <div className="mt-1.5 text-slate-500">A cargo de <b className="font-semibold text-slate-700">{nombreUsuario(c.analistaId)}</b></div>}
        </>)}
        {bloque('clock', 'Tiempos', <div className="text-slate-600">
          {!banco && dato('Próxima gestión', <span className={cx('tabular-nums', dg?.nivel === 'vencido' && 'text-rojo', dg?.nivel === 'hoy' && 'text-amber-700')}>{fmt(d.proxima)}</span>)}
          {dato('Asignación', <span className="tabular-nums">{fmt(c.fechaAsignacion)}</span>)}
          {dato('Días hábiles', <span className="tabular-nums">{d.tiempos.total}</span>)}
          {ans != null && (
            <div className="mt-1.5">
              <div className="flex justify-between text-[11px]"><span className="text-slate-400">ANS {META_CONTRACTUAL} días</span><span className={cx('font-semibold tabular-nums', ans > META_CONTRACTUAL ? 'text-rojo' : 'text-slate-700')}>Día {ans}</span></div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={cx('h-full rounded-full', ans > META_CONTRACTUAL ? 'bg-red-500' : ans >= META_CONTRACTUAL * 0.75 ? 'bg-amber-500' : 'bg-cyan-500')} style={{ width: `${Math.min(100, (ans / META_CONTRACTUAL) * 100)}%` }} /></div>
            </div>
          )}
        </div>)}
      </div>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
        <div className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400"><Icon n="edit" className="h-3.5 w-3.5" />Últimas gestiones</div>
          {gestiones.length ? (
            <ul className="space-y-1.5">
              {gestiones.map((g) => (
                <li key={g.id} className="flex gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" />
                  <span className="min-w-0 text-slate-600"><b className="font-medium tabular-nums text-slate-700">{fmt(g.fecha.slice(0, 10))}</b><span className="text-slate-400"> · {nombreTraza(g.usuarioId)}</span>{g.interno && <span className="ml-1 rounded bg-slate-100 px-1 text-[10px] text-slate-500">interno</span>}<span className="block">{g.comentario}</span></span>
                </li>
              ))}
            </ul>
          ) : <span className="text-slate-400">—</span>}
        </div>
        {href && (
          <Link href={href} className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md bg-cyan-600 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-cyan-700">
            Abrir caso<Icon n="arrow" className="h-3.5 w-3.5" />
          </Link>
        )}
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

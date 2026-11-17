'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import type React from 'react';
import { ACT } from '@/lib/inmuebles/dominio/actividades';
import type { Caso } from '@/lib/inmuebles/dominio/tipos';
import { prgActual } from '@/lib/inmuebles/dominio/motor';
import { ordenGestion } from '@/lib/inmuebles/dominio/prioridad';
import { nombreUsuario, useDatos } from '@/components/inmuebles/store';
import { Boton, cx, DatoContacto, Icon, Selector, Vacio } from './ui';
import { GestionRapida } from './ficha';

/** Tipos de alerta que el usuario puede usar para filtrar su cola. */
export const FILTROS_SENAL: { id: string; t: string; icono: string }[] = [
  { id: 'agendada', t: 'Llamadas agendadas', icono: 'calendar' },
  { id: 'bizagi', t: 'Fecha Bizagi vencida o de hoy', icono: 'clock' },
  { id: 'mercurio', t: 'Mercurio pendiente', icono: 'file' },
  { id: 'solicitud', t: 'Locatario pidió contacto', icono: 'phone' },
  { id: 'solicitud-juridica', t: 'Consulta jurídica del locatario', icono: 'shield' },
  { id: 'vencido', t: 'Seguimiento vencido', icono: 'alert' },
  { id: 'hoy', t: 'Vence hoy', icono: 'clock' },
  { id: 'primer-contacto', t: 'Primer contacto', icono: 'phone' },
  { id: 'escalar', t: 'Escalar al banco', icono: 'building' },
  { id: 'critico-contacto', t: 'Sin contacto 3+ semanas', icono: 'flag' },
  { id: 'docs', t: 'Documentos por revisar', icono: 'file' },
  { id: 'faltan-docs', t: 'Documentos por cargar', icono: 'upload' },
  { id: 'radicacion', t: 'Radicación vencida', icono: 'map' },
  { id: 'mutacion90', t: 'Mutación cerca o fuera de plazo', icono: 'clock' },
  { id: 'ans', t: 'ANS en riesgo o vencido', icono: 'shield' },
  { id: 'prediccion', t: 'Pronóstico: superaría el ANS', icono: 'chart' },
  { id: 'estacionado', t: 'Más tiempo de lo normal', icono: 'clock' },
  { id: 'sin-contacto', t: 'Sin datos de contacto', icono: 'mail' },
];


/** Cola de trabajo priorizada: cada fila dice qué pasa, qué hacer y lleva directo al caso. */
export function ColaTrabajo({ casos, max = 30, mostrarAnalista = false, distintivo, filtro: filtroExt, onFiltro, barra, rapida = false }: { casos: Caso[]; max?: number; mostrarAnalista?: boolean; distintivo?: string; /** «Gestionar» abre el panel lateral en vez de la ficha (Mi día). */ rapida?: boolean; /** Otros filtros de la pantalla, en la misma fila del filtro de alertas. */ barra?: React.ReactNode; /** Filtro controlado desde afuera (p. ej. las tarjetas «Qué te toca hoy»). */ filtro?: string; onFiltro?: (f: string) => void }) {
  const { diag, cubiertosPor, usuario, esContingencia, modo, tieneCoordinacion } = useDatos();
  const supervision = tieneCoordinacion && modo === 'supervision'; // en supervisión no hay gestión masiva
  const [filtroInt, setFiltroInt] = useState('');
  const filtro = filtroExt ?? filtroInt;
  const setFiltro = onFiltro ?? setFiltroInt;
  const [todos, setTodos] = useState(false);
  const [abierto, setAbierto] = useState<string | null>(null);
  const cubiertos = new Set(cubiertosPor(usuario?.id));
  const conteo = useMemo(() => {
    const m: Record<string, number> = {};
    for (const c of casos) for (const s of diag.get(c.codigo)!.senales) m[s.id] = (m[s.id] ?? 0) + 1;
    return m;
  }, [casos, diag]);
  const lista = filtro ? casos.filter((c) => diag.get(c.codigo)!.senales.some((s) => s.id === filtro)) : casos;
  // Se trabaja por CONTRATO: los PRG del mismo contrato van juntos (se gestionan en una sola gestión masiva).
  // Orden: franja de atraso del contrato y, dentro de ella, el contrato con más PRG (ordenGestion).
  const grupos = useMemo(() => ordenGestion(lista, diag), [lista, diag]);
  const vis = todos ? grupos : grupos.slice(0, max);
  if (!casos.length) return <>{barra && <div className="flex flex-wrap items-center gap-2 border-b border-borde-suave px-4 py-2.5">{barra}</div>}<Vacio titulo="Nada pendiente aquí" icono="check" /></>;
  // Fila compacta (rediseño 2026-11-17): contrato, locatario, actividad y un solo distintivo de urgencia.
  // El «qué hacer» y el detalle de las alertas están en la ficha; aquí solo se cuentan.
  const ESTADO: Record<string, string> = { vencido: 'bg-red-50 text-red-700 ring-red-200', hoy: 'bg-amber-50 text-amber-800 ring-amber-200' };
  const PUNTO: Record<string, string> = { vencido: 'bg-red-500', hoy: 'bg-amber-400', pronto: 'bg-sky-400', 'al-dia': 'bg-emerald-400', 'sin-seguimiento': 'bg-slate-300' };
  const senales = FILTROS_SENAL.filter((f) => conteo[f.id]);
  return (
    <div>
      {(senales.length > 1 || barra) && (
        <div className="flex flex-wrap items-center gap-2 border-b border-borde-suave px-4 py-2.5">
          {senales.length > 1 && <Selector value={filtro} onChange={(e) => setFiltro(e.target.value)} className="h-8 w-auto max-w-full py-0 text-xs">
            <option value="">Todas las alertas</option>
            {senales.map((f) => <option key={f.id} value={f.id}>{f.t} ({conteo[f.id]})</option>)}
          </Selector>}
          {barra}
        </div>
      )}
      <ol className="divide-y divide-borde-suave">
        {vis.map(({ contrato, casos: cs }, i) => {
          const c = cs[0];
          const dg = diag.get(c.codigo)!;
          const a = ACT[c.actividadId];
          const extra = dg.senales.filter((s) => !['vencido', 'hoy', 'pronto'].includes(s.id));
          const llamar = a.etapa === 'CONTACTO CON EL LOCATARIO' || !!c.llamadaAgendada || !!c.solicitudPortal;
          const tel = c.solicitudPortal?.telefono || c.contactos[0]?.telefono;
          return (
            <li key={c.codigo} className="group flex items-center gap-3 px-4 py-3 transition hover:bg-fondo/70">
              <span className={cx('h-2.5 w-2.5 shrink-0 rounded-full', PUNTO[dg.nivel])} />
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                  <Link href={`/inmuebles/caso?id=${c.codigo}&cola=1`} className="font-semibold text-tinta hover:text-primario">Contrato {contrato}</Link>
                  <span className="min-w-0 truncate text-xs text-tinta-suave">{c.locatario}</span>
                  {distintivo && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-800">{distintivo}</span>}
                  {cubiertos.has(c.analistaId ?? '') && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">cubriendo a {nombreUsuario(c.analistaId).split(' ')[0]}</span>}
                  {esContingencia(c) && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">de {nombreUsuario(c.analistaId).split(' ')[0]}</span>}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-tinta-tenue">
                  <span className="text-tinta-suave">{a.nombre}</span>
                  <span title={cs.map((x) => prgActual(x)).join(' · ')}>{cs.length > 1 ? `${cs.length} PRG` : prgActual(c)}</span>
                  {mostrarAnalista && <span>{nombreUsuario(c.analistaId)}</span>}
                  {llamar && tel && <DatoContacto tipo="tel" valor={tel} />}
                  {extra.length > 0 && <span className="inline-flex items-center gap-1" title={extra.map((s) => s.texto).join('\n')}><Icon n="alert" className="h-3 w-3" />{extra.length} {extra.length === 1 ? 'alerta' : 'alertas'}</span>}
                  {cs.length > 1 && !supervision && <Link href={`/inmuebles/masiva?codigos=${cs.map((x) => x.codigo).join(',')}`} className="font-medium text-primario hover:underline">Gestionar juntos</Link>}
                </div>
              </div>
              {ESTADO[dg.nivel] && <span className={cx('hidden shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 sm:inline', ESTADO[dg.nivel])}>{dg.nivel === 'vencido' ? `Vencido · ${dg.diasAtraso} d` : 'Hoy'}</span>}
              {rapida && !supervision
                ? <Boton v={i === 0 ? 'primario' : 'secundario'} className="h-8 shrink-0 px-3 text-xs" onClick={() => setAbierto(c.codigo)}>Gestionar</Boton>
                : <Link href={`/inmuebles/caso?id=${c.codigo}&cola=1`} className="shrink-0"><Boton v={i === 0 ? 'primario' : 'secundario'} className="h-8 px-3 text-xs">Gestionar</Boton></Link>}
            </li>
          );
        })}
      </ol>
      {rapida && (() => {
        // El siguiente es el primer caso del contrato que sigue en el orden de la cola
        const k = grupos.findIndex((g) => g.casos.some((x) => x.codigo === abierto));
        return <GestionRapida codigo={abierto} siguiente={k >= 0 ? grupos[k + 1]?.casos[0]?.codigo ?? null : null} onCambiar={setAbierto} onCerrar={() => setAbierto(null)} />;
      })()}
      {grupos.length > max && <button onClick={() => setTodos(!todos)} className="w-full border-t border-borde-suave py-2.5 text-xs font-medium text-primario hover:bg-fondo">{todos ? 'Ver menos' : `Ver los ${grupos.length} contratos`}</button>}
    </div>
  );
}

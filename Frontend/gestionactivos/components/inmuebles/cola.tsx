'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ACT, ETAPA_CORTA } from '@/lib/inmuebles/dominio/actividades';
import type { Caso } from '@/lib/inmuebles/dominio/tipos';
import { prgActual } from '@/lib/inmuebles/dominio/motor';
import { ordenGestion } from '@/lib/inmuebles/dominio/prioridad';
import { nombreUsuario, useDatos } from '@/components/inmuebles/store';
import { NIVEL_ESTILO } from './situacion';
import { Boton, cx, DatoContacto, EtiquetaResponsable, Icon, Vacio } from './ui';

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

const primeraFrase = (s: string) => (s.split(/(?<=\.)\s/)[0] ?? s);

/** Cola de trabajo priorizada: cada fila dice qué pasa, qué hacer y lleva directo al caso. */
export function ColaTrabajo({ casos, max = 30, mostrarAnalista = false, distintivo, filtro: filtroExt, onFiltro }: { casos: Caso[]; max?: number; mostrarAnalista?: boolean; distintivo?: string; /** Filtro controlado desde afuera (p. ej. las tarjetas «Qué te toca hoy»). */ filtro?: string; onFiltro?: (f: string) => void }) {
  const { diag, cubiertosPor, usuario, esContingencia, modo, tieneCoordinacion } = useDatos();
  const supervision = tieneCoordinacion && modo === 'supervision'; // en supervisión no hay gestión masiva
  const [filtroInt, setFiltroInt] = useState('');
  const filtro = filtroExt ?? filtroInt;
  const setFiltro = onFiltro ?? setFiltroInt;
  const [todos, setTodos] = useState(false);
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
  if (!casos.length) return <Vacio titulo="¡No tienes pendientes!" texto="Todos tus casos están al día. Revisa los próximos a vencer en la bandeja." icono="check" />;
  return (
    <div>
      <div className="flex flex-wrap gap-1.5 border-b border-borde-suave px-4 py-3">
        <button onClick={() => setFiltro('')} className={cx('rounded-full px-3 py-1 text-xs font-medium', !filtro ? 'bg-tinta text-white' : 'bg-fondo text-tinta-suave hover:text-tinta')}>Todo ({(() => { const n = new Set(casos.map((c) => c.contratos[0] || c.codigo)).size; return `${n} ${n === 1 ? 'contrato' : 'contratos'}`; })()})</button>
        {FILTROS_SENAL.filter((f) => conteo[f.id]).map((f) => (
          <button key={f.id} onClick={() => setFiltro(filtro === f.id ? '' : f.id)} className={cx('flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium', filtro === f.id ? 'bg-tinta text-white' : 'bg-fondo text-tinta-suave hover:text-tinta')}>
            <Icon n={f.icono} className="h-3 w-3" />{f.t} ({conteo[f.id]})
          </button>
        ))}
      </div>
      <ol className="divide-y divide-borde-suave">
        {vis.map(({ contrato, casos: cs }, i) => {
          const c = cs[0];
          const dg = diag.get(c.codigo)!;
          const e = NIVEL_ESTILO[dg.nivel];
          const a = ACT[c.actividadId];
          const extra = dg.senales.filter((s) => !['vencido', 'hoy', 'pronto'].includes(s.id));
          // Datos de contacto a la mano cuando la gestión es llamar o escribir al locatario.
          const llamar = a.etapa === 'CONTACTO CON EL LOCATARIO' || !!c.llamadaAgendada || !!c.solicitudPortal;
          const k = c.contactos[0];
          return (
            <li key={c.codigo} className={cx('grid gap-x-4 gap-y-1.5 border-l-4 px-4 py-3 hover:bg-fondo/60 md:grid-cols-[minmax(0,1fr)_auto]', e.borde)}>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="w-5 text-right text-xs tabular-nums text-tinta-tenue">{i + 1}</span>
                  <Link href={`/inmuebles/caso?id=${c.codigo}&cola=1`} className="font-semibold text-primario hover:underline">Contrato {contrato}</Link>
                  {distintivo && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-800">{distintivo}</span>}
                  {cs.length > 1 && <span className="rounded bg-primario-suave px-1.5 py-0.5 text-[10.5px] font-semibold text-primario" title={cs.map((x) => `${x.codigo} · ${prgActual(x)}`).join('\n')}>Contiene {cs.length} PRG</span>}
                  <span className={cx('rounded-md px-1.5 py-0.5 text-[11px] font-semibold', e.fondo, e.texto)}>{dg.nivel === 'vencido' ? `Vencido ${dg.diasAtraso} d` : dg.nivel === 'hoy' ? 'Hoy' : e.etiqueta}</span>
                  <span className="truncate text-sm text-tinta">{c.locatario}</span>
                  {cubiertos.has(c.analistaId ?? '') && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">cubriendo a {nombreUsuario(c.analistaId).split(' ')[0]}</span>}
                  {esContingencia(c) && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">contingencia · de {nombreUsuario(c.analistaId).split(' ')[0]}</span>}
                  {mostrarAnalista && <span className="text-xs text-tinta-tenue">· {nombreUsuario(c.analistaId)}</span>}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 pl-7 text-xs text-tinta-suave">
                  <span className="text-tinta-tenue">{cs.map((x) => prgActual(x)).join(' · ')}</span>
                  <span>{ETAPA_CORTA[a.etapa]} · <b className="font-medium text-tinta">{a.nombre}</b></span>
                  <EtiquetaResponsable r={a.responsable} />
                </div>
                <div className="mt-1.5 pl-7 text-sm"><span className="text-tinta-tenue">Qué hacer: </span>{primeraFrase(dg.queHacer)}</div>
                {llamar && k && <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 pl-7"><span className="text-xs font-medium text-tinta">{k.nombre}</span><DatoContacto tipo="tel" valor={c.solicitudPortal?.telefono || k.telefono} /><DatoContacto tipo="correo" valor={k.correo} /></div>}
                {extra.length > 0 && (
                  <ul className="mt-1 space-y-0.5 pl-7">
                    {extra.slice(0, 2).map((s) => <li key={s.id} className={cx('text-xs', s.gravedad === 'critica' ? 'text-rojo' : s.gravedad === 'alta' ? 'text-amber-700' : 'text-tinta-suave')}>• {s.texto}</li>)}
                  </ul>
                )}
              </div>
              <div className="flex flex-col items-end gap-1 pl-7 md:pl-0">
                <Link href={`/inmuebles/caso?id=${c.codigo}&cola=1`}><Boton v={i === 0 ? 'primario' : 'secundario'} icono="right" className="h-8 px-3 text-xs">Gestionar</Boton></Link>
                {cs.length > 1 && !supervision && <Link href={`/inmuebles/masiva?codigos=${cs.map((x) => x.codigo).join(',')}`} className="text-[11px] font-medium text-primario hover:underline">Gestionar los {cs.length} PRG juntos</Link>}
              </div>
            </li>
          );
        })}
      </ol>
      {grupos.length > max && <button onClick={() => setTodos(!todos)} className="w-full border-t border-borde-suave py-2.5 text-sm font-medium text-primario hover:bg-fondo">{todos ? 'Ver menos' : `Ver los ${grupos.length} contratos (${lista.length} PRG)`}</button>}
    </div>
  );
}

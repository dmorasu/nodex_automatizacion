'use client';
import React, { useEffect, useRef, useState } from 'react';
import type { AlertaActualizacion, Estado, Responsable } from '@/lib/inmuebles/dominio/tipos';
import Link from 'next/link';
import { toast } from 'react-toastify';

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');

/* ------------------------------ Íconos (trazo 1.75, 20px) ------------------------------ */
const P: Record<string, string> = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4.35-4.35',
  plus: 'M12 5v14M5 12h14',
  filter: 'M4 5h16l-6 7v6l-4 2v-8z',
  download: 'M12 4v11m0 0-4-4m4 4 4-4M5 19h14',
  upload: 'M12 16V5m0 0-4 4m4-4 4 4M5 19h14',
  check: 'm5 12 4.5 4.5L19 7',
  x: 'M6 6l12 12M18 6 6 18',
  star: 'm12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  alert: 'M12 9v4m0 3.5v.5M10.3 4.3 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z',
  clock: 'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 9a7 7 0 0 1 14 0',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-6 10a6 6 0 0 1 12 0m2-10a3 3 0 1 0 0-6m4 16a6 6 0 0 0-4-5.6',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zm0 0v5h5M9 13h6M9 17h6',
  chart: 'M4 20V10m6 10V4m6 16v-7m4 7H3',
  home: 'm3 11 9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7.5 7.5 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.5 7.5 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7.5 7.5 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z',
  layers: 'm12 3 9 5-9 5-9-5zm-9 9 9 5 9-5m-18 4 9 5 9-5',
  right: 'm9 6 6 6-6 6', left: 'm15 6-6 6 6 6', down: 'm6 9 6 6 6-6', up: 'm6 15 6-6 6 6',
  arrow: 'M5 12h14m-5-5 5 5-5 5',
  bell: 'M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8m4.3 12a2 2 0 0 0 3.4 0',
  mail: 'M4 6h16v12H4zm0 0 8 7 8-7',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  calendar: 'M4 6h16v14H4zm0 4h16M8 3v4m8-4v4',
  map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zm0 0v14m6-12v14',
  logout: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l4-4-4-4m4 4H4',
  refresh: 'M20 11a8 8 0 0 0-14.9-3M4 4v4h4m-4 5a8 8 0 0 0 14.9 3M20 20v-4h-4',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  edit: 'm4 20 4-1 11-11-3-3L5 16zm10-13 3 3',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  shield: 'M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z',
  lock: 'M6 11h12v9H6zm2 0V8a4 4 0 0 1 8 0v3',
  inbox: 'M3 13h5l1 3h6l1-3h5M5 5h14l2 8v6H3v-6z',
  bolt: 'M13 3 4 14h7l-1 7 9-11h-7z',
  flag: 'M5 21V4m0 0h11l-2 4 2 4H5',
  help: 'M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4.5m.1 3.5v.5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  building: 'M4 21V5l8-2v18m0-12h8v12M8 8v.01M8 12v.01M8 16v.01M16 13v.01M16 17v.01M2 21h20',
  sparkle: 'M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6',
  send: 'M4 12 20 4l-6 16-3-7z',
};
export const Icon = ({ n, className = 'h-4 w-4', title }: { n: keyof typeof P | string; className?: string; title?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden={!title} role={title ? 'img' : undefined}>
    {title && <title>{title}</title>}
    <path d={P[n] ?? ''} />
  </svg>
);

/** Mini-botón que copia un dato (teléfono, correo, radicado…) al portapapeles. */
export const Copiar = ({ valor, className }: { valor?: string | null; className?: string }) => {
  const [ok, setOk] = useState(false);
  if (!valor) return null;
  return (
    <button
      type="button"
      title={ok ? 'Copiado' : `Copiar ${valor}`}
      aria-label={`Copiar ${valor}`}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); navigator.clipboard?.writeText(valor).then(() => { setOk(true); setTimeout(() => setOk(false), 1200); }).catch(() => {}); }}
      className={cx('inline-grid h-5 w-5 shrink-0 place-items-center rounded text-tinta-tenue hover:bg-primario-suave hover:text-primario', ok && 'text-verde', className)}
    >
      <Icon n={ok ? 'check' : 'copy'} className="h-3.5 w-3.5" />
    </button>
  );
};

/** Teléfono o correo con su botón de copiar (el correo abre el cliente de correo). */
export const DatoContacto = ({ tipo, valor }: { tipo: 'tel' | 'correo'; valor?: string | null }) => !valor ? null : (
  <span className="inline-flex min-w-0 items-center gap-1 text-xs text-tinta-suave">
    <Icon n={tipo === 'tel' ? 'phone' : 'mail'} className="h-3 w-3 shrink-0 text-tinta-tenue" />
    <a href={tipo === 'tel' ? `tel:${valor.replace(/\s/g, '')}` : `mailto:${valor}`} className="truncate hover:text-primario hover:underline">{valor}</a>
    <Copiar valor={valor} />
  </span>
);

/* ------------------------------ Botones y campos ------------------------------ */
type BtnVar = 'primario' | 'secundario' | 'fantasma' | 'peligro' | 'dorado';
// Medidas de los botones de Nodex (components/ui/estilos.ts): 40 px de alto, 12 px semibold. Si quien lo usa
// trae su propio alto, relleno o tamaño de letra (botones pequeños de tablas), se respeta el suyo.
const propio = (c: string | undefined, re: RegExp, clase: string) => (re.test(c ?? '') ? '' : clase);
export const Boton = ({ v = 'primario', className, icono, children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { v?: BtnVar; icono?: string }) => (
  <button
    {...p}
    className={cx(
      'inline-flex items-center justify-center gap-2 rounded-md font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primario',
      propio(className, /(^|\s)h-/, 'h-10'), propio(className, /(^|\s)px-/, 'px-4'), propio(className, /(^|\s)text-(xs|sm|base|\[)/, 'text-xs'),
      v === 'primario' && 'bg-primario text-white hover:bg-primario-oscuro shadow-sm',
      v === 'secundario' && 'border border-borde bg-white text-slate-600 hover:bg-fondo',
      v === 'fantasma' && 'text-primario hover:bg-primario-suave',
      v === 'peligro' && 'bg-rojo text-white hover:opacity-90',
      v === 'dorado' && 'bg-dorado text-white hover:bg-dorado-oscuro shadow-sm',
      className,
    )}
  >
    {icono && <Icon n={icono} />}
    {children}
  </button>
);

// `ayuda` se recibe pero no se muestra: en Nodex no van textos de ayuda en las pantallas (decisión del usuario)
export const Campo = ({ etiqueta, error, children, className, req }: { etiqueta: string; error?: string; ayuda?: string; children: React.ReactNode; className?: string; req?: boolean }) => (
  <label className={cx('block', className)}>
    <span className="mb-1.5 block text-xs font-medium text-slate-600">{etiqueta}{req && <span className="text-rojo"> *</span>}</span>
    {children}
    {error && <span className="mt-1 block text-xs text-rojo">{error}</span>}
  </label>
);

/** Si el llamador fija un ancho (w-…), no se impone w-full. */
const conAncho = (c?: string) => (/(^|\s)(w-|min-w-|flex-1)/.test(c ?? '') ? base.replace('w-full ', '') : base);
// Como claseInput de Nodex: 40 px de alto y texto de 12 px
const base = 'w-full rounded-md border border-borde bg-white px-3 py-2 text-xs text-slate-700 placeholder:text-slate-300 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-100 disabled:bg-fondo disabled:text-tinta-suave';
export const Entrada = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => <input ref={ref} {...p} className={cx(conAncho(className), propio(className, /(^|\s)h-/, 'h-10'), className)} />);
Entrada.displayName = 'Entrada';
export const Area = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => <textarea ref={ref} {...p} className={cx(base, 'min-h-[84px]', className)} />);
Area.displayName = 'Area';
export const Selector = ({ className, children, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) => (
  <select {...p} className={cx(conAncho(className), propio(className, /(^|\s)h-/, 'h-10'), 'appearance-none bg-[length:16px] bg-[right_10px_center] bg-no-repeat pr-8', className)} style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }}>
    {children}
  </select>
);

/** Selector con búsqueda (para municipios, notarías, etc.). */
export function Buscable({ opciones, valor, onCambio, placeholder, max = 60, deshabilitado }: { opciones: { v: string; t: string; d?: string }[]; valor: string; onCambio: (v: string) => void; placeholder?: string; max?: number; deshabilitado?: boolean }) {
  const [q, setQ] = useState('');
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const f = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAbierto(false); }; document.addEventListener('mousedown', f); return () => document.removeEventListener('mousedown', f); }, []);
  const sel = opciones.find((o) => o.v === valor);
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const lista = (q ? opciones.filter((o) => norm(o.t + ' ' + (o.d ?? '')).includes(norm(q))) : opciones).slice(0, max);
  return (
    <div ref={ref} className="relative">
      <input
        className={base}
        disabled={deshabilitado}
        value={abierto ? q : sel?.t ?? ''}
        placeholder={placeholder ?? 'Buscar…'}
        onFocus={() => { setAbierto(true); setQ(''); }}
        onChange={(e) => { setQ(e.target.value); setAbierto(true); }}
      />
      {abierto && (
        <div className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-borde bg-white py-1 shadow-lg">
          {lista.length === 0 && <div className="px-3 py-2 text-xs text-tinta-tenue">Sin resultados</div>}
          {lista.map((o) => (
            <button type="button" key={o.v} className={cx('block w-full px-3 py-1.5 text-left text-xs hover:bg-primario-suave', o.v === valor && 'bg-primario-suave font-medium')} onMouseDown={(e) => { e.preventDefault(); onCambio(o.v); setAbierto(false); }}>
              {o.t}{o.d && <span className="ml-2 text-xs text-tinta-tenue">{o.d}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ Contenedores ------------------------------ */
export const Tarjeta = ({ titulo, sub, acciones, children, className, cuerpo = 'p-5' }: { titulo?: React.ReactNode; sub?: React.ReactNode; acciones?: React.ReactNode; children?: React.ReactNode; className?: string; cuerpo?: string }) => (
  <section className={cx('rounded-xl border border-borde bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]', className)}>
    {(titulo || acciones) && (
      <header className="flex items-start justify-between gap-3 border-b border-borde-suave px-5 py-3.5">
        <div>
          {titulo && <h3 className="text-sm font-semibold text-slate-700">{titulo}</h3>}
          {sub && <p className="mt-0.5 text-xs text-tinta-tenue">{sub}</p>}
        </div>
        {acciones && <div className="flex shrink-0 items-center gap-2">{acciones}</div>}
      </header>
    )}
    <div className={cuerpo}>{children}</div>
  </section>
);

export const Kpi = ({ etiqueta, valor, sub, tono = 'neutro', icono, onClick, activo }: { etiqueta: string; valor: React.ReactNode; sub?: React.ReactNode; tono?: 'neutro' | 'rojo' | 'ambar' | 'verde' | 'azul'; icono?: string; onClick?: () => void; activo?: boolean }) => {
  const T = { neutro: 'text-tinta', rojo: 'text-rojo', ambar: 'text-ambar', verde: 'text-verde', azul: 'text-primario' }[tono];
  const El = onClick ? 'button' : 'div';
  return (
    <El onClick={onClick} className={cx('rounded-xl border bg-white px-4 py-3 text-left shadow-[0_1px_2px_rgba(16,24,40,0.04)]', activo ? 'border-primario ring-2 ring-primario/20' : 'border-borde', onClick && 'transition hover:border-primario/60')}>
      <div className="flex items-center gap-1.5 text-xs font-medium text-tinta-suave">{icono && <Icon n={icono} className="h-3.5 w-3.5" />}{etiqueta}</div>
      <div className={cx('mt-1 text-2xl font-semibold tabular-nums tracking-tight', T)}>{valor}</div>
      {sub && <div className="mt-0.5 text-xs text-tinta-tenue">{sub}</div>}
    </El>
  );
};

export function Pestanas<T extends string>({ items, activa, onCambio, className }: { items: { id: T; t: string; n?: number; icono?: string }[]; activa: T; onCambio: (t: T) => void; className?: string }) {
  return (
    <div className={cx('flex gap-1 overflow-x-auto border-b border-borde', className)} role="tablist">
      {items.map((i) => (
        <button key={i.id} role="tab" aria-selected={activa === i.id} onClick={() => onCambio(i.id)}
          className={cx('-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-3 text-xs font-semibold transition', activa === i.id ? 'border-cyan-600 bg-cyan-50/60 text-cyan-700' : 'border-transparent text-slate-500 hover:bg-slate-50 hover:text-slate-700')}>
          {i.icono && <Icon n={i.icono} />}{i.t}
          {i.n !== undefined && <span className={cx('rounded-full px-1.5 text-[11px] tabular-nums', activa === i.id ? 'bg-primario-suave' : 'bg-fondo')}>{i.n}</span>}
        </button>
      ))}
    </div>
  );
}

export function Modal({ abierto, onCerrar, titulo, children, ancho = 'max-w-lg', pie }: { abierto: boolean; onCerrar: () => void; titulo: string; children: React.ReactNode; ancho?: string; pie?: React.ReactNode }) {
  useEffect(() => { if (!abierto) return; const f = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar(); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, [abierto, onCerrar]);
  if (!abierto) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-tinta/40 p-4 pt-[8vh]" onMouseDown={onCerrar}>
      <div className={cx('w-full rounded-xl bg-white shadow-2xl', ancho)} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label={titulo}>
        <header className="flex items-center justify-between border-b border-borde-suave px-5 py-3.5">
          <h3 className="text-sm font-semibold text-slate-700">{titulo}</h3>
          <button onClick={onCerrar} className="rounded p-1 text-tinta-suave hover:bg-fondo" aria-label="Cerrar"><Icon n="x" /></button>
        </header>
        <div className="p-5">{children}</div>
        {pie && <footer className="flex justify-end gap-2 border-t border-borde-suave px-5 py-3">{pie}</footer>}
      </div>
    </div>
  );
}

/**
 * Panel lateral (decisión del usuario, 2026-11-17): para trabajar sin perder de vista la pantalla de atrás
 * (registrar una gestión, notificaciones). Se cierra con Esc, con la X o tocando fuera; en el celular ocupa
 * toda la pantalla. El modal centrado queda para lo corto (confirmar, reasignar, agendar).
 */
export function PanelLateral({ abierto, onCerrar, titulo, sub, children, pie, ancho = 'sm:max-w-[460px]' }: { abierto: boolean; onCerrar: () => void; titulo: React.ReactNode; sub?: React.ReactNode; children: React.ReactNode; pie?: React.ReactNode; ancho?: string }) {
  useEffect(() => {
    if (!abierto) return;
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', f);
    // La página de atrás no se desplaza mientras el panel está abierto
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', f); document.body.style.overflow = antes; };
  }, [abierto, onCerrar]);
  return (
    <div className={cx('fixed inset-0 z-50', !abierto && 'pointer-events-none')} aria-hidden={!abierto}>
      <div className={cx('absolute inset-0 bg-slate-900/30 transition-opacity duration-200 motion-reduce:transition-none', abierto ? 'opacity-100' : 'opacity-0')} onMouseDown={onCerrar} />
      <aside role="dialog" aria-modal="true" className={cx('absolute inset-y-0 right-0 flex w-full flex-col bg-white shadow-2xl transition-transform duration-200 ease-out motion-reduce:transition-none', ancho, abierto ? 'translate-x-0' : 'translate-x-full')}>
        <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-700">{titulo}</h3>
            {sub && <div className="mt-0.5 truncate text-xs text-slate-400">{sub}</div>}
          </div>
          <button type="button" onClick={onCerrar} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Cerrar"><Icon n="x" /></button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{abierto && children}</div>
        {pie && <footer className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">{pie}</footer>}
      </aside>
    </div>
  );
}

/**
 * Modal de trabajo (decisión del usuario, 2026-11-23): registrar una gestión y crear trámites, gastos o
 * anticipos se hace en un modal centrado, no en el panel lateral, porque le resulta más claro y fácil.
 * Mismas propiedades que PanelLateral. El cuerpo se desplaza por dentro para que el pie con los botones
 * quede siempre a la vista; en el celular ocupa toda la pantalla.
 */
export function ModalTrabajo({ abierto, onCerrar, titulo, sub, children, pie, ancho = 'sm:max-w-[560px]' }: { abierto: boolean; onCerrar: () => void; titulo: React.ReactNode; sub?: React.ReactNode; children: React.ReactNode; pie?: React.ReactNode; ancho?: string }) {
  useEffect(() => {
    if (!abierto) return;
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', f);
    // La página de atrás no se desplaza mientras el modal está abierto
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', f); document.body.style.overflow = antes; };
  }, [abierto, onCerrar]);
  if (!abierto) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 sm:p-6" onMouseDown={onCerrar}>
      <div role="dialog" aria-modal="true" onMouseDown={(e) => e.stopPropagation()}
        className={cx('flex h-full w-full flex-col bg-white shadow-2xl sm:h-auto sm:max-h-[90vh] sm:rounded-xl', ancho)}>
        <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-700">{titulo}</h3>
            {sub && <div className="mt-0.5 truncate text-xs text-slate-400">{sub}</div>}
          </div>
          <button type="button" onClick={onCerrar} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Cerrar"><Icon n="x" /></button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {pie && <footer className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">{pie}</footer>}
      </div>
    </div>
  );
}

/* ------------------------------ Etiquetas de estado ------------------------------ */
export const COLOR_RESP: Record<Responsable, { fondo: string; texto: string; punto: string; hex: string }> = {
  GPA: { fondo: 'bg-blue-50', texto: 'text-blue-800', punto: 'bg-blue-600', hex: '#2a78d6' },
  LOCATARIO: { fondo: 'bg-orange-50', texto: 'text-orange-800', punto: 'bg-orange-500', hex: '#eb6834' },
  BANCO: { fondo: 'bg-teal-50', texto: 'text-teal-800', punto: 'bg-teal-600', hex: '#1baf7a' },
  NOTARIA: { fondo: 'bg-amber-50', texto: 'text-amber-900', punto: 'bg-amber-500', hex: '#eda100' },
  REGISTRO: { fondo: 'bg-pink-50', texto: 'text-pink-800', punto: 'bg-pink-500', hex: '#e87ba4' },
  CATASTRO: { fondo: 'bg-green-50', texto: 'text-green-800', punto: 'bg-green-600', hex: '#008300' },
};
const NOMBRE_RESP: Record<Responsable, string> = { GPA: 'GPA', LOCATARIO: 'Locatario', BANCO: 'Banco', NOTARIA: 'Notaría', REGISTRO: 'Registro', CATASTRO: 'Catastro' };

/** «Quitar filtros»: siempre visible en toda barra de filtros; desactivado si no hay ninguno aplicado. */
export const QuitarFiltros = ({ activo, onClick, n }: { activo: boolean; onClick: () => void; n?: number }) => (
  <button type="button" onClick={onClick} disabled={!activo} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-primario hover:bg-primario-suave disabled:cursor-default disabled:text-tinta-tenue disabled:hover:bg-transparent"><Icon n="x" className="h-3.5 w-3.5" />Quitar filtros{n ? ` (${n})` : ''}</button>
);

export const Pildora = ({ children, className, titulo }: { children: React.ReactNode; className?: string; titulo?: string }) => (
  <span title={titulo} className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium', className)}>{children}</span>
);

export const EtiquetaResponsable = ({ r }: { r: Responsable }) => (
  <Pildora className={cx(COLOR_RESP[r].fondo, COLOR_RESP[r].texto)}><span className={cx('h-1.5 w-1.5 rounded-full', COLOR_RESP[r].punto)} />{NOMBRE_RESP[r]}</Pildora>
);

export const EtiquetaEstado = ({ e }: { e: Estado }) => {
  const c = { 'EN TRÁMITE': 'bg-blue-50 text-blue-800', SUSPENDIDO: 'bg-amber-50 text-amber-800', FINALIZADO: 'bg-green-50 text-green-800', DESISTIDO: 'bg-slate-100 text-slate-600' }[e];
  return <Pildora className={c}>{e.charAt(0) + e.slice(1).toLowerCase()}</Pildora>;
};

export const ALERTA_ESTILO: Record<AlertaActualizacion, { c: string; t: string; orden: number }> = {
  'Seguimiento Vencido': { c: 'bg-red-50 text-red-700 ring-1 ring-red-200', t: 'Vencido', orden: 0 },
  'Seguimiento Vence Hoy': { c: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200', t: 'Vence hoy', orden: 1 },
  'Seguimiento Próximo a vencer': { c: 'bg-yellow-50 text-yellow-800', t: 'Próximo', orden: 2 },
  'Seguimiento al día': { c: 'bg-green-50 text-green-700', t: 'Al día', orden: 3 },
  Suspendido: { c: 'bg-slate-100 text-slate-600', t: 'Suspendido', orden: 4 },
  'Sin alerta': { c: 'bg-slate-50 text-slate-400', t: '—', orden: 5 },
};
export const EtiquetaAlerta = ({ a }: { a: AlertaActualizacion }) => <Pildora className={ALERTA_ESTILO[a].c} titulo={a}>{ALERTA_ESTILO[a].t}</Pildora>;

export const Vacio = ({ titulo, texto, icono = 'inbox' }: { titulo: string; texto?: string; icono?: string }) => (
  <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
    <div className="mb-3 rounded-full bg-fondo p-3 text-tinta-tenue"><Icon n={icono} className="h-6 w-6" /></div>
    <p className="text-xs font-medium text-tinta">{titulo}</p>
    {texto && <p className="mt-1 max-w-sm text-xs text-tinta-tenue">{texto}</p>}
  </div>
);

/* ------------------------------ Avisos (toast) ------------------------------ */
// Los mismos avisos de Trámites y Gastos (components/ui/Notificaciones.tsx, montado en el layout de la app).
// Se conserva avisar(texto, tono) del prototipo para no tocar las pantallas que ya lo usan. Con `accion`, el
// aviso trae un enlace (por ejemplo «Ir al siguiente»).
type TonoAviso = 'ok' | 'error' | 'aviso' | 'info';
const TIPO_TOAST = { ok: 'success', error: 'error', aviso: 'warning', info: 'info' } as const;
export const avisar = (texto: string, tono: TonoAviso = 'ok', accion?: { t: string; href: string }) => {
  const contenido = accion
    ? <span className="flex flex-wrap items-center gap-x-3 gap-y-1">{texto}<Link href={accion.href} className="font-bold text-cyan-700 hover:underline">{accion.t} →</Link></span>
    : texto;
  toast(contenido, { type: TIPO_TOAST[tono], autoClose: tono === 'error' ? 5000 : accion ? 6000 : 2500 });
};
/** Ya no pinta nada: los avisos salen en el contenedor de Nodex. Se deja para no tocar el shell. */
export function Avisos() { return null; }

// Formato colombiano sin toLocale* (en Nodex no se usa en componentes de cliente: errores de hidratación)
export const miles = (n: number, d = 0) => {
  const [entero, decimales] = Math.abs(n).toFixed(d).split('.');
  return `${n < 0 && Number(Math.abs(n).toFixed(d)) !== 0 ? '-' : ''}${entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}${decimales ? `,${decimales}` : ''}`;
};
export const pesos = (n?: number | null) => (n == null ? '—' : '$ ' + miles(Math.round(n)));
export const num = (n?: number | null, d = 0) => (n == null || isNaN(n) ? '—' : miles(n, d));
export const pct = (n?: number | null, d = 0) => (n == null || isNaN(n) ? '—' : `${miles(n * 100, d)} %`);

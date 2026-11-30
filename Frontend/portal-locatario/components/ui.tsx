'use client'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import Image from 'next/image'

// Piezas comunes del portal: íconos (los del prototipo), la marca y los formatos de fecha.
// Sin toLocale* (errores de hidratación): los formatos son propios

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

const P: Record<string, string> = {
  search: 'M21 21l-4.3-4.3M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14z',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5zM14 3v5h5',
  user: 'M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z',
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z',
  mail: 'M4 4h16v16H4zM4 6l8 7 8-7',
  calendar: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  check: 'M20 6 9 17l-5-5',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  send: 'M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  right: 'm9 18 6-6-6-6',
  help: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01',
  star: 'm12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z',
  x: 'M18 6 6 18M6 6l12 12',
  chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01',
  building: 'M3 21h18M5 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16M16 9h3a2 2 0 0 1 2 2v10M9 7h3M9 11h3M9 15h3'
}

export const Icon = ({ n, className = 'h-4 w-4' }: { n: string, className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d={P[n] ?? ''} />
  </svg>
)

// Logo de la firma (logo-gpa_horizontal.svg de gomezpineda.com, versión para fondo claro) y la alianza
export const Marca = () => (
  <div className="flex items-center gap-3 sm:gap-4">
    <Image src="/logo-gpa.svg" alt="Gómez Pineda Abogados" width={225} height={95} priority className="h-11 w-auto sm:h-12" />
    <div className="h-9 w-px bg-borde" />
    <div className="leading-tight">
      <div className="text-[9px] font-semibold uppercase tracking-wide text-tinta-tenue">Aliado estratégico de</div>
      <div className="text-[15px] font-bold tracking-tight text-tinta sm:text-[17px]">Bancolombia</div>
    </div>
  </div>
)

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const partes = (iso: string) => iso.slice(0, 10).split('-').map(Number)

// «2026-11-22» → «22 de noviembre de 2026»
export const fechaLarga = (iso: string) => { const [a, m, d] = partes(iso); return `${d} de ${MESES[m - 1]} de ${a}` }
// «2026-11-22» → «22-11-2026»
export const fechaCorta = (iso: string) => iso.slice(0, 10).split('-').reverse().join('-')
// «2026-11-24» → «lun 24 nov»
export const diaCorto = (iso: string) => { const [a, m, d] = partes(iso); return `${DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]} ${d} ${MESES[m - 1].slice(0, 3)}` }
export const esSabado = (iso: string) => { const [a, m, d] = partes(iso); return new Date(Date.UTC(a, m - 1, d)).getUTCDay() === 6 }

export const Boton = ({ v = 'primario', className, children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { v?: 'primario' | 'borde' | 'texto' }) => (
  <button {...p} className={cx(
    'inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50',
    v === 'primario' && 'bg-primario px-4 py-2.5 text-white hover:bg-primario-oscuro',
    v === 'borde' && 'border border-primario px-4 py-2.5 text-primario hover:bg-primario-suave',
    v === 'texto' && 'px-3 py-2 text-tinta-suave hover:text-tinta',
    className
  )}>{children}</button>
)

export const campo = 'w-full rounded-lg border border-borde bg-white px-3 py-2.5 text-sm text-tinta placeholder:text-slate-300 focus:border-primario focus:outline-none focus:ring-2 focus:ring-primario/20'

// ── Modal, panel lateral y sección plegable (rediseño del 2026-11-22: menos texto a la vista) ──


const useEscape = (abierto: boolean, cerrar: () => void) => useEffect(() => {
  if (!abierto) return
  const f = (e: KeyboardEvent) => e.key === 'Escape' && cerrar()
  window.addEventListener('keydown', f)
  const antes = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  return () => { window.removeEventListener('keydown', f); document.body.style.overflow = antes }
}, [abierto, cerrar])

export function Modal({ abierto, onCerrar, titulo, children }: { abierto: boolean, onCerrar: () => void, titulo: string, children: React.ReactNode }) {
  useEscape(abierto, onCerrar)
  if (!abierto) return null
  // En el body: la animación de entrada de las tarjetas (transform) recortaría un fixed que esté adentro
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4" onMouseDown={onCerrar}>
      <div role="dialog" aria-modal="true" aria-label={titulo} onMouseDown={(e) => e.stopPropagation()} className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl sm:max-w-md sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">{titulo}</h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="rounded-md p-1.5 text-tinta-tenue hover:bg-fondo hover:text-tinta"><Icon n="x" /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  )
}

export function Panel({ abierto, onCerrar, titulo, children }: { abierto: boolean, onCerrar: () => void, titulo: React.ReactNode, children: React.ReactNode }) {
  useEscape(abierto, onCerrar)
  const [montado, setMontado] = useState(false)
  useEffect(() => setMontado(true), [])
  if (!montado) return null
  return createPortal(
    <div className={cx('fixed inset-0 z-50', !abierto && 'pointer-events-none')} aria-hidden={!abierto}>
      <div className={cx('absolute inset-0 bg-slate-900/30 transition-opacity', abierto ? 'opacity-100' : 'opacity-0')} onMouseDown={onCerrar} />
      <aside role="dialog" aria-modal="true" className={cx('absolute inset-y-0 right-0 flex w-full flex-col bg-white shadow-2xl transition-transform sm:max-w-md', abierto ? 'translate-x-0' : 'translate-x-full')}>
        <header className="flex items-center justify-between gap-3 border-b border-borde px-5 py-4">
          <div className="min-w-0">{titulo}</div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="rounded-md p-1.5 text-tinta-tenue hover:bg-fondo hover:text-tinta"><Icon n="x" /></button>
        </header>
        <div className="flex min-h-0 flex-1 flex-col p-5">{abierto && children}</div>
      </aside>
    </div>,
    document.body
  )
}

export function Plegable({ titulo, icono, resumen, children, abierto: inicial = false }: { titulo: string, icono: string, resumen?: React.ReactNode, children: React.ReactNode, abierto?: boolean }) {
  const [abierto, setAbierto] = useState(inicial)
  return (
    // Como las filas que se abren en Nodex Gastos y en la tabla de casos de Gestión de Activos: flecha que
    // gira, encabezado resaltado y el contenido en una tarjeta interna
    <section className={cx('overflow-hidden rounded-2xl border bg-white transition-colors', abierto ? 'border-primario-borde shadow-sm' : 'border-borde')}>
      <button type="button" onClick={() => setAbierto((x) => !x)} aria-expanded={abierto} className={cx('flex w-full items-center gap-3 px-5 py-4 text-left transition-colors', abierto ? 'bg-primario-suave/60' : 'hover:bg-slate-50')}>
        <span className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors', abierto ? 'bg-primario text-white' : 'bg-primario-suave text-primario')}><Icon n={icono} /></span>
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{titulo}</span>{resumen && <span className="block truncate text-xs text-tinta-suave">{resumen}</span>}</span>
        <Icon n="right" className={cx('h-4 w-4 shrink-0 transition-transform duration-200', abierto ? 'rotate-90 text-primario' : 'text-tinta-tenue')} />
      </button>
      {abierto && (
        <div className="border-t border-primario-borde/60 bg-primario-suave/30 p-3 sm:p-4">
          <div className="aparecer rounded-xl border border-borde bg-white p-4">{children}</div>
        </div>
      )}
    </section>
  )
}

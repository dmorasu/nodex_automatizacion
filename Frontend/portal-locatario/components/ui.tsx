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
  x: 'M18 6 6 18M6 6l12 12'
}

export const Icon = ({ n, className = 'h-4 w-4' }: { n: string, className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d={P[n] ?? ''} />
  </svg>
)

export const Marca = () => (
  <div className="flex items-center gap-4">
    <div className="leading-none">
      <div className="text-[19px] font-extrabold tracking-tight text-tinta">GÓMEZ PINEDA</div>
      <div className="mt-1 text-[9px] font-semibold tracking-[0.42em] text-primario">ABOGADOS</div>
    </div>
    <div className="h-9 w-px bg-borde" />
    <div className="leading-tight">
      <div className="text-[9px] font-semibold uppercase tracking-wide text-primario">Aliado estratégico de</div>
      <div className="text-[17px] font-bold tracking-tight text-tinta">Bancolombia</div>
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

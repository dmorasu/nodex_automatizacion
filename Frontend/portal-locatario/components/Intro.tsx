'use client'
import { useEffect, useState } from 'react'

// Animación de entrada del portal (pedido del usuario, 2026-11-30): el edificio se dibuja, se encienden
// las ventanas, aparece «Portal Inmuebles» y un círculo se cierra para descubrir el ingreso.
// Una vez por sesión del navegador; un clic o una tecla la saltan; con «reducir movimiento» no sale.
// Para que no parpadee, el script de app/layout.tsx marca <html> antes de pintar (data-intro-vista o
// data-intro) y el CSS decide si se muestra y si el formulario espera a que termine.

import { CLAVE_INTRO } from '@/src/lib/intro'
const DURACION = 3300
const SALIDA = 800

// Ventanas del edificio: [x, y, retraso en ms]
const VENTANAS: [number, number, number][] = [
  [38, 34, 1150], [52, 34, 1220], [38, 48, 1290], [52, 48, 1360], [38, 62, 1430],
  [52, 62, 1500], [38, 76, 1570], [52, 76, 1640], [80, 64, 1450], [80, 78, 1540], [80, 92, 1630]
]

const Letras = ({ texto, desde }: { texto: string, desde: number }) => (
  <>{[...texto].map((l, i) => (
    <span key={i} className="intro-letra" style={{ animationDelay: `${desde + i * 45}ms` }}>{l === ' ' ? ' ' : l}</span>
  ))}</>
)

export function Intro() {
  const [visible, setVisible] = useState(true)
  const [saliendo, setSaliendo] = useState(false)

  useEffect(() => {
    const html = document.documentElement
    // Ya vista en esta sesión o con «reducir movimiento»: el CSS la oculta; se retira del todo
    if (html.dataset.introVista) { setVisible(false); return }
    try { sessionStorage.setItem(CLAVE_INTRO, '1') } catch { /* sin almacenamiento: se verá otra vez */ }
    const terminar = () => { setVisible(false); delete html.dataset.intro }
    const t = window.setTimeout(terminar, DURACION)
    let t2 = 0
    const saltar = () => {
      window.clearTimeout(t)
      setSaliendo(true)
      delete html.dataset.intro
      t2 = window.setTimeout(terminar, SALIDA)
    }
    window.addEventListener('keydown', saltar, { once: true })
    return () => { window.clearTimeout(t); window.clearTimeout(t2); window.removeEventListener('keydown', saltar) }
  }, [])

  if (!visible) return null
  return (
    <div
      className={`intro ${saliendo ? 'intro-saliendo' : ''}`}
      aria-hidden="true"
      onClick={() => window.dispatchEvent(new KeyboardEvent('keydown'))}
    >
      <span className="intro-orbe" style={{ top: '12%', left: '8%', width: 260, height: 260, animationDelay: '0s' }} />
      <span className="intro-orbe" style={{ bottom: '8%', right: '6%', width: 340, height: 340, animationDelay: '-2s' }} />
      <span className="intro-orbe" style={{ top: '55%', left: '62%', width: 180, height: 180, animationDelay: '-4s' }} />

      <div className="relative flex flex-col items-center">
        <div className="intro-edificio relative grid h-44 w-44 place-items-center sm:h-60 sm:w-60">
          <span className="intro-onda" />
          <span className="intro-onda" style={{ animationDelay: '0.6s' }} />
          <span className="intro-onda" style={{ animationDelay: '1.2s' }} />
          <svg viewBox="0 0 120 120" className="relative h-40 w-40 sm:h-52 sm:w-52 drop-shadow-[0_10px_25px_rgba(8,51,68,0.35)]" fill="none" stroke="white" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
            <path className="intro-trazo" d="M10 108H110" />
            <path className="intro-trazo" d="M30 108V30q0-6 6-6h30q6 0 6 6v78" style={{ animationDelay: '0.3s' }} />
            <path className="intro-trazo" d="M72 54h20q6 0 6 6v48" style={{ animationDelay: '0.55s' }} />
            <path className="intro-trazo" d="M46 108V95h10v13" style={{ animationDelay: '0.75s' }} />
            <path className="intro-trazo" d="M51 24V12h9l-3 3.5 3 3.5h-9" style={{ animationDelay: '0.9s' }} />
            {VENTANAS.map(([x, y, d]) => (
              <rect key={`${x}-${y}`} className="intro-ventana" x={x} y={y} width={8} height={8} rx={1.5} fill="white" stroke="none" style={{ animationDelay: `${d}ms` }} />
            ))}
          </svg>
        </div>
        <div className="mt-6 text-center text-white">
          <div className="text-xs font-semibold uppercase tracking-[0.35em] sm:text-sm text-cyan-50/90"><Letras texto="Portal" desde={1350} /></div>
          <div className="mt-1 text-5xl font-extrabold tracking-tight sm:text-7xl"><Letras texto="Inmuebles" desde={1550} /></div>
          <div className="intro-linea mx-auto mt-4 h-1 rounded-full bg-white/80" />
        </div>
      </div>
    </div>
  )
}

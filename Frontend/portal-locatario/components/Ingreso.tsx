'use client'
import { useState, useTransition } from 'react'
import { consultar } from '@/app/acciones'
import { campo, Icon, Marca } from './ui'

// Ingreso con el contrato principal y el documento (copia del prototipo). El límite de intentos y los
// mensajes los pone el servidor
export function Ingreso({ aviso }: { aviso?: string | null }) {
  const [contrato, setContrato] = useState('')
  const [documento, setDocumento] = useState('')
  const [error, setError] = useState(aviso ?? '')
  const [enviando, iniciar] = useTransition()

  const enviar = (e: React.FormEvent) => {
    e.preventDefault()
    if (!contrato || !documento) return setError('Ingresa el número de contrato y el número de documento.')
    iniciar(async () => {
      const r = await consultar(contrato, documento)
      if (!r.ok) setError(r.error)
    })
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <div className="flex justify-center"><Marca /></div>
      <div className="mt-10 text-center">
        <div className="text-sm font-semibold uppercase tracking-wide text-primario">Portal de seguimiento de trámites</div>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-tinta md:text-5xl">Consulta el estado de tu trámite</h1>
        <p className="mx-auto mt-3 max-w-xl text-tinta-suave">Consulta el avance de tu proceso de Finalización Leasing Inmuebles de forma rápida, segura y transparente.</p>
      </div>
      <form onSubmit={enviar} className="mx-auto mt-8 max-w-lg rounded-2xl border border-borde bg-white p-7 shadow-[0_8px_30px_rgba(16,24,40,0.06)]">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-primario-suave text-primario"><Icon n="search" className="h-7 w-7" /></div>
        <p className="mt-3 text-center text-sm font-semibold">Ingresa la información para consultar el avance de tu trámite.</p>
        <label className="mt-5 block text-sm font-semibold">Número de contrato
          <input value={contrato} onChange={(e) => setContrato(e.target.value.replace(/\D/g, '').slice(0, 20))} inputMode="numeric" autoComplete="off" placeholder="Ingresa el número de contrato" className={`${campo} mt-1.5 py-3`} />
        </label>
        <label className="mt-4 block text-sm font-semibold">Número de documento
          <input value={documento} onChange={(e) => setDocumento(e.target.value.replace(/\D/g, '').slice(0, 20))} inputMode="numeric" autoComplete="off" placeholder="Cédula o NIT, sin dígito de verificación" className={`${campo} mt-1.5 py-3`} />
        </label>
        {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button type="submit" disabled={enviando} className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-primario py-3 text-[15px] font-semibold text-white hover:bg-primario-oscuro disabled:opacity-50">
          <Icon n="lock" />{enviando ? 'Consultando…' : 'Consultar trámite'}
        </button>
        <ul className="mt-4 space-y-1.5 text-xs text-tinta-suave">
          <li className="flex gap-2"><Icon n="shield" className="h-4 w-4 shrink-0" />Información protegida bajo la Ley 1581 de 2012 de Protección de Datos Personales.</li>
          <li className="flex gap-2"><Icon n="user" className="h-4 w-4 shrink-0" />Consulta disponible únicamente para titulares del trámite.</li>
        </ul>
      </form>
      <div className="mt-10"><CanalesAtencion /></div>
    </div>
  )
}

export type Canales = { celular: string, celularTel: string, correo: string, horario: string[] }

// Canales de atención (los mismos del prototipo, lib/datos/catalogos.ts → CANALES)
export const CANALES_ATENCION: Canales = {
  celular: '300 913 6184 · opción 4',
  celularTel: '3009136184',
  correo: 'finalizacionesinmuebles@gomezpinedaabogados.com',
  horario: ['Lunes a jueves: 7:30 a. m. a 5:00 p. m.', 'Viernes: 7:30 a. m. a 4:00 p. m.']
}

export function CanalesAtencion({ c = CANALES_ATENCION, compacto }: { c?: Canales, compacto?: boolean }) {
  return (
    <section className={`rounded-2xl border border-primario-borde bg-white ${compacto ? 'p-5' : 'mx-auto max-w-3xl p-6'}`}>
      <div className="text-center">
        <div className="text-sm font-bold uppercase tracking-wide text-primario">¿Necesitas ayuda?</div>
        <p className="text-sm text-tinta-suave">Estamos para acompañarte en cada etapa de tu proceso.</p>
      </div>
      <div className="mt-4 grid gap-5 md:grid-cols-2">
        <div className="flex gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primario-suave text-primario"><Icon n="phone" className="h-5 w-5" /></span>
          <div><div className="text-xs text-tinta-suave">Celular</div><a href={`tel:${c.celularTel}`} className="text-lg font-semibold">{c.celular}</a><ul className="mt-1 text-xs text-tinta-suave">{c.horario.map((h) => <li key={h}>{h}</li>)}</ul></div>
        </div>
        <div className="flex gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primario-suave text-primario"><Icon n="mail" className="h-5 w-5" /></span>
          <div className="min-w-0"><div className="text-xs text-tinta-suave">Correo electrónico</div><a href={`mailto:${c.correo}`} className="break-all text-sm font-semibold">{c.correo}</a><p className="mt-1 text-xs text-tinta-suave">Atenderemos tu correo en el menor tiempo posible.</p></div>
        </div>
      </div>
    </section>
  )
}

export const PieLegal = () => (
  <footer className="mt-8 flex items-center justify-center gap-2 bg-white px-4 py-4 text-center text-xs text-tinta-suave">
    <Icon n="shield" className="h-4 w-4 text-primario" />Este portal utiliza conexión segura y cumple con la Ley 1581 de 2012 de Protección de Datos Personales.
  </footer>
)

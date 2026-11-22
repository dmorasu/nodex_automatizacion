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

  // Rediseño (2026-11-22): título y formulario; la ayuda en una línea al final
  return (
    <div className="cascada mx-auto max-w-md px-4 py-10">
      <div className="flex justify-center"><Marca /></div>
      <h1 className="mt-10 text-center text-3xl font-extrabold tracking-tight text-tinta">Consulta tu trámite</h1>
      <p className="mt-2 text-center text-sm text-tinta-suave">Finalización Leasing Inmuebles</p>
      <form onSubmit={enviar} className="mt-6 rounded-2xl border border-borde bg-white p-6 shadow-[0_8px_30px_rgba(16,24,40,0.06)]">
        <label className="block text-sm font-semibold">Número de contrato
          <input value={contrato} onChange={(e) => setContrato(e.target.value.replace(/\D/g, '').slice(0, 20))} inputMode="numeric" autoComplete="off" placeholder="El que aparece en nuestro correo" className={`${campo} mt-1.5 py-3`} />
        </label>
        <label className="mt-4 block text-sm font-semibold">Número de documento
          <input value={documento} onChange={(e) => setDocumento(e.target.value.replace(/\D/g, '').slice(0, 20))} inputMode="numeric" autoComplete="off" placeholder="Cédula o NIT, sin dígito de verificación" className={`${campo} mt-1.5 py-3`} />
        </label>
        {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button type="submit" disabled={enviando} className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-primario py-3 text-[15px] font-semibold text-white hover:bg-primario-oscuro disabled:opacity-50">
          <Icon n="lock" />{enviando ? 'Consultando…' : 'Consultar'}
        </button>
        <p className="mt-4 flex items-start gap-2 text-xs text-tinta-tenue"><Icon n="shield" className="h-4 w-4 shrink-0" />Solo para titulares del trámite. Datos protegidos (Ley 1581 de 2012).</p>
      </form>
      <p className="mt-6 text-center text-xs text-tinta-suave">
        ¿Necesitas ayuda? <a href={`tel:${CANALES_ATENCION.celularTel}`} className="font-semibold text-primario">{CANALES_ATENCION.celular}</a> · <a href={`mailto:${CANALES_ATENCION.correo}`} className="font-semibold text-primario">Escríbenos</a>
      </p>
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

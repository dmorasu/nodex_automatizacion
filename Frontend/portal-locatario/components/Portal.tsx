'use client'
import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { guardarAvisos, guardarCitaFirma, indicarTercero, pedirLlamada, preguntarNodi, salir } from '@/app/acciones'
import type { Resultado, Vista } from '@/src/lib/tipos'
import { CanalesAtencion, PieLegal } from './Ingreso'
import { Boton, campo, cx, diaCorto, esSabado, fechaCorta, fechaLarga, Icon, Marca } from './ui'

// =====================================
// PORTAL DEL LOCATARIO: copia de app/consulta/page.tsx del prototipo con el aspecto de Nodex.
// Todo lo que se muestra lo arma el servidor (vistaPortal); aquí solo se pinta y se envía lo que el
// locatario elige. Después de cada acción la página se vuelve a pintar con la vista nueva.
// =====================================

const Aviso = ({ r }: { r: { tono: 'ok' | 'error', t: string } | null }) => (r ? <p role="status" className={cx('mt-2 rounded-lg px-3 py-2 text-sm', r.tono === 'ok' ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700')}>{r.t}</p> : null)
type Mensaje = { tono: 'ok' | 'error', t: string } | null
const resultado = (r: Resultado, ok: string): Mensaje => (r.ok ? { tono: 'ok', t: ok } : { tono: 'error', t: r.error })

// La encuesta deja de mostrarse en este navegador cuando el locatario la abre (como el prototipo)
const claveEncuesta = (contrato: string) => `gpa-encuesta-${contrato}`

export function Portal({ vista }: { vista: Vista }) {
  const [vistaActual, setVistaActual] = useState<'tramite' | 'carga'>('tramite')
  const [encuestaVista, setEncuestaVista] = useState(true)
  useEffect(() => {
    try { setEncuestaVista(localStorage.getItem(claveEncuesta(vista.resumen.contratos)) === '1') } catch { setEncuestaVista(false) }
  }, [vista.resumen.contratos])
  const abrirEncuesta = () => { try { localStorage.setItem(claveEncuesta(vista.resumen.contratos), '1') } catch { /* sin almacenamiento: vuelve a aparecer */ } setEncuestaVista(true) }
  const s = vista.sincronizacion
  const r = vista.resumen

  return (
    <div className="min-h-screen">
      <header className="border-b border-borde bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-3">
          <Marca />
          <div className="ml-auto flex items-center gap-2 text-xs text-tinta-suave"><Icon n="calendar" className="h-4 w-4" />Información actualizada al {fechaLarga(s.fecha)} · {s.hora}{s.ayer && ' (día anterior)'}</div>
          <button onClick={() => salir()} className="flex items-center gap-1.5 text-sm font-medium text-tinta-suave hover:text-tinta"><Icon n="logout" />Salir</button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <div className="mb-5">
          <h1 className="text-2xl font-semibold">Hola, {vista.saludo}</h1>
          <p className="text-sm text-tinta-suave">Así va el estado de tu trámite.</p>
        </div>
        <section className="mb-5 grid grid-cols-2 gap-4 rounded-2xl border border-borde bg-white p-5 md:grid-cols-5">
          {([['Número de contrato', r.contratos], [r.tipoDocumento, r.documento], [r.varias ? 'Matrículas inmobiliarias' : 'Matrícula inmobiliaria', r.matriculas], ['Fecha de asignación', fechaLarga(r.fechaAsignacion)], ['Estado del trámite', r.estado]] as const).map(([t, v]) => (
            <div key={t} className="min-w-0"><div className="text-xs text-tinta-tenue">{t}</div><div className="mt-0.5 break-words font-semibold">{v}</div></div>
          ))}
        </section>
        {vista.encuesta && !encuestaVista && (
          <section className="mb-5 rounded-2xl border border-primario-borde bg-gradient-to-r from-primario-suave via-white to-primario-suave p-6 shadow-sm md:flex md:items-center md:justify-between md:gap-6">
            <div className="flex items-start gap-4">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white text-primario"><Icon n="star" className="h-6 w-6" /></span>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-primario-oscuro">Tu escritura ya quedó registrada</p>
                <h2 className="mt-1 text-lg font-bold">¿Nos ayudas a mejorar?</h2>
                <p className="mt-1 max-w-xl text-sm text-tinta-suave">Cuéntanos cómo fue tu experiencia. Tu opinión nos ayuda a mejorar la atención. Al abrir la encuesta, selecciona <b>Leasing Inmuebles</b>.</p>
              </div>
            </div>
            <a href={vista.encuesta} onClick={abrirEncuesta} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-primario px-5 py-3 text-sm font-bold text-white hover:bg-primario-oscuro md:mt-0 md:w-auto">Compartir mi experiencia <Icon n="right" /></a>
          </section>
        )}
        {vista.inmuebles.length > 1 && (
          <details className="mb-5 rounded-2xl border border-borde bg-white p-4 text-sm">
            <summary className="cursor-pointer font-semibold">Este contrato incluye {vista.inmuebles.length} inmuebles <span className="font-normal text-tinta-suave">· lo que hagas aquí aplica a todos</span></summary>
            <ul className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">{vista.inmuebles.map((x) => <li key={x.prg} className="flex justify-between gap-3 border-b border-borde-suave py-1"><span>{x.prg}</span><span className="text-tinta-suave">Matrícula {x.matricula}</span></li>)}</ul>
          </details>
        )}
        {vista.desistido ? (
          <section className="rounded-2xl border border-borde bg-white p-8 text-center">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-primario-suave text-primario"><Icon n="help" className="h-7 w-7" /></div>
            <h2 className="mt-3 text-lg font-semibold">Estado del trámite: Desistido</h2>
            <p className="mx-auto mt-2 max-w-xl text-sm text-tinta-suave">De acuerdo con la información registrada, este proceso fue clasificado como Desistido. Si deseas obtener mayor información, por favor comunícate con tu asesor comercial de Bancolombia.</p>
          </section>
        ) : vistaActual === 'carga'
          ? <Carga vista={vista} onVolver={() => setVistaActual('tramite')} />
          : <Tramite vista={vista} onCargar={() => setVistaActual('carga')} />}
        <div className="mt-5"><CanalesAtencion compacto /></div>
      </main>
      <PieLegal />
    </div>
  )
}

/* ------------------------------------ Trámite ------------------------------------ */

function Tramite({ vista, onCargar }: { vista: Vista, onCargar: () => void }) {
  const t = vista.tramite
  const [histCompleto, setHistCompleto] = useState(false)
  const hist = histCompleto ? t.historial : t.historial.slice(-8)
  const finalizado = t.estadoAvance === 'Finalizado'
  return (
    <div className="space-y-5">
      {t.sinRespuesta && (
        <div className="flex items-start gap-3 rounded-2xl border border-primario-borde bg-primario-suave p-4 text-sm">
          <Icon n="phone" className="mt-0.5 h-5 w-5 shrink-0 text-primario" />
          <div><b>Te hemos intentado contactar, pero no ha sido posible.</b> {t.enFirma ? 'Por favor llámanos para coordinar la firma de tu escritura.' : 'Por favor llámanos o carga tus documentos para seguir adelante.'}</div>
        </div>
      )}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className="rounded-2xl border border-borde bg-white p-6">
          <div className="grid gap-6 md:grid-cols-[150px_minmax(0,1fr)]">
            <div className="flex flex-col items-center justify-center">
              <svg viewBox="0 0 120 120" className="h-32 w-32" role="img" aria-label={`Avance ${t.avance} %`}>
                <circle cx="60" cy="60" r="50" fill="none" stroke="#e2e8f0" strokeWidth="10" />
                <circle cx="60" cy="60" r="50" fill="none" stroke="#0891b2" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(t.avance / 100) * 314} 314`} transform="rotate(-90 60 60)" />
                <text x="60" y="66" textAnchor="middle" fontSize="26" fontWeight="700" fill="#0891b2">{t.avance}%</text>
              </svg>
              <div className="mt-1 text-sm font-semibold text-primario">{t.estadoAvance}</div>
              <div className="text-xs text-tinta-tenue">Avance general</div>
            </div>
            <div className="min-w-0">
              <div className="grid gap-4 sm:grid-cols-3">
                <div><div className="text-xs text-tinta-tenue">Etapa actual</div><div className="mt-1 font-semibold">{t.etapa}</div></div>
                <div><div className="text-xs text-tinta-tenue">Actividad actual</div><div className="mt-1 font-semibold">{t.actividad}</div></div>
                <div><div className="text-xs text-tinta-tenue">Responsable de la actividad actual</div><div className="mt-1 font-semibold">{t.responsable}</div></div>
              </div>
              <div className="mt-5 grid gap-4 border-t border-borde-suave pt-4 sm:grid-cols-2">
                <div><div className="text-sm font-semibold">¿Qué significa esta gestión?</div><p className="mt-1 text-sm text-tinta-suave">{t.queSignifica}</p></div>
                <div><div className="text-sm font-semibold">¿Qué está ocurriendo?</div><p className="mt-1 text-sm text-tinta-suave">{t.queOcurre}</p></div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {t.proximaEtapa && <div className="flex items-center gap-2 rounded-lg bg-fondo px-3 py-2 text-sm"><span className="text-tinta-suave">Próxima etapa:</span><b>{t.proximaEtapa}</b><Icon n="right" /></div>}
                {t.tiempoEtapa && <div className="flex flex-wrap items-center gap-x-2 rounded-lg bg-fondo px-3 py-2 text-sm"><span className="text-tinta-suave">Tu etapa actual:</span><b>{t.etapa}</b><span className="text-tinta-suave">· suele tardar</span><b className="whitespace-nowrap">{t.tiempoEtapa}</b></div>}
                {t.estimado && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-fondo px-3 py-2 text-sm"><Icon n="clock" /><span className="text-tinta-suave">Tiempo estimado para radicar la mutación catastral:</span><b className="whitespace-nowrap">~{t.estimado.dias} {t.estimado.dias === 1 ? 'día hábil' : 'días hábiles'}</b><span className="text-xs text-tinta-tenue">(hacia el {fechaCorta(t.estimado.fecha)})</span></div>}
              </div>
              {t.estimado && <p className="mt-3 rounded-lg bg-fondo px-3 py-2 text-sm text-tinta-suave">Avanzaremos de la manera más rápida posible, pero también dependemos de contar contigo: entregar a tiempo los documentos, los paz y salvos, las firmas y cada paso donde intervienes.</p>}
            </div>
          </div>
        </section>
        {t.accion.requerida ? (
          <section className="order-first rounded-2xl border border-primario-borde bg-primario-suave p-6 lg:order-none">
            <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-full bg-white text-primario"><Icon n="bell" className="h-5 w-5" /></span><div className="text-sm font-bold uppercase tracking-wide text-primario">Acción requerida</div></div>
            <p className="mt-3 text-sm">{t.accion.texto}</p>
            {t.citaFirma && <CitaFirma cita={t.citaFirma} noFirma={vista.noFirma} hoy={vista.llamada.hoy} />}
            {t.documentos.enRevision && <p className="mt-3 rounded-lg bg-white px-3 py-2 text-sm text-tinta-suave"><b className="text-tinta">Ya recibimos tus documentos.</b> Están en revisión; te avisaremos si falta algo.</p>}
            {t.documentos.permiteCarga && (
              <>
                <ul className="mt-3 space-y-1 text-sm">{t.documentos.pendientes.map((x) => <li key={x.id} className="flex gap-2"><span className="text-primario">•</span><span>{x.nombre}{x.observacion && <span className="block text-xs text-red-700">Observación: {x.observacion}</span>}</span></li>)}</ul>
                {t.documentos.diferibles.length > 0 && <p className="mt-2 text-xs text-tinta-suave">Puedes entregar hasta la firma: {t.documentos.diferibles.join(' y ')}.</p>}
                <Boton onClick={onCargar} className="mt-4"><Icon n="upload" />Cargar documentos</Boton>
                <p className="mt-2 text-xs text-tinta-suave">Formatos: PDF, JPG o PNG · Máximo 10 MB por archivo.</p>
              </>
            )}
          </section>
        ) : (
          <section className="rounded-2xl border border-borde bg-white p-6">
            <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-full bg-green-50 text-green-700"><Icon n="check" className="h-5 w-5" /></span><div className="text-sm font-bold uppercase tracking-wide text-green-800">No necesitas hacer nada por ahora</div></div>
            <p className="mt-3 text-sm text-tinta-suave">{t.accion.texto}</p>
          </section>
        )}
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        <section className="rounded-2xl border border-borde bg-white p-5">
          <div className="mb-2 text-sm font-semibold">¿Prefieres hablar con nosotros?</div>
          <p className="mb-3 text-sm text-tinta-suave">Déjanos tu número y el analista de tu trámite te llama en el horario que elijas.</p>
          <Llamada l={vista.llamada} />
        </section>
        <section className="rounded-2xl border border-borde bg-white p-5"><Avisos a={vista.avisos} /></section>
      </div>
      <section className="rounded-2xl border border-borde bg-white p-6">
        <h2 className="text-sm font-bold uppercase tracking-wide">Línea de tiempo del trámite</h2>
        <ol className="mt-5 grid grid-cols-2 gap-y-5 sm:grid-cols-3 lg:grid-cols-6">
          {t.pasos.map((p, i) => (
            <li key={p.nombre} className={cx('relative flex flex-col items-center rounded-xl px-2 py-2 text-center', p.estado === 'actual' && 'bg-primario-suave')}>
              {i > 0 && <span className={cx('absolute right-1/2 top-[26px] hidden h-0.5 w-full lg:block', p.estado === 'pendiente' ? 'bg-slate-200' : 'bg-primario')} />}
              <span className={cx('relative z-10 grid h-9 w-9 place-items-center rounded-full border-2 text-sm font-bold', p.estado === 'hecho' ? 'border-primario bg-primario text-white' : p.estado === 'actual' ? 'border-primario bg-white text-primario' : 'border-slate-300 bg-white text-tinta-suave')}>{p.estado === 'hecho' ? '✓' : i + 1}</span>
              <span className={cx('mt-2 text-sm font-semibold', p.estado === 'actual' && 'text-primario-oscuro')}>{p.nombre}</span>
              <span className="text-xs text-tinta-tenue">{p.estado === 'hecho' ? `Completado${p.fecha ? ` · ${fechaCorta(p.fecha)}` : ''}` : p.estado === 'actual' ? 'En curso' : 'Pendiente'}</span>
              {p.tiempo && <span className="text-[11px] text-tinta-tenue">{p.tiempo}</span>}
            </li>
          ))}
        </ol>
        {t.notaMutacion && !finalizado && <p className="mt-4 rounded-lg bg-fondo px-3 py-2 text-sm text-tinta-suave">La mutación catastral tiene dos momentos: primero la radicamos ante la autoridad catastral ({t.notaMutacion.radicar}) y después esa autoridad la estudia y la finaliza ({t.notaMutacion.finalizar}). Este último tiempo depende de la autoridad catastral. Todos los tiempos son aproximados.</p>}
      </section>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-borde bg-white p-6">
          <h2 className="text-sm font-bold uppercase tracking-wide">Historial del trámite</h2>
          <ol className="mt-4 space-y-3 border-l-2 border-primario-borde pl-4">
            {hist.map((h, i) => (
              <li key={`${h.f}-${i}`} className="relative text-sm">
                <span className="absolute -left-[22px] top-1.5 h-2.5 w-2.5 rounded-full bg-primario" />
                <div className="text-xs text-tinta-tenue">{fechaLarga(h.f)}</div>
                <div>{h.t}</div>
                {h.d && <div className="text-xs text-red-700">{h.d}</div>}
              </li>
            ))}
          </ol>
          {t.historial.length > 8 && <button type="button" onClick={() => setHistCompleto((x) => !x)} className="mt-3 text-xs font-medium text-primario underline">{histCompleto ? 'Ver solo lo más reciente' : `Ver todo el historial (${t.historial.length})`}</button>}
        </section>
        <Nodi nombre={vista.nodi.nombre} sugeridas={vista.nodi.sugeridas} />
      </div>
    </div>
  )
}

/* ------------------------------------ Llamada ------------------------------------ */

function Llamada({ l }: { l: Vista['llamada'] }) {
  const [abierto, setAbierto] = useState(false)
  const [telefono, setTelefono] = useState(l.telefono)
  const [dia, setDia] = useState(l.dias[0] ?? '')
  const opciones = dia === l.hoy ? l.franjasHoy : l.franjas
  const [franjaSel, setFranja] = useState(l.franjas[0])
  const franja = opciones.includes(franjaSel) ? franjaSel : opciones[0]
  const [motivo, setMotivo] = useState(l.motivos.analista[0] ?? '')
  const [msj, setMsj] = useState<Mensaje>(null)
  const [enviando, iniciar] = useTransition()
  const juridica = l.motivos.juridica.includes(motivo)

  if (l.solicitada) {
    const s = l.solicitada
    return <div className="rounded-xl bg-green-50 p-4 text-sm text-green-900"><b>Recibimos tu solicitud.</b> Te llamaremos al {s.telefono} en la franja {s.franja} {s.dia ? `del ${fechaLarga(s.dia)}` : 'del siguiente día hábil'}{s.juridica ? ' (te llamará la abogada)' : ''}.</div>
  }
  if (!abierto) return <Boton v="borde" className="w-full" onClick={() => setAbierto(true)}><Icon n="phone" />Quiero que me llamen</Boton>
  const enviar = (e: React.FormEvent) => {
    e.preventDefault()
    if (telefono.replace(/\D/g, '').length < 7) return setMsj({ tono: 'error', t: 'Escribe un teléfono válido.' })
    iniciar(async () => setMsj(resultado(await pedirLlamada({ telefono, dia, franja, motivo }), 'Solicitud registrada.')))
  }
  return (
    <form onSubmit={enviar} className="space-y-2.5 rounded-xl border border-borde p-4 text-sm">
      <div className="font-semibold">¿Cuándo te llamamos?</div>
      <input value={telefono} onChange={(e) => setTelefono(e.target.value.replace(/[^\d\s+()-]/g, ''))} inputMode="tel" placeholder="Teléfono" aria-label="Teléfono" className={campo} />
      <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto" role="radiogroup" aria-label="Día de la llamada">
        {l.dias.map((d) => (
          <button key={d} type="button" role="radio" aria-checked={dia === d} onClick={() => setDia(d)} className={cx('rounded-lg border px-2.5 py-1.5 text-xs', dia === d ? 'border-primario bg-primario text-white' : 'border-borde hover:border-primario')}>{diaCorto(d)}</button>
        ))}
      </div>
      <p className="text-xs text-tinta-suave">Elegiste: <b className="text-tinta">{dia ? fechaLarga(dia) : '—'}</b></p>
      <select value={franja} onChange={(e) => setFranja(e.target.value)} aria-label="Franja" className={campo}>{opciones.map((f) => <option key={f}>{f}</option>)}</select>
      <select value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-label="Motivo" className={campo}>
        <optgroup label="Tu trámite (te llama tu analista)">{l.motivos.analista.map((m) => <option key={m}>{m}</option>)}</optgroup>
        {l.motivos.juridica.length > 0 && <optgroup label="Dudas jurídicas (te llama la abogada)">{l.motivos.juridica.map((m) => <option key={m}>{m}</option>)}</optgroup>}
      </select>
      <p className="text-xs text-tinta-tenue">{juridica ? 'Te llamará la abogada que revisa tu escritura.' : 'Te llamará la analista que lleva tu trámite.'}</p>
      <Aviso r={msj} />
      <div className="flex gap-2">
        <Boton type="button" v="texto" onClick={() => setAbierto(false)}>Cancelar</Boton>
        <Boton type="submit" className="flex-1" disabled={enviando}>{enviando ? 'Enviando…' : 'Solicitar llamada'}</Boton>
      </div>
    </form>
  )
}

/* ------------------------------------ Avisos (Ley 1581) ------------------------------------ */

// Decisión del usuario (2026-11-22): la autorización se muestra y se registra
function Avisos({ a }: { a: Vista['avisos'] }) {
  const [correo, setCorreo] = useState(a.correo ?? a.sugerido)
  const [autorizo, setAutorizo] = useState(false)
  const [cambiando, setCambiando] = useState(false)
  const [msj, setMsj] = useState<Mensaje>(null)
  const [enviando, iniciar] = useTransition()
  const guardar = (e: React.FormEvent, texto: string) => {
    e.preventDefault()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo)) return setMsj({ tono: 'error', t: 'Escribe un correo válido.' })
    if (!a.correo && !autorizo) return setMsj({ tono: 'error', t: 'Debes autorizar el tratamiento de datos.' })
    iniciar(async () => { const r = await guardarAvisos(correo, autorizo); setMsj(resultado(r, texto)); if (r.ok) setCambiando(false) })
  }
  if (a.correo && !cambiando) {
    return (
      <div className="text-sm">
        <p className="flex items-center gap-2 text-green-800"><Icon n="check" />Te avisaremos a {a.correo} cada vez que tu trámite avance de etapa.</p>
        <button type="button" onClick={() => setCambiando(true)} className="mt-1 text-xs font-medium text-primario underline">Cambiar correo</button>
        <Aviso r={msj} />
      </div>
    )
  }
  return (
    <form onSubmit={(e) => guardar(e, a.correo ? 'Correo actualizado.' : 'Listo: te avisaremos por correo.')} className="space-y-2 text-sm">
      <div className="font-semibold">{a.correo ? 'Cambiar el correo de avisos' : 'Recibe un correo cuando tu trámite avance'}</div>
      <div className="flex gap-2">
        <input value={correo} onChange={(e) => setCorreo(e.target.value.trim())} type="email" placeholder="tu@correo.com" aria-label="Correo" className={cx(campo, 'min-w-0 flex-1')} />
        <Boton type="submit" disabled={enviando}>{a.correo ? 'Guardar' : 'Activar'}</Boton>
      </div>
      {!a.correo && <label className="flex items-start gap-2 text-xs text-tinta-suave"><input type="checkbox" checked={autorizo} onChange={(e) => setAutorizo(e.target.checked)} className="mt-0.5 accent-cyan-600" />Autorizo a Gómez Pineda Abogados a enviarme avisos sobre este trámite, conforme a la Ley 1581 de 2012.</label>}
      {a.correo && <button type="button" onClick={() => { setCorreo(a.correo ?? ''); setCambiando(false) }} className="text-xs text-tinta-suave underline">Cancelar</button>}
      {!a.correo && <div className="flex items-center gap-2 text-xs text-tinta-tenue"><input type="checkbox" disabled /><span>También quisiera recibir avisos por WhatsApp</span><span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">Próximamente</span></div>}
      <Aviso r={msj} />
    </form>
  )
}

/* ------------------------------------ Cita de firma ------------------------------------ */

function CitaFirma({ cita, noFirma, hoy }: { cita: NonNullable<Vista['tramite']['citaFirma']>, noFirma: string[], hoy: string }) {
  const [fecha, setFecha] = useState(cita.fecha ?? '')
  const [editando, setEditando] = useState(!cita.fecha)
  const [msj, setMsj] = useState<Mensaje>(null)
  const [enviando, iniciar] = useTransition()
  const noAtiende = !!fecha && noFirma.includes(fecha)
  const guardar = () => {
    if (!fecha || fecha < hoy) return setMsj({ tono: 'error', t: 'Elige una fecha de hoy en adelante.' })
    if (noAtiende) return setMsj({ tono: 'error', t: 'Las notarías no atienden domingos ni festivos: elige otra fecha.' })
    iniciar(async () => { const r = await guardarCitaFirma(fecha); setMsj(resultado(r, 'Fecha registrada. Le avisamos a la notaría.')); if (r.ok) setEditando(false) })
  }
  return (
    <div className="mt-4 rounded-lg bg-white p-3 text-sm">
      <div className="font-semibold">¿Cuándo irás a la notaría a firmar?</div>
      {cita.fecha && !editando ? (
        <div className="mt-1"><span>Tu compromiso: <b>{fechaLarga(cita.fecha)}</b>.</span> <button onClick={() => setEditando(true)} className="text-xs font-medium text-primario underline">Cambiar fecha</button></div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          <input type="date" aria-label="Fecha de firma" value={fecha} min={hoy} onChange={(e) => setFecha(e.target.value)} className={cx(campo, 'w-auto')} />
          <Boton onClick={guardar} disabled={enviando}>Guardar fecha</Boton>
          {fecha && esSabado(fecha) && <p className="w-full text-xs text-amber-800">Es sábado: confirma que tu notaría atiende este día.</p>}
          {noAtiende && <p className="w-full text-xs text-red-700">Las notarías no atienden domingos ni festivos: elige otra fecha.</p>}
        </div>
      )}
      {cita.anteriores.length > 0 && <p className="mt-1.5 text-xs text-tinta-tenue">Fechas anteriores: {cita.anteriores.map(fechaCorta).join(', ')}.</p>}
      <Aviso r={msj} />
    </div>
  )
}

/* ------------------------------------ Nodi ------------------------------------ */

const AvatarNodi = ({ className = 'h-10 w-10' }: { className?: string }) => (
  <svg viewBox="0 0 100 100" className={className} role="img" aria-label="Nodi">
    <ellipse cx="50" cy="90" rx="34" ry="6" fill="#0f172a" opacity=".1" />
    <rect x="13" y="31" width="17" height="31" rx="8" fill="#06b6d4" /><rect x="70" y="31" width="17" height="31" rx="8" fill="#06b6d4" />
    <rect x="23" y="16" width="54" height="58" rx="24" fill="#f8fafc" stroke="#67e8f9" strokeWidth="2" />
    <rect x="29" y="27" width="42" height="30" rx="14" fill="#0f172a" />
    <path d="M39 41q4-7 8 0M54 41q4-7 8 0" fill="none" stroke="#5eead4" strokeWidth="3.5" strokeLinecap="round" />
    <path d="M43 49q7 6 14 0" fill="none" stroke="#5eead4" strokeWidth="2.5" strokeLinecap="round" />
    <rect x="39" y="61" width="22" height="23" rx="8" fill="#f8fafc" stroke="#cbd5e1" /><circle cx="50" cy="68" r="4" fill="#06b6d4" />
  </svg>
)

function Nodi({ nombre, sugeridas }: { nombre: string, sugeridas: string[] }) {
  const [entrada, setEntrada] = useState('')
  const [chat, setChat] = useState<{ yo?: boolean, t: string }[]>([{ t: `Hola, ${nombre}. Soy Nodi. Pregúntame sobre tu trámite: documentos, firmas, notaría, registro o catastro.` }])
  const [rel, setRel] = useState(sugeridas)
  const [pensando, iniciar] = useTransition()
  const fin = useRef<HTMLDivElement>(null)
  useEffect(() => { fin.current?.scrollIntoView({ block: 'nearest' }) }, [chat])
  const contestar = (q: string) => {
    if (!q.trim()) return
    setEntrada('')
    setChat((c) => [...c, { yo: true, t: q.trim() }])
    iniciar(async () => {
      const h = await preguntarNodi(q)
      setChat((c) => [...c, { t: h.respuesta ?? 'No tengo una respuesta para eso en mi biblioteca. Prueba con otra palabra (documentos, firma, notaría, registro, catastro) o pídenos que te llamemos.' }])
      setRel(h.respuesta ? h.relacionadas : sugeridas)
    })
  }
  return (
    <section className="flex flex-col rounded-2xl border border-borde bg-white p-5">
      <div className="flex items-center gap-3"><AvatarNodi className="h-12 w-12 shrink-0" /><div><h2 className="text-sm font-bold uppercase tracking-wide">Pregúntale a Nodi</h2><p className="text-xs text-tinta-suave">Tu orientador sobre el trámite. Para revisar tu caso, pídenos que te llamemos.</p></div></div>
      <div className="mt-3 max-h-72 flex-1 space-y-2 overflow-y-auto">
        {chat.map((m, i) => <div key={i} className={m.yo ? 'ml-8 rounded-xl rounded-tr-sm bg-primario-suave p-2.5 text-sm' : 'mr-4 rounded-xl rounded-tl-sm bg-fondo p-2.5 text-sm leading-relaxed'}>{m.t}</div>)}
        {pensando && <div className="mr-4 rounded-xl bg-fondo p-2.5 text-sm text-tinta-tenue">…</div>}
        <div ref={fin} />
      </div>
      {rel.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{rel.map((q) => <button key={q} type="button" onClick={() => contestar(q)} className="rounded-full border border-borde px-2.5 py-1 text-left text-[11px] text-tinta-suave hover:border-primario hover:bg-primario-suave">{q}</button>)}</div>}
      <form onSubmit={(e) => { e.preventDefault(); contestar(entrada) }} className="mt-3 flex gap-2">
        <input value={entrada} onChange={(e) => setEntrada(e.target.value.slice(0, 300))} placeholder="Escribe tu pregunta" aria-label="Pregunta para Nodi" className={cx(campo, 'min-w-0 flex-1')} />
        <Boton type="submit" disabled={pensando} aria-label="Preguntar"><Icon n="send" /></Boton>
      </form>
    </section>
  )
}

/* ------------------------------------ Carga de documentos ------------------------------------ */

const TONO: Record<string, string> = { neutro: 'bg-slate-100 text-slate-700', rojo: 'bg-red-50 text-red-700', ambar: 'bg-amber-50 text-amber-800', verde: 'bg-green-50 text-green-700' }

function Carga({ vista, onVolver }: { vista: Vista, onVolver: () => void }) {
  const d = vista.tramite.documentos
  const router = useRouter()
  const [arch, setArch] = useState<Record<string, File>>({})
  const [recibidos, setRecibidos] = useState<string[] | null>(null)
  const [msj, setMsj] = useState<Mensaje>(null)
  const [enviando, setEnviando] = useState(false)
  const [, iniciar] = useTransition()
  const refs = useRef<Record<string, HTMLInputElement | null>>({})
  const elegir = (tipo: string, f?: File) => {
    if (!f) return
    if (!/\.(pdf|jpe?g|png)$/i.test(f.name)) return setMsj({ tono: 'error', t: 'Formato no permitido. Usa PDF, JPG o PNG.' })
    if (f.size > 10 * 1024 * 1024) return setMsj({ tono: 'error', t: 'El archivo supera 10 MB.' })
    setMsj(null)
    setArch((a) => ({ ...a, [tipo]: f }))
  }
  const tercero = (si: boolean) => iniciar(async () => { const r = await indicarTercero(si); if (!r.ok) setMsj({ tono: 'error', t: r.error }) })
  const enviar = async () => {
    setEnviando(true)
    const formulario = new FormData()
    for (const [tipo, f] of Object.entries(arch)) formulario.append(tipo, f, f.name)
    try {
      const r = await fetch('/api/documentos', { method: 'POST', body: formulario })
      const datos = await r.json().catch(() => null)
      if (!r.ok) return setMsj({ tono: 'error', t: datos?.error ?? 'No se pudieron enviar los documentos. Intenta de nuevo.' })
      setRecibidos(datos.recibidos)
      router.refresh()
    } catch {
      setMsj({ tono: 'error', t: 'No se pudieron enviar los documentos. Revisa tu conexión e intenta de nuevo.' })
    } finally {
      setEnviando(false)
    }
  }

  if (recibidos) return (
    <section className="mx-auto max-w-xl rounded-2xl border border-borde bg-white p-8 text-center">
      <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-green-50 text-green-700"><Icon n="check" className="h-7 w-7" /></div>
      <h2 className="mt-3 text-xl font-semibold">Recibimos tus documentos</h2>
      <ul className="mt-4 space-y-2 text-left text-sm">
        {recibidos.map((n) => <li key={n} className="rounded-lg border border-amber-200 bg-amber-50 p-3"><div className="font-medium">{n}</div><div className="text-xs text-amber-900">Recibido. El abogado lo verificará en máximo 1 día hábil.</div></li>)}
      </ul>
      <Boton onClick={onVolver} className="mt-5">Volver a mi trámite</Boton>
    </section>
  )
  return (
    <div className="space-y-5">
      <div className="text-sm text-tinta-suave"><button onClick={onVolver} className="hover:underline">Mi trámite</button> › Acción requerida › <span className="text-primario">Cargar documentos</span></div>
      <section className="rounded-2xl border border-borde bg-white p-6">
        <h1 className="text-xl font-semibold">Cargar documentos</h1>
        <p className="text-sm text-tinta-suave">Adjunta los documentos solicitados para continuar con tu trámite. Formatos permitidos: PDF, JPG, PNG · Tamaño máximo: 10 MB por archivo.</p>
        {d.preguntaTercero && (
          <div className="mt-4 rounded-xl border border-borde p-4 text-sm">
            <div className="font-semibold">¿La escritura quedará a nombre de un tercero?</div>
            <div className="mt-2 flex gap-2">
              {([[true, 'Sí, a un tercero'], [false, 'No, a mi nombre']] as const).map(([si, t]) => (
                <button key={t} type="button" onClick={() => tercero(si)} className={cx('rounded-lg border px-3 py-1.5 text-sm font-medium', d.tercero === si ? 'border-primario bg-primario text-white' : 'border-primario text-primario')}>{t}</button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-tinta-tenue">Solo si es a un tercero te pedimos el formato de instrucción irrevocable.</p>
          </div>
        )}
        <ul className="mt-5 divide-y divide-borde-suave rounded-xl border border-borde">
          {d.lista.map((x) => {
            const f = arch[x.id]
            const estado = f ? { t: 'Listo para enviar', tono: 'bg-cyan-50 text-cyan-700', s: f.name } : { t: x.estado.t, tono: TONO[x.estado.tono], s: x.estado.s }
            return (
              <li key={x.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-primario-suave text-primario"><Icon n="file" /></span>
                <div className="min-w-[200px] flex-1"><div className="text-sm font-semibold">{x.nombre}</div><div className="text-xs text-tinta-tenue">{x.diferible ? 'Puedes entregarlo hasta la firma' : x.obligatorio ? 'Obligatorio' : 'Si aplica'}</div></div>
                <div className="min-w-[200px] flex-1"><span className={cx('rounded-md px-2 py-0.5 text-xs font-semibold', estado.tono)}>{estado.t}</span><div className="mt-0.5 text-xs text-tinta-suave">{estado.s}</div></div>
                {(x.cargable || f) && (
                  <>
                    <input ref={(el) => { refs.current[x.id] = el }} type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" onChange={(e) => { elegir(x.id, e.target.files?.[0]); e.target.value = '' }} />
                    <Boton v="borde" onClick={() => refs.current[x.id]?.click()}><Icon n="upload" />{f ? 'Cambiar' : 'Cargar documento'}</Boton>
                  </>
                )}
              </li>
            )
          })}
        </ul>
        <Aviso r={msj} />
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <Boton v="borde" onClick={onVolver}>Cancelar</Boton>
          <div className="text-right">
            <Boton disabled={!Object.keys(arch).length || enviando} onClick={enviar}><Icon n="send" />{enviando ? 'Enviando…' : `Enviar documentos (${Object.keys(arch).length})`}</Boton>
            <div className="mt-1 text-xs text-tinta-tenue">Al enviar, confirmas que los documentos son legibles y verídicos.</div>
          </div>
        </div>
      </section>
    </div>
  )
}

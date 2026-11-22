"use client"
import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { guardarAvisos, guardarCitaFirma, indicarTercero, pedirLlamada, preguntarNodi, salir } from '@/app/acciones'
import type { Resultado, Vista } from '@/src/lib/tipos'
import { CANALES_ATENCION, PieLegal } from './Ingreso'
import { Calendario } from './Calendario'
import { Boton, campo, cx, esSabado, fechaCorta, fechaLarga, Icon, Marca, Modal, Panel, Plegable } from './ui'

// =====================================
// PORTAL DEL LOCATARIO (etapa 5). Todo lo que se muestra lo arma el servidor (vistaPortal); aquí solo
// se pinta y se envía lo que el locatario elige.
// Rediseño pedido por el usuario (2026-11-22): el foco es el estado actual y la línea de tiempo, con
// menos texto a la vista. No se quitó contenido del prototipo: lo secundario quedó plegado (historial,
// datos del contrato, avisos), en un modal (la llamada) o en un panel (Nodi). El avance va como «Paso N
// de 6» con una barra por pasos en lugar del círculo con porcentaje (un 0 % al empezar no informa).
// =====================================

const Aviso = ({ r }: { r: { tono: 'ok' | 'error', t: string } | null }) => (r ? <p role="status" className={cx('mt-2 rounded-lg px-3 py-2 text-sm', r.tono === 'ok' ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700')}>{r.t}</p> : null)
type Mensaje = { tono: 'ok' | 'error', t: string } | null
const resultado = (r: Resultado, ok: string): Mensaje => (r.ok ? { tono: 'ok', t: ok } : { tono: 'error', t: r.error })

// La encuesta deja de mostrarse en este navegador cuando el locatario la abre (como el prototipo)
const claveEncuesta = (contrato: string) => `gpa-encuesta-${contrato}`

export function Portal({ vista }: { vista: Vista }) {
  const [pantalla, setPantalla] = useState<'tramite' | 'carga'>('tramite')
  const [encuestaVista, setEncuestaVista] = useState(true)
  const [llamada, setLlamada] = useState(false)
  // Confirmación visible después de agendar (el modal se cierra y la vista se vuelve a pintar)
  const [confirmacion, setConfirmacion] = useState<string | null>(null)
  useEffect(() => {
    if (!confirmacion) return
    const t = setTimeout(() => setConfirmacion(null), 6000)
    return () => clearTimeout(t)
  }, [confirmacion])
  const [nodi, setNodi] = useState(false)
  useEffect(() => {
    try { setEncuestaVista(localStorage.getItem(claveEncuesta(vista.resumen.contratos)) === '1') } catch { setEncuestaVista(false) }
  }, [vista.resumen.contratos])
  const abrirEncuesta = () => { try { localStorage.setItem(claveEncuesta(vista.resumen.contratos), '1') } catch { /* sin almacenamiento: vuelve a aparecer */ } setEncuestaVista(true) }
  const s = vista.sincronizacion

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-borde bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-4 px-4 py-3">
          <Marca />
          <button onClick={() => salir()} className="ml-auto flex items-center gap-1.5 text-sm font-medium text-tinta-suave hover:text-tinta"><Icon n="logout" />Salir</button>
        </div>
      </header>
      <main className="cascada mx-auto max-w-3xl space-y-4 px-4 py-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold">Hola, {vista.saludo}</h1>
            <p className="text-xs text-tinta-tenue">Contrato {vista.resumen.contratos} · actualizado {fechaCorta(s.fecha)}, {s.hora}{s.ayer && ' (día anterior)'}</p>
          </div>
        </div>
        {vista.encuesta && !encuestaVista && (
          <a href={vista.encuesta} onClick={abrirEncuesta} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-2xl border border-primario-borde bg-primario-suave px-4 py-3 text-sm hover:bg-cyan-100">
            <Icon n="star" className="h-5 w-5 shrink-0 text-primario" />
            <span className="flex-1"><b>Tu escritura ya quedó registrada.</b> ¿Nos cuentas cómo fue tu experiencia? (elige <b>Leasing Inmuebles</b>)</span>
            <Icon n="right" className="h-4 w-4 text-primario" />
          </a>
        )}
        {vista.desistido ? (
          <section className="rounded-2xl border border-borde bg-white p-8 text-center">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-primario-suave text-primario"><Icon n="help" className="h-7 w-7" /></div>
            <h2 className="mt-3 text-lg font-semibold">Estado del trámite: Desistido</h2>
            <p className="mx-auto mt-2 max-w-xl text-sm text-tinta-suave">De acuerdo con la información registrada, este proceso fue clasificado como Desistido. Si deseas obtener mayor información, por favor comunícate con tu asesor comercial de Bancolombia.</p>
          </section>
        ) : pantalla === 'carga'
          ? <Carga vista={vista} onVolver={() => setPantalla('tramite')} />
          : <Tramite vista={vista} onCargar={() => setPantalla('carga')} onLlamada={() => setLlamada(true)} onConfirmar={setConfirmacion} />}
        <Ayuda onLlamada={vista.desistido ? undefined : () => setLlamada(true)} agendada={!!vista.llamada.solicitada} />
      </main>
      <div className="pb-16"><PieLegal /></div>
      {confirmacion && (
        <div role="status" className="aparecer fixed inset-x-4 top-4 z-[60] mx-auto flex max-w-md items-start gap-3 rounded-xl bg-green-700 px-4 py-3 text-sm text-white shadow-xl">
          <Icon n="check" className="mt-0.5 h-5 w-5 shrink-0" />
          <span className="flex-1">{confirmacion}</span>
          <button type="button" onClick={() => setConfirmacion(null)} aria-label="Cerrar aviso" className="opacity-80 hover:opacity-100"><Icon n="x" /></button>
        </div>
      )}

      {/* Nodi: botón flotante que abre el chat en un panel */}
      {!vista.desistido && (
        <button type="button" onClick={() => setNodi(true)} className="fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-full bg-primario py-2 pl-2 pr-4 text-sm font-semibold text-white shadow-lg hover:bg-primario-oscuro">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-white"><AvatarNodi className="h-8 w-8" /></span>Pregúntale a Nodi
        </button>
      )}
      <Panel abierto={nodi} onCerrar={() => setNodi(false)} titulo={<div className="flex items-center gap-3"><AvatarNodi className="h-10 w-10" /><div><div className="text-sm font-semibold">Nodi</div><div className="text-xs text-tinta-suave">Tu orientador sobre el trámite</div></div></div>}>
        <Nodi nombre={vista.nodi.nombre} sugeridas={vista.nodi.sugeridas} />
      </Panel>
      <Modal abierto={llamada} onCerrar={() => setLlamada(false)} titulo="¿Cuándo te llamamos?">
        <Llamada l={vista.llamada} onListo={(texto) => { setLlamada(false); if (texto) setConfirmacion(texto) }} />
      </Modal>
    </div>
  )
}

// Ayuda al final: llamada y canales en una línea
function Ayuda({ onLlamada, agendada }: { onLlamada?: () => void, agendada?: boolean }) {
  const c = CANALES_ATENCION
  return (
    <section className="rounded-2xl border border-borde bg-white p-5">
      <div className="text-sm font-semibold">¿Necesitas ayuda?</div>
      <div className="mt-3 flex flex-wrap gap-2 text-sm">
        {onLlamada && (agendada
          ? <span className="inline-flex items-center gap-2 rounded-lg bg-green-50 px-4 py-2.5 font-semibold text-green-800"><Icon n="check" />Llamada agendada</span>
          : <Boton v="borde" onClick={onLlamada}><Icon n="phone" />Quiero que me llamen</Boton>)}
        <a href={`tel:${c.celularTel}`} className="inline-flex items-center gap-2 rounded-lg border border-borde px-4 py-2.5 hover:border-primario"><Icon n="phone" className="h-4 w-4 text-primario" />{c.celular}</a>
        <a href={`mailto:${c.correo}`} className="inline-flex min-w-0 items-center gap-2 rounded-lg border border-borde px-4 py-2.5 hover:border-primario"><Icon n="mail" className="h-4 w-4 shrink-0 text-primario" /><span className="truncate">Escríbenos</span></a>
      </div>
      <p className="mt-2 text-xs text-tinta-tenue">{c.horario.join(' · ')}</p>
    </section>
  )
}

/* ------------------------------------ Anillo de avance ------------------------------------ */

// El anillo se llena y el número cuenta desde 0 al cargar (con «reducir movimiento» queda quieto)
function AnilloAvance({ valor }: { valor: number }) {
  const [mostrado, setMostrado] = useState(0)
  useEffect(() => {
    const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (quieto) { setMostrado(valor); return }
    let cuadro = 0
    const inicio = performance.now()
    const duracion = 1200
    const paso = (ahora: number) => {
      const x = Math.min(1, (ahora - inicio) / duracion)
      setMostrado(Math.round(valor * (1 - Math.pow(1 - x, 3))))
      if (x < 1) cuadro = requestAnimationFrame(paso)
    }
    cuadro = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(cuadro)
  }, [valor])
  const r = 44, largo = 2 * Math.PI * r
  return (
    <div className="relative grid h-28 w-28 shrink-0 place-items-center">
      <span className="halo absolute inset-1 rounded-full bg-primario/20" />
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90" role="img" aria-label={`Avance ${valor} %`}>
        <defs>
          <linearGradient id="avance" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#5eead4" /><stop offset="50%" stopColor="#06b6d4" /><stop offset="100%" stopColor="#0e7490" /></linearGradient>
        </defs>
        <circle cx="50" cy="50" r={r} fill="white" stroke="#e2e8f0" strokeWidth="8" />
        <circle cx="50" cy="50" r={r} fill="none" stroke="url(#avance)" strokeWidth="8" strokeLinecap="round" strokeDasharray={largo} strokeDashoffset={largo * (1 - mostrado / 100)} className="anillo" />
      </svg>
      <div className="relative text-center leading-none">
        <span className="text-2xl font-extrabold text-primario-oscuro tabular-nums">{mostrado}</span><span className="text-sm font-bold text-primario">%</span>
        <div className="mt-1 text-[10px] font-medium uppercase tracking-wide text-tinta-tenue">avance</div>
      </div>
    </div>
  )
}

/* ------------------------------------ Trámite ------------------------------------ */

function Tramite({ vista, onCargar, onLlamada, onConfirmar }: { vista: Vista, onCargar: () => void, onLlamada: () => void, onConfirmar: (texto: string) => void }) {
  const t = vista.tramite
  const r = vista.resumen
  const actual = t.pasos.findIndex((p) => p.estado === 'actual')
  const finalizado = t.estadoAvance === 'Finalizado'
  const numero = finalizado ? t.pasos.length : actual + 1
  const docs = t.documentos
  const solicitada = vista.llamada.solicitada
  // En el celular la línea de tiempo se desliza: al abrir, queda centrada en el paso actual
  const fila = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const c = fila.current, actual = c?.querySelector<HTMLElement>('[data-actual]')
    if (c && actual && c.scrollWidth > c.clientWidth) c.scrollLeft = actual.offsetLeft - c.clientWidth / 2 + actual.clientWidth / 2
  }, [])
  return (
    <>
      {/* 1. Estado actual */}
      <section className="rounded-2xl border border-borde bg-white p-5 sm:p-6">
        <div className="flex items-center gap-5">
          <AnilloAvance valor={t.avance} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-primario">{finalizado ? 'Trámite finalizado' : `Paso ${numero} de ${t.pasos.length}`}</span>
              {t.estadoAvance === 'En pausa' && <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">En pausa</span>}
            </div>
            <h2 className="mt-1 text-2xl font-bold tracking-tight">{finalizado ? '¡Tu trámite terminó!' : t.etapa}</h2>
            <div className="mt-2 flex gap-1" role="img" aria-label={`Paso ${numero} de ${t.pasos.length}`}>
              {t.pasos.map((p) => <span key={p.nombre} className={cx('h-1.5 w-6 rounded-full', p.estado === 'hecho' ? 'bg-primario' : p.estado === 'actual' ? 'bg-primario/40' : 'bg-slate-200')} />)}
            </div>
          </div>
        </div>
        <p className="mt-4 text-sm text-tinta-suave">{t.queOcurre}</p>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-tinta-suave">
          <span>Actividad: <b className="text-tinta">{t.actividad}</b></span>
          <span>A cargo de: <b className="text-tinta">{t.responsable}</b></span>
        </div>
        {t.estimado && (
          <div className="mt-4 flex items-center gap-2 rounded-lg bg-fondo px-3 py-2 text-sm">
            <Icon n="clock" className="h-4 w-4 shrink-0 text-primario" />
            <span>Estimamos radicar la mutación catastral hacia el <b>{fechaCorta(t.estimado.fecha)}</b> <span className="text-tinta-tenue">(~{t.estimado.dias} días hábiles)</span></span>
          </div>
        )}
      </section>

      {solicitada && (
        <section className="flex items-start gap-3 rounded-2xl border border-green-200 bg-green-50 p-4">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-green-700"><Icon n="phone" /></span>
          <div className="text-sm text-green-900">
            <div className="font-semibold">Llamada agendada</div>
            <p className="mt-0.5">Te llamaremos al <b>{solicitada.telefono}</b> {solicitada.dia ? `el ${fechaLarga(solicitada.dia)}` : 'el siguiente día hábil'}, en la {solicitada.franja}{solicitada.juridica ? '. Te llamará la abogada' : ''}.</p>
          </div>
        </section>
      )}

      {t.sinRespuesta && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <Icon n="phone" className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="flex-1"><b>Te hemos intentado contactar.</b> {t.enFirma ? 'Llámanos para coordinar la firma de tu escritura.' : 'Llámanos o carga tus documentos para seguir adelante.'}</div>
          {!solicitada && <button type="button" onClick={onLlamada} className="shrink-0 font-semibold underline">Pedir llamada</button>}
        </div>
      )}

      {/* 2. Lo que tiene que hacer el locatario */}
      {t.accion.requerida ? (
        <section className="rounded-2xl border-2 border-primario bg-white p-5 sm:p-6">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-primario"><Icon n="bell" />Lo que necesitamos de ti</div>
          <p className="mt-2 text-base font-semibold">{t.accion.texto}</p>
          {t.citaFirma && <CitaFirma cita={t.citaFirma} noFirma={vista.noFirma} hoy={vista.llamada.hoy} onConfirmar={onConfirmar} />}
          {docs.enRevision && <p className="mt-3 rounded-lg bg-fondo px-3 py-2 text-sm text-tinta-suave"><b className="text-tinta">Ya recibimos tus documentos.</b> Están en revisión; te avisaremos si falta algo.</p>}
          {docs.permiteCarga && (
            <>
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-primario">Ver los {docs.pendientes.length} documentos pendientes</summary>
                <ul className="mt-2 space-y-1">{docs.pendientes.map((x) => <li key={x.id} className="flex gap-2"><span className="text-primario">•</span><span>{x.nombre}{x.observacion && <span className="block text-xs text-red-700">Observación: {x.observacion}</span>}</span></li>)}</ul>
                {docs.diferibles.length > 0 && <p className="mt-2 text-xs text-tinta-suave">Puedes entregar hasta la firma: {docs.diferibles.join(' y ')}.</p>}
              </details>
              <Boton onClick={onCargar} className="mt-4 w-full sm:w-auto"><Icon n="upload" />Cargar documentos ({docs.pendientes.length})</Boton>
            </>
          )}
        </section>
      ) : (
        <section className="flex items-start gap-3 rounded-2xl border border-green-200 bg-green-50 p-5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-green-700"><Icon n="check" /></span>
          <div><div className="text-sm font-semibold text-green-900">No necesitas hacer nada por ahora</div><p className="mt-0.5 text-sm text-green-900/80">{t.accion.texto}</p></div>
        </section>
      )}


      {/* 3. Línea de tiempo: el centro de la pantalla */}
      <section className="rounded-2xl border border-borde bg-white p-5 sm:p-6">
        <h2 className="text-sm font-semibold">Tu trámite paso a paso</h2>
        {/* Horizontal (pedido del usuario, 2026-11-22); en el celular se desliza de lado */}
        <div ref={fila} className="-mx-5 mt-5 overflow-x-auto px-5 pb-1 sm:-mx-6 sm:px-6">
          <ol className="grid min-w-[640px] grid-cols-6">
            {t.pasos.map((p, i) => (
              <li key={p.nombre} data-actual={p.estado === 'actual' || undefined} className="relative flex flex-col items-center px-1 text-center">
                {i > 0 && <span className={cx('absolute right-1/2 top-4 h-0.5 w-full', p.estado === 'pendiente' ? 'bg-slate-200' : 'bg-primario')} />}
                <span className={cx('relative z-10 grid h-8 w-8 place-items-center rounded-full border-2 text-xs font-bold',
                  p.estado === 'hecho' ? 'border-primario bg-primario text-white' : p.estado === 'actual' ? 'border-primario bg-white text-primario ring-4 ring-primario/15' : 'border-slate-200 bg-white text-tinta-tenue')}>
                  {p.estado === 'hecho' ? <Icon n="check" className="h-4 w-4" /> : i + 1}
                </span>
                <div className={cx('mt-2 w-full rounded-lg px-1 py-1.5', p.estado === 'actual' && 'bg-primario-suave')}>
                  <div className={cx('text-xs font-semibold leading-tight', p.estado === 'pendiente' && 'text-tinta-suave', p.estado === 'actual' && 'text-primario-oscuro')}>{p.nombre}</div>
                  <div className="mt-0.5 text-[11px] leading-tight text-tinta-tenue">
                    {p.estado === 'hecho' ? (p.fecha ? fechaCorta(p.fecha) : 'Completado') : p.estado === 'actual' ? 'En curso' : 'Pendiente'}
                  </div>
                  {p.estado !== 'hecho' && p.tiempo && <div className="text-[11px] leading-tight text-tinta-tenue">{p.tiempo}</div>}
                </div>
              </li>
            ))}
          </ol>
        </div>
        {t.proximaEtapa && <p className="mt-3 text-xs text-tinta-suave">Lo que sigue: <b>{t.proximaEtapa}</b></p>}
        {t.notaMutacion && <p className="mt-4 flex gap-2 text-xs text-tinta-tenue"><Icon n="info" className="h-4 w-4 shrink-0" />Los dos últimos pasos dependen de la autoridad catastral. Todos los tiempos son aproximados.</p>}
      </section>

      {/* 4. Lo demás, plegado */}
      <Plegable titulo="Historial" icono="list" resumen={t.historial.at(-1)?.t}>
        <Historial historial={t.historial} />
      </Plegable>
      <Plegable titulo="Avisos por correo" icono="mail" resumen={vista.avisos.correo ? `Activos: ${vista.avisos.correo}` : 'Recibe un correo cuando tu trámite avance'}>
        <Avisos a={vista.avisos} />
      </Plegable>
      <Plegable titulo="Datos del contrato" icono="file" resumen={`Matrícula ${r.matriculas}`}>
        <dl className="grid grid-cols-2 gap-4 text-sm">
          {([['Contrato', r.contratos], [r.tipoDocumento, r.documento], [r.varias ? 'Matrículas' : 'Matrícula', r.matriculas], ['Fecha de asignación', fechaLarga(r.fechaAsignacion)], ['Estado', r.estado]] as const).map(([k, v]) => (
            <div key={k} className="min-w-0"><dt className="text-xs text-tinta-tenue">{k}</dt><dd className="mt-0.5 break-words font-semibold">{v}</dd></div>
          ))}
        </dl>
        {vista.inmuebles.length > 1 && (
          <div className="mt-4 text-sm">
            <div className="text-xs text-tinta-tenue">Este contrato incluye {vista.inmuebles.length} inmuebles · lo que hagas aquí aplica a todos</div>
            <ul className="mt-1">{vista.inmuebles.map((x) => <li key={x.prg} className="flex justify-between gap-3 border-b border-borde-suave py-1"><span>{x.prg}</span><span className="text-tinta-suave">Matrícula {x.matricula}</span></li>)}</ul>
          </div>
        )}
        <div className="mt-4 rounded-lg bg-fondo p-3 text-xs text-tinta-suave">
          <b className="text-tinta">¿Qué significa esta etapa?</b> {t.queSignifica}
        </div>
      </Plegable>
    </>
  )
}

function Historial({ historial }: { historial: Vista['tramite']['historial'] }) {
  const [todo, setTodo] = useState(false)
  const lista = [...historial].reverse()
  const visibles = todo ? lista : lista.slice(0, 3)
  return (
    <>
      <ol className="space-y-3 border-l-2 border-primario-borde pl-4">
        {visibles.map((h, i) => (
          <li key={`${h.f}-${i}`} className="relative text-sm">
            <span className="absolute -left-[22px] top-1.5 h-2.5 w-2.5 rounded-full bg-primario" />
            <div className="text-xs text-tinta-tenue">{fechaLarga(h.f)}</div>
            <div>{h.t}</div>
            {h.d && <div className="text-xs text-red-700">{h.d}</div>}
          </li>
        ))}
      </ol>
      {lista.length > 3 && <button type="button" onClick={() => setTodo((x) => !x)} className="mt-3 text-xs font-medium text-primario underline">{todo ? 'Ver menos' : `Ver todo (${lista.length})`}</button>}
    </>
  )
}

/* ------------------------------------ Llamada ------------------------------------ */

function Llamada({ l, onListo }: { l: Vista['llamada'], onListo: (confirmacion?: string) => void }) {
  const [telefono, setTelefono] = useState(l.telefono)
  const [dia, setDia] = useState(l.dias[0] ?? '')
  const opciones = dia === l.hoy ? l.franjasHoy : l.franjas
  const [franjaSel, setFranja] = useState(l.franjas[0])
  const franja = opciones.includes(franjaSel) ? franjaSel : opciones[0]
  const [motivo, setMotivo] = useState(l.motivos.analista[0] ?? '')
  const diasLlamada = new Set(l.dias)
  const [msj, setMsj] = useState<Mensaje>(null)
  const [enviando, iniciar] = useTransition()
  const juridica = l.motivos.juridica.includes(motivo)

  if (l.solicitada) {
    const s = l.solicitada
    return <div className="rounded-xl bg-green-50 p-4 text-sm text-green-900"><b>Recibimos tu solicitud.</b> Te llamaremos al {s.telefono} en la franja {s.franja} {s.dia ? `del ${fechaLarga(s.dia)}` : 'del siguiente día hábil'}{s.juridica ? ' (te llamará la abogada)' : ''}.</div>
  }
  const enviar = (e: React.FormEvent) => {
    e.preventDefault()
    if (telefono.replace(/\D/g, '').length < 7) return setMsj({ tono: 'error', t: 'Escribe un teléfono válido.' })
    iniciar(async () => {
      const r = await pedirLlamada({ telefono, dia, franja, motivo })
      if (r.ok) onListo(`Listo, agendamos tu llamada para el ${fechaLarga(dia)}, en la ${franja.split(' (')[0].toLowerCase()}. Te llamaremos al ${telefono}.`)
      else setMsj(resultado(r, ''))
    })
  }
  return (
    <form onSubmit={enviar} className="space-y-3 text-sm">
      <input value={telefono} onChange={(e) => setTelefono(e.target.value.replace(/[^\d\s+()-]/g, ''))} inputMode="tel" placeholder="Teléfono" aria-label="Teléfono" className={campo} />
      {l.dias.length > 0 && <Calendario valor={dia} onCambio={setDia} habilitado={(d) => diasLlamada.has(d)} desde={l.dias[0]} hasta={l.dias[l.dias.length - 1]} hoy={l.hoy} />}
      <p className="text-xs text-tinta-suave">Elegiste: <b className="text-tinta">{dia ? fechaLarga(dia) : '—'}</b></p>
      <select value={franja} onChange={(e) => setFranja(e.target.value)} aria-label="Franja" className={campo}>{opciones.map((f) => <option key={f}>{f}</option>)}</select>
      <select value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-label="Motivo" className={campo}>
        <optgroup label="Tu trámite (te llama tu analista)">{l.motivos.analista.map((m) => <option key={m}>{m}</option>)}</optgroup>
        {l.motivos.juridica.length > 0 && <optgroup label="Dudas jurídicas (te llama la abogada)">{l.motivos.juridica.map((m) => <option key={m}>{m}</option>)}</optgroup>}
      </select>
      <p className="text-xs text-tinta-tenue">{juridica ? 'Te llamará la abogada que revisa tu escritura.' : 'Te llamará la analista que lleva tu trámite.'}</p>
      <Aviso r={msj} />
      <div className="flex gap-2">
        <Boton type="button" v="texto" onClick={() => onListo()}>Cancelar</Boton>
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

// Hasta un año después de hoy (la API no acepta citas más lejanas)
const unAnio = (hoy: string) => { const [a, m, d] = hoy.split('-'); return `${Number(a) + 1}-${m}-${d}` }

function CitaFirma({ cita, noFirma, hoy, onConfirmar }: { cita: NonNullable<Vista['tramite']['citaFirma']>, noFirma: string[], hoy: string, onConfirmar: (texto: string) => void }) {
  const [fecha, setFecha] = useState(cita.fecha ?? '')
  const [abierto, setAbierto] = useState(false)
  const [msj, setMsj] = useState<Mensaje>(null)
  const [enviando, iniciar] = useTransition()
  const guardar = () => {
    if (!fecha || fecha < hoy) return setMsj({ tono: 'error', t: 'Elige una fecha de hoy en adelante.' })
    if (noFirma.includes(fecha)) return setMsj({ tono: 'error', t: 'Las notarías no atienden domingos ni festivos: elige otra fecha.' })
    iniciar(async () => {
      const r = await guardarCitaFirma(fecha)
      if (r.ok) { setMsj(null); setAbierto(false); onConfirmar(`Listo, registramos tu firma para el ${fechaLarga(fecha)}. Le avisamos a la notaría.`) }
      else setMsj(resultado(r, ''))
    })
  }
  return (
    <div className="mt-4">
      {cita.fecha ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-primario-suave px-4 py-3 text-sm">
          <Icon n="calendar" className="h-5 w-5 text-primario" />
          <span className="flex-1">Irás a firmar el <b>{fechaLarga(cita.fecha)}</b></span>
          <button type="button" onClick={() => setAbierto(true)} className="text-xs font-semibold text-primario underline">Cambiar</button>
        </div>
      ) : (
        <Boton onClick={() => setAbierto(true)} className="w-full sm:w-auto"><Icon n="calendar" />Agendar mi firma</Boton>
      )}
      {cita.anteriores.length > 0 && <p className="mt-1.5 text-xs text-tinta-tenue">Fechas anteriores: {cita.anteriores.map(fechaCorta).join(', ')}.</p>}
      {!abierto && <Aviso r={msj} />}
      <Modal abierto={abierto} onCerrar={() => setAbierto(false)} titulo="¿Cuándo irás a la notaría a firmar?">
        <div className="space-y-3">
          <Calendario valor={fecha} onCambio={setFecha} habilitado={(d) => !noFirma.includes(d)} desde={hoy} hasta={unAnio(hoy)} hoy={hoy} />
          {fecha && esSabado(fecha) && <p className="text-xs text-amber-800">Es sábado: confirma que tu notaría atiende este día.</p>}
          <Aviso r={msj} />
          <div className="flex gap-2">
            <Boton type="button" v="texto" onClick={() => setAbierto(false)}>Cancelar</Boton>
            <Boton onClick={guardar} disabled={enviando || !fecha} className="flex-1">{enviando ? 'Guardando…' : fecha ? `Guardar el ${fechaLarga(fecha)}` : 'Elige la fecha'}</Boton>
          </div>
        </div>
      </Modal>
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
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
        {chat.map((m, i) => <div key={i} className={m.yo ? 'ml-8 rounded-xl rounded-tr-sm bg-primario-suave p-2.5 text-sm' : 'mr-4 rounded-xl rounded-tl-sm bg-fondo p-2.5 text-sm leading-relaxed'}>{m.t}</div>)}
        {pensando && <div className="mr-4 rounded-xl bg-fondo p-2.5 text-sm text-tinta-tenue">…</div>}
        <div ref={fin} />
      </div>
      {rel.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{rel.map((q) => <button key={q} type="button" onClick={() => contestar(q)} className="rounded-full border border-borde px-2.5 py-1 text-left text-xs text-tinta-suave hover:border-primario hover:bg-primario-suave">{q}</button>)}</div>}
      <form onSubmit={(e) => { e.preventDefault(); contestar(entrada) }} className="mt-3 flex gap-2">
        <input value={entrada} onChange={(e) => setEntrada(e.target.value.slice(0, 300))} placeholder="Escribe tu pregunta" aria-label="Pregunta para Nodi" className={cx(campo, 'min-w-0 flex-1')} />
        <Boton type="submit" disabled={pensando} aria-label="Preguntar"><Icon n="send" /></Boton>
      </form>
      <p className="mt-2 text-[11px] text-tinta-tenue">Nodi responde preguntas generales; no ve tu caso. Para revisarlo, pídenos que te llamemos.</p>
    </div>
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

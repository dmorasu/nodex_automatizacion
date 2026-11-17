import sgMail from '@sendgrid/mail'
import { UnrecoverableError } from 'bullmq'
import ActivosNotificaciones from '../../models/activos/notificaciones'
import { colaCorreosActivos } from '../../queues/activosQueues'
import { descargarAdjuntos, type AdjuntoCorreo } from '../emailServices'
import { correoEnsayo, modoEnsayo } from '../../utils/modoEnsayo'
import { ESTADOS_NOTIFICACION } from './constantes'

// =====================================
// CORREOS DE GESTIÓN DE ACTIVOS
// Remitente propio (ACTIVOS_EMAIL_FROM, ej. «Finalizaciones Leasing Inmuebles
// <finalizacionesinmuebles@…>») y sin la copia a la torre de control de los correos de trámites.
// =====================================

sgMail.setApiKey(process.env.SENDGRID_API_KEY!)

export type NuevoCorreoActivos = {
  lineaId: number
  casoId?: number | null
  plantilla?: string | null
  para: string[]
  cc?: string[]
  asunto: string
  cuerpo: string
  adjuntos?: AdjuntoCorreo[]
  creadoPor?: number | null
}

// Guarda el correo y lo encola; a Redis solo va el id. jobId fijo: encolarlo dos veces no lo duplica
export const encolarCorreoActivos = async (correo: NuevoCorreoActivos) => {
  const para = [...new Set(correo.para.map(c => c.trim()).filter(Boolean))]
  if (!para.length) throw new Error('El correo no tiene destinatarios')
  const notificacion = await ActivosNotificaciones.create({
    lineaId: correo.lineaId,
    casoId: correo.casoId ?? null,
    plantilla: correo.plantilla ?? null,
    para,
    cc: [...new Set((correo.cc ?? []).map(c => c.trim()).filter(Boolean))],
    asunto: correo.asunto,
    cuerpo: correo.cuerpo,
    adjuntos: correo.adjuntos ?? [],
    creadoPor: correo.creadoPor ?? null
  })
  await colaCorreosActivos().add('correo', { notificacionId: notificacion.id }, { jobId: `correo-${notificacion.id}` })
  return notificacion
}

// SendGrid acepta hasta 30 MB por correo (contando la codificación); se deja margen
const LIMITE_ADJUNTOS = 25 * 1024 * 1024

// Las plantillas oficiales traen sus imágenes como data: URI, que Gmail y Outlook no muestran. Se
// envían como adjuntos en línea (cid:) y el HTML las referencia: el correo se ve igual que el original
export const imagenesEnLinea = (htmlOriginal: string) => {
  const enLinea: { content: string, filename: string, type: string, disposition: 'inline', contentId: string }[] = []
  const vistas = new Map<string, string>()
  const html = htmlOriginal.replace(/data:(image\/(?:png|jpe?g|gif));base64,([A-Za-z0-9+/=\s]+)/g, (_t, tipo: string, datos: string) => {
    const limpio = datos.replace(/\s/g, '')
    let cid = vistas.get(limpio)
    if (!cid) {
      cid = `img${enLinea.length + 1}`
      vistas.set(limpio, cid)
      enLinea.push({ content: limpio, filename: `${cid}.${tipo.split('/')[1].replace('jpeg', 'jpg')}`, type: tipo, disposition: 'inline', contentId: cid })
    }
    return `cid:${cid}`
  })
  return { html, enLinea }
}

// SendGrid responde 4xx cuando el correo nunca saldrá (dirección inválida, remitente sin verificar):
// no vale la pena reintentar. 429 (límite) y 5xx sí
const esErrorDefinitivo = (error: any) => {
  const status = Number(error?.code ?? error?.response?.statusCode)
  return status >= 400 && status < 500 && status !== 429
}

// Lo llama el worker. Devuelve el estado con que debe quedar la notificación
export const enviarNotificacionActivos = async (notificacion: ActivosNotificaciones) => {
  const remitente = process.env.ACTIVOS_EMAIL_FROM?.trim()
  if (!remitente) throw new UnrecoverableError('Falta ACTIVOS_EMAIL_FROM en el .env (remitente de Gestión de Activos)')

  let para = notificacion.para
  let cc: string[] | undefined = notificacion.cc.length ? notificacion.cc : undefined
  let asunto = notificacion.asunto

  // Modo ensayo: todo va solo al correo de pruebas, sin copias; sin él no sale nada (queda constancia)
  if (modoEnsayo()) {
    const destino = correoEnsayo()
    if (!destino) return { estado: ESTADOS_NOTIFICACION.NO_ENVIADO_ENSAYO, sendgridId: null }
    asunto = `[ENSAYO · para ${para.join(', ')}] ${asunto}`
    para = [destino]
    cc = undefined
  }

  // Adjuntos: si uno no se puede obtener, el correo falla (y se reintenta) en vez de salir sin él
  const deAzure = notificacion.adjuntos.filter((x): x is AdjuntoCorreo => !('formato' in x))
  const formatos = notificacion.adjuntos.filter((x): x is { formato: string } => 'formato' in x)
  const attachments = [...(await descargarAdjuntos(deAzure)) ?? []]
  for (const f of formatos) {
    // Formatos del banco: se generan con los datos del caso al enviar (solo Inmuebles los usa)
    const { generarFormatoCorreo } = require('./inmuebles/formatosCorreo') as typeof import('./inmuebles/formatosCorreo')
    const generado = await generarFormatoCorreo(f.formato, notificacion.casoId)
    attachments.push({ content: generado.contenido.toString('base64'), filename: f.formato, type: generado.tipo, disposition: 'attachment' })
  }
  const { html, enLinea } = imagenesEnLinea(notificacion.cuerpo)
  const peso = [...attachments, ...enLinea].reduce((s, x) => s + Math.ceil(x.content.length * 3 / 4), 0)
  if (peso > LIMITE_ADJUNTOS) throw new UnrecoverableError(`Los adjuntos pesan ${Math.ceil(peso / 1024 / 1024)} MB: el máximo por correo es ${LIMITE_ADJUNTOS / 1024 / 1024} MB`)

  try {
    const [respuesta] = await sgMail.send({
      to: para, cc, from: remitente, subject: asunto, html, attachments: [...attachments, ...enLinea],
      // Vuelven en los eventos del webhook: así el rebote se cruza con esta notificación (rebotes.ts)
      customArgs: { activosNotificacionId: String(notificacion.id) }
    })
    const sendgridId = String(respuesta?.headers?.['x-message-id'] ?? '') || null
    return { estado: ESTADOS_NOTIFICACION.ENVIADO, sendgridId }
  } catch (error: any) {
    const detalle = error?.response?.body?.errors?.map((e: any) => e.message).join('; ') || error?.message || String(error)
    if (esErrorDefinitivo(error)) throw new UnrecoverableError(detalle)
    throw new Error(detalle)
  }
}

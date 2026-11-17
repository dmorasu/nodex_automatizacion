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

  try {
    const attachments = await descargarAdjuntos(notificacion.adjuntos)
    const [respuesta] = await sgMail.send({ to: para, cc, from: remitente, subject: asunto, html: notificacion.cuerpo, attachments })
    const sendgridId = String(respuesta?.headers?.['x-message-id'] ?? '') || null
    return { estado: ESTADOS_NOTIFICACION.ENVIADO, sendgridId }
  } catch (error: any) {
    const detalle = error?.response?.body?.errors?.map((e: any) => e.message).join('; ') || error?.message || String(error)
    if (esErrorDefinitivo(error)) throw new UnrecoverableError(detalle)
    throw new Error(detalle)
  }
}

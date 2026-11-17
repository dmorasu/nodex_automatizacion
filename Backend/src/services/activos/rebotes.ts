import crypto from 'crypto'
import type { Request, Response } from 'express'
import ActivosNotificaciones from '../../models/activos/notificaciones'
import ActivosCasos from '../../models/activos/casos'
import { ESTADOS_NOTIFICACION } from './constantes'

// =====================================
// REBOTES DE LOS CORREOS DE GESTIÓN DE ACTIVOS (etapa 3)
// SendGrid avisa por su Event Webhook (POST /api/activos-eventos/sendgrid, sin sesión: lo llama
// SendGrid). Solo se aceptan eventos FIRMADOS: SendGrid firma cada envío con ECDSA y aquí se verifica
// con su llave pública (SENDGRID_WEBHOOK_LLAVE_PUBLICA, la que muestra SendGrid al activar «Signed
// Event Webhook»). Sin la llave el endpoint responde 503 y no procesa nada: un tercero no puede
// marcar correos como rebotados.
// Cada correo sale con customArgs.activosNotificacionId; los eventos de otros correos de Nodex
// (trámites, gastos) llegan sin ese dato y se ignoran.
// Rebote (bounce, blocked) o descartado (dropped) → la notificación queda REBOTADO y el caso recibe
// la nota «Correo electrónico rebotado» (gestión de la plataforma, como pide el manual técnico).
// =====================================

const ENCABEZADO_FIRMA = 'x-twilio-email-event-webhook-signature'
const ENCABEZADO_HORA = 'x-twilio-email-event-webhook-timestamp'

const llavePublica = () => {
  const base64 = process.env.SENDGRID_WEBHOOK_LLAVE_PUBLICA?.trim()
  if (!base64) return null
  return crypto.createPublicKey({ key: Buffer.from(base64, 'base64'), format: 'der', type: 'spki' })
}

export const firmaValida = (cuerpo: Buffer, firma: string, hora: string, llave: crypto.KeyObject) => {
  try {
    return crypto.verify('sha256', Buffer.concat([Buffer.from(hora), cuerpo]), llave, Buffer.from(firma, 'base64'))
  } catch {
    return false
  }
}

type Evento = { event?: string, email?: string, reason?: string, response?: string, type?: string, sg_message_id?: string, activosNotificacionId?: string }

const EVENTOS_REBOTE = ['bounce', 'dropped', 'blocked']

// Registra el rebote. Idempotente: SendGrid puede repetir un evento
export const procesarRebote = async (e: Evento) => {
  const id = Number(e.activosNotificacionId)
  if (!id || !EVENTOS_REBOTE.includes(e.event ?? '')) return false
  const n = await ActivosNotificaciones.findByPk(id)
  if (!n) return false
  const correo = (e.email ?? '').trim().toLowerCase().slice(0, 200)
  const motivo = (e.reason || e.response || e.type || e.event || '').toString().replace(/\s+/g, ' ').trim().slice(0, 300)
  const yaAnotado = n.estado === ESTADOS_NOTIFICACION.REBOTADO && (n.error ?? '').toLowerCase().includes(correo)
  if (yaAnotado) return false
  const detalle = `${correo}${motivo ? `: ${motivo}` : ''}`
  await n.update({ estado: ESTADOS_NOTIFICACION.REBOTADO, error: [n.estado === ESTADOS_NOTIFICACION.REBOTADO ? n.error : null, detalle].filter(Boolean).join(' · ').slice(0, 2000) })

  if (n.casoId) {
    const caso = await ActivosCasos.findByPk(n.casoId, { attributes: ['codigo'] })
    if (caso) {
      const { notaDelSistema } = require('./inmuebles/recordatorios') as typeof import('./inmuebles/recordatorios')
      await notaDelSistema(caso.codigo, `Correo electrónico rebotado (${n.plantilla ?? 'aviso'}): ${detalle}. Revisa el correo del destinatario y actualízalo en el caso.`)
    }
  }
  return true
}

// El cuerpo llega crudo (express.raw): la firma se calcula sobre los bytes exactos
export const webhookSendgridActivos = async (req: Request, res: Response) => {
  const llave = llavePublica()
  if (!llave) return res.status(503).json({ error: 'Webhook sin llave pública configurada' })
  const firma = req.header(ENCABEZADO_FIRMA) ?? ''
  const hora = req.header(ENCABEZADO_HORA) ?? ''
  const cuerpo = Buffer.isBuffer(req.body) ? req.body : Buffer.from('')
  // Eventos de más de 10 minutos atrás se rechazan (repetición de una petición capturada)
  const vieja = Math.abs(Date.now() / 1000 - Number(hora)) > 600
  if (!firma || !hora || vieja || !firmaValida(cuerpo, firma, hora, llave)) return res.status(403).json({ error: 'Firma no válida' })

  let eventos: Evento[]
  try {
    eventos = JSON.parse(cuerpo.toString('utf8'))
    if (!Array.isArray(eventos)) throw new Error('no es una lista')
  } catch {
    return res.status(400).json({ error: 'Cuerpo no válido' })
  }
  let rebotes = 0
  for (const e of eventos.slice(0, 1000)) {
    try {
      if (await procesarRebote(e)) rebotes++
    } catch (error) {
      // Un evento que falla no detiene los demás; SendGrid no reintenta si respondemos 200
      console.error('❌ Gestión de Activos: no se pudo registrar el rebote', e.activosNotificacionId, error)
    }
  }
  res.json({ recibidos: eventos.length, rebotes })
}

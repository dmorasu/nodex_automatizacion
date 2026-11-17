import 'dotenv/config'
import '../config/db'

import colors from 'colors'
import { Worker, type Job } from 'bullmq'
import { connection } from '../config/redis'
import ActivosNotificaciones from '../models/activos/notificaciones'
import { COLA_CORREOS_ACTIVOS, COLA_PROGRAMADOR_ACTIVOS, ESTADOS_NOTIFICACION, moduloActivosEncendido } from '../services/activos/constantes'
import { enviarNotificacionActivos } from '../services/activos/correos'
import { ejecutarTareaProgramada, programarTareasActivos } from '../services/activos/programador'
import { sincronizarInmuebles } from '../services/activos/inmuebles/configuracion'

// =====================================
// WORKER DE GESTIÓN DE ACTIVOS (PM2: nodex-worker-activos)
// Correos de la cola «activos-correos» y tareas programadas del módulo. El worker de siempre
// (notificacionesWorker, cola «notifications») no se toca.
// Desarrollo: npx ts-node src/workers/activosWorker.ts (con REDIS_DB propio de la carpeta)
// =====================================

if (!moduloActivosEncendido()) {
  // No se registra en PM2 mientras el módulo esté apagado; si se arranca igual, termina sin hacer nada
  console.log(colors.yellow.bold('Gestión de Activos apagado (MODULO_ACTIVOS no es «si»): el worker no arranca'))
  process.exit(0)
}

// Correos por segundo hacia SendGrid (cientos de recordatorios en una mañana no lo saturan)
const correosPorSegundo = Number(process.env.ACTIVOS_CORREOS_POR_SEGUNDO) || 5

const procesarCorreo = async (job: Job<{ notificacionId: number }>) => {
  await sincronizarInmuebles()
  const notificacion = await ActivosNotificaciones.findByPk(job.data.notificacionId)
  if (!notificacion) return { omitido: 'la notificación no existe' }
  // Un reintento después de un envío que sí salió no lo repite
  if (notificacion.estado === ESTADOS_NOTIFICACION.ENVIADO) return { omitido: 'ya enviado' }

  await notificacion.update({ intentos: notificacion.intentos + 1 })
  try {
    const { estado, sendgridId } = await enviarNotificacionActivos(notificacion)
    await notificacion.update({ estado, sendgridId, error: null, enviadoEn: estado === ESTADOS_NOTIFICACION.ENVIADO ? new Date() : null })
    return { estado }
  } catch (error) {
    // Queda el último error; el estado pasa a ERROR solo cuando ya no hay más reintentos (evento failed)
    await notificacion.update({ error: error instanceof Error ? error.message : String(error) })
    throw error
  }
}

const correos = new Worker(COLA_CORREOS_ACTIVOS, procesarCorreo, {
  connection,
  concurrency: 2,
  limiter: { max: correosPorSegundo, duration: 1000 }
})

correos.on('failed', async (job, error) => {
  if (!job) return
  const sinMasIntentos = error?.name === 'UnrecoverableError' || job.attemptsMade >= (job.opts.attempts ?? 1)
  console.error(`❌ Correo de Gestión de Activos ${job.data.notificacionId} (intento ${job.attemptsMade}): ${error?.message}`)
  if (sinMasIntentos) {
    await ActivosNotificaciones.update({ estado: ESTADOS_NOTIFICACION.ERROR }, { where: { id: job.data.notificacionId } })
      .catch(e => console.error('No se pudo marcar el correo con error', e))
  }
})

const programador = new Worker(COLA_PROGRAMADOR_ACTIVOS, async job => {
  const resultado = await ejecutarTareaProgramada(job.name)
  console.log(`⏰ Gestión de Activos · ${job.name}:`, resultado)
  return resultado
}, { connection, concurrency: 1 })

programador.on('failed', (job, error) => {
  console.error(`❌ Tarea programada de Gestión de Activos ${job?.name}: ${error?.message}`)
})

// Las reglas de Inmuebles (recordatorios, formatos de los correos) necesitan los catálogos y la
// configuración en memoria, como la API; antes de cada tarea se sincronizan los cambios nuevos
sincronizarInmuebles()
  .then(() => programarTareasActivos())
  .then(() => console.log(colors.magenta.bold(`🏢 Worker de Gestión de Activos listo (máx. ${correosPorSegundo} correos por segundo)`)))
  .catch(error => {
    // Sin programación los correos igual salen; se avisa claro para corregirlo
    console.error(colors.red.bold('❌ Gestión de Activos: no se pudieron programar las tareas'), error)
  })

// Cierre ordenado (PM2 manda SIGINT al reiniciar): termina el trabajo en curso antes de salir
const cerrar = async () => {
  await Promise.allSettled([correos.close(), programador.close()])
  process.exit(0)
}
process.on('SIGINT', cerrar)
process.on('SIGTERM', cerrar)

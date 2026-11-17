import { Queue } from 'bullmq'
import { connection } from '../config/redis'
import { COLA_CORREOS_ACTIVOS, COLA_PROGRAMADOR_ACTIVOS } from '../services/activos/constantes'

// Colas de Gestión de Activos, aparte de «notifications»: cientos de recordatorios en una mañana
// nunca retrasan un aviso de pago o de trámite. Se crean al primer uso, así con el módulo apagado
// no existen. REDIS_DB separa los entornos que comparten Redis (ver config/redis)

let correos: Queue | null = null
let programador: Queue | null = null

// Reintentos con espera creciente (1, 2, 4, 8 min) ante fallas pasajeras de SendGrid o de Azure
export const colaCorreosActivos = () => {
  correos ??= new Queue(COLA_CORREOS_ACTIVOS, {
    connection,
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: 'exponential', delay: 60_000 },
      removeOnComplete: 1000,
      removeOnFail: 5000
    }
  })
  return correos
}

// Tareas por horario (job schedulers de BullMQ): viven en Redis, no en memoria, así un reinicio
// o dos procesos no duplican ni pierden la programación
export const colaProgramadorActivos = () => {
  programador ??= new Queue(COLA_PROGRAMADOR_ACTIVOS, {
    connection,
    defaultJobOptions: { attempts: 2, backoff: { type: 'fixed', delay: 5 * 60_000 }, removeOnComplete: 100, removeOnFail: 500 }
  })
  return programador
}

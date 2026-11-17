import { colaProgramadorActivos } from '../../queues/activosQueues'
import { modoEnsayo } from '../../utils/modoEnsayo'
import { esDiaHabil } from '../../utils/diasHabiles'
import { hoyEnColombia } from './fechas'

// =====================================
// TAREAS PROGRAMADAS DE GESTIÓN DE ACTIVOS
// Job schedulers de BullMQ: la programación vive en Redis (no en memoria como node-cron), así un
// reinicio no la pierde y dos procesos no la duplican. Corren en el worker del módulo.
// =====================================

const ZONA = 'America/Bogota'

// Hora por defecto: 7:00 a. m. de lunes a viernes (los festivos se saltan al ejecutar)
const TAREAS = [
  { id: 'activos-recordatorios', nombre: 'recordatorios', patron: () => process.env.ACTIVOS_CRON_RECORDATORIOS?.trim() || '0 7 * * 1-5' }
]

// En modo ensayo (copia de la base con correos reales) no se programan: se quitan si venían de antes,
// igual que los WhatsApp automáticos de Trámites
export const programarTareasActivos = async () => {
  const cola = colaProgramadorActivos()
  if (modoEnsayo()) {
    for (const tarea of TAREAS) await cola.removeJobScheduler(tarea.id)
    console.log('🧪 MODO ENSAYO: recordatorios de Gestión de Activos NO programados')
    return
  }
  for (const tarea of TAREAS) {
    await cola.upsertJobScheduler(tarea.id, { pattern: tarea.patron(), tz: ZONA }, { name: tarea.nombre, data: {} })
    console.log(`⏰ Gestión de Activos: ${tarea.nombre} programado (${tarea.patron()}, hora de Colombia)`)
  }
}

// Recordatorios por línea (hoy solo Inmuebles: P2, P4, P6, PNS y P8.1, ver inmuebles/recordatorios.ts).
// Los festivos se saltan aquí. De paso, los correos que quedaron en la base sin llegar a Redis
const ejecutarRecordatorios = async () => {
  const hoy = hoyEnColombia()
  const { reencolarPendientes } = require('./inmuebles/envios') as typeof import('./inmuebles/envios')
  const reencolados = await reencolarPendientes()
  if (!esDiaHabil(hoy)) return { hoy, omitido: 'no es día hábil', reencolados }
  const { ejecutarRecordatoriosInmuebles } = require('./inmuebles/recordatorios') as typeof import('./inmuebles/recordatorios')
  return { hoy, reencolados, inmuebles: await ejecutarRecordatoriosInmuebles(hoy) }
}

export const ejecutarTareaProgramada = async (nombre: string) => {
  if (nombre === 'recordatorios') return ejecutarRecordatorios()
  throw new Error(`Tarea programada desconocida: ${nombre}`)
}

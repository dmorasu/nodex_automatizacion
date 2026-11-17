import { QueryTypes } from 'sequelize'
import { db } from '../../../config/db'
import { ErrorGastos } from '../../gastos/errores'
import { ahora, diasHabiles } from './lib/dominio/calendario'
import { proximaGestion, requiereSeguimiento } from './lib/dominio/indicadores'
import { DIAS_REITERACION, PLANTILLAS, type IdPlantilla } from './lib/dominio/notificaciones'
import type { Caso } from './lib/dominio/tipos'
import { ejecutar } from './ejecutar'
import { hermanosDe } from './reductor'
import { armarNotificacion } from './entrada'
import { lineaInmuebles } from './actividades'
import { leerCasosPorId } from './persistencia'
import { sincronizarInmuebles } from './configuracion'

// =====================================
// RECORDATORIOS AUTOMÁTICOS DE INMUEBLES (etapa 3)
// En el prototipo los recordatorios «se proponen dentro de la gestión y la persona los confirma»; el
// manual técnico pide que en la app real los lance un proceso programado (decisión del negocio:
// «cuando se arme la app real debe ser real»). Tabla del manual:
//   Segundo contacto, Contacto no efectivo, Ilocalizado, Contacto efectivo → P2 cada 5 días hábiles
//   Seguimiento entrega minuta → PNS a la notaría cada 3 días hábiles
//   Documentos incompletos → P4 cada 5 días hábiles
//   Seguimiento firma del locatario → P6, reiteración cada 5 días hábiles
//   Seguimiento registro EP → P8.1 desde 20 días hábiles en registro (luego cada 5)
// «Debe correr en días hábiles, leer proximaGestion y respetar plazoAmpliado»: solo sale cuando la
// próxima gestión del caso ya llegó (proximaGestion de las reglas ya respeta el plazo que pidió el
// locatario y la llamada agendada) y pasaron los días desde el último envío de esa plantilla en la
// actividad (o desde que entró a ella). El correo lo arma armarNotificacion, igual que si lo enviara
// la analista, y queda como gestión automática del sistema: se ve en la trazabilidad y no cuenta
// como seguimiento de la analista (su cola no cambia).
// =====================================

type Regla = { actividades: string[], plantilla: IdPlantilla, cada: number, primeroA?: number }
const reglas = (): Regla[] => [
  { actividades: ['segundo-contacto', 'contacto-no-efectivo', 'ilocalizado', 'contacto-ok'], plantilla: 'P2', cada: 5 },
  { actividades: ['seguimiento-entrega-minuta'], plantilla: 'PNS', cada: DIAS_REITERACION['seguimiento-entrega-minuta'] ?? 3 },
  { actividades: ['docs-incompletos'], plantilla: 'P4', cada: 5 },
  { actividades: ['firma-locatario'], plantilla: 'P6', cada: DIAS_REITERACION['firma-locatario'] ?? 5 },
  { actividades: ['registro-ep'], plantilla: 'P8.1', cada: 5, primeroA: 20 }
]

// Nota de la plataforma en el caso (rebote de un correo, por ejemplo)
export const notaDelSistema = (codigo: string, comentario: string, interno = true) =>
  ejecutar({ t: 'sistema', codigo, comentario, fechaHora: ahora(), interno })

class SinCorreo extends Error {}

// ¿Le toca recordatorio hoy? Devuelve la plantilla o null
export const recordatorioPendiente = (c: Caso, hoyIso: string): IdPlantilla | null => {
  if (c.estado !== 'EN TRÁMITE' || !requiereSeguimiento(c)) return null
  const regla = reglas().find(r => r.actividades.includes(c.actividadId))
  if (!regla) return null
  const prox = proximaGestion(c)
  if (!prox || prox > hoyIso) return null
  const tramo = [...c.historial].reverse().find(t => t.actividadId === c.actividadId && !t.salida)
  const entrada = tramo?.entrada ?? c.fechaAsignacion
  const envios = c.gestiones
    .filter(g => g.notificacion?.plantilla === regla.plantilla && (g.fechaReal ?? g.fecha.slice(0, 10)) >= entrada)
    .map(g => g.fechaReal ?? g.fecha.slice(0, 10)).sort()
  const ultimo = envios.at(-1)
  const espera = ultimo ? regla.cada : (regla.primeroA ?? regla.cada)
  return diasHabiles(ultimo ?? entrada, hoyIso) >= espera ? regla.plantilla : null
}

const LOTE = 300

export const ejecutarRecordatoriosInmuebles = async (hoyIso: string) => {
  await sincronizarInmuebles()
  const linea = await lineaInmuebles()
  if (linea.estado !== 'ACTIVA') return { omitido: 'línea no activa' }
  const actividades = [...new Set(reglas().flatMap(r => r.actividades))]
  const ids = (await db.query<{ id: number }>(`
    SELECT c.id FROM activos_casos c JOIN activos_actividades a ON a.id = c.actividad_id
    WHERE c.linea_id = :lineaId AND c.estado = 'EN TRÁMITE' AND a.codigo IN (:actividades) ORDER BY c.id`,
  { replacements: { lineaId: linea.id, actividades }, type: QueryTypes.SELECT })).map(x => x.id)

  const resultado = { revisados: ids.length, enviados: 0, sinCorreo: 0, errores: 0 }
  for (let i = 0; i < ids.length; i += LOTE) {
    for (const caso of await leerCasosPorId(ids.slice(i, i + LOTE))) {
      const plantilla = recordatorioPendiente(caso, hoyIso)
      if (!plantilla) continue
      try {
        await ejecutar({ t: 'sistema', codigo: caso.codigo, comentario: '', fechaHora: ahora() }, undefined, (op, casos, mundo) => {
          // Se vuelve a revisar con el caso leído dentro del candado (otra acción pudo enviarlo ya)
          const actual = casos.find(c => c.codigo === caso.codigo)
          if (!actual || recordatorioPendiente(actual, hoyIso) !== plantilla) throw new ErrorGastos('ya no aplica')
          const notificacion = armarNotificacion({ plantilla }, actual, hermanosDe(mundo, actual.codigo), mundo.usuarios)
          if (!notificacion) throw new SinCorreo()
          if (op.t === 'sistema') {
            op.comentario = `Recordatorio automático: ${PLANTILLAS[plantilla].nombre} (${plantilla}).`
            op.notificacion = notificacion
          }
        })
        resultado.enviados++
      } catch (error) {
        if (error instanceof SinCorreo) resultado.sinCorreo++
        else if (!(error instanceof ErrorGastos && error.message === 'ya no aplica')) {
          resultado.errores++
          console.error(`❌ Recordatorio de ${caso.codigo}:`, error instanceof Error ? error.message : error)
        }
      }
    }
  }
  return resultado
}

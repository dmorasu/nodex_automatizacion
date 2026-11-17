import type { Transaction } from 'sequelize'
import ActivosActividades from '../../../models/activos/actividades'
import ActivosLineas from '../../../models/activos/lineas'
import { ACT, ACTIVIDADES, GUIA, SIGUIENTES, etapaBizagi } from './lib/dominio/actividades'
import { PLANTILLA_AL_ENTRAR } from './lib/dominio/notificaciones'
import { esElegible } from './lib/dominio/asignacion'
import { EQUIPO_NOMBRE } from './lib/datos/catalogos'
import { EQUIPOS_POR_LINEA } from '../constantes'

// =====================================
// ACTIVIDADES DE FINALIZACIONES LEASING INMUEBLES
// La definición vive en las reglas (lib/dominio/actividades.ts) y los cambios que haga la
// coordinación se aplican sobre ella en memoria, como en el prototipo. activos_actividades es el
// reflejo de lo vigente: sirve para consultar y reportar con SQL y para enlazar casos, tramos y
// gestiones por id. Se sincroniza al arrancar (y después de cada cambio de configuración).
// =====================================

export const CODIGO_LINEA_INMUEBLES = 'FINALIZACIONES_LEASING_INMUEBLES'

// Equipos de Inmuebles: el código es el `grupo` de las reglas; el nombre, el que se muestra
export const EQUIPOS_INMUEBLES = EQUIPO_NOMBRE
export const CODIGOS_EQUIPO_INMUEBLES = Object.keys(EQUIPO_NOMBRE)

export const lineaInmuebles = async (transaction?: Transaction) => {
  const linea = await ActivosLineas.findOne({ where: { codigo: CODIGO_LINEA_INMUEBLES }, transaction })
  if (!linea) throw new Error(`No existe la línea ${CODIGO_LINEA_INMUEBLES}`)
  return linea
}

// Inserta las que faltan y actualiza las existentes para que coincidan con las reglas. Las retiradas
// (ya no están en ACTIVIDADES) quedan inactivas, no se borran: hay casos y gestiones que las nombran
export const sincronizarActividadesInmuebles = async (transaction?: Transaction) => {
  // La lista fija de equipos (constantes, sin cargar las reglas) debe ser la de las reglas
  if (JSON.stringify(EQUIPOS_POR_LINEA[CODIGO_LINEA_INMUEBLES]) !== JSON.stringify(EQUIPO_NOMBRE)) {
    throw new Error('EQUIPOS_POR_LINEA de Inmuebles no coincide con EQUIPO_NOMBRE de sus reglas')
  }
  const linea = await lineaInmuebles(transaction)
  const vigentes = new Set(ACTIVIDADES.map(a => a.id))
  const existentes = await ActivosActividades.findAll({ where: { lineaId: linea.id }, transaction })
  const porCodigo = new Map(existentes.map(a => [a.codigo, a]))
  let creadas = 0
  let actualizadas = 0

  for (const a of Object.values(ACT)) {
    const datos = {
      lineaId: linea.id,
      codigo: a.id,
      orden: a.orden,
      nombre: a.nombre,
      etapa: a.etapa,
      actividadBanco: a.actividadBanco || etapaBizagi(a.id),
      responsable: a.responsable,
      equipo: a.grupo,
      seguimientoDias: a.seguimiento,
      ansDias: a.ansDias,
      hitosAlEntrar: a.hitosAlEntrar,
      hitosAlSalir: a.hitosAlSalir,
      pasoPortal: a.pasoPortal,
      plantillaAlEntrar: PLANTILLA_AL_ENTRAR[a.id] ?? null,
      entraAlReparto: esElegible('EN TRÁMITE', a.id),
      habilita: a.habilita ?? [],
      siguientes: SIGUIENTES[a.id] ?? [],
      guia: GUIA[a.id] ?? null,
      activa: vigentes.has(a.id)
    }
    const fila = porCodigo.get(a.id)
    if (!fila) {
      await ActivosActividades.create(datos, { transaction })
      creadas++
      continue
    }
    fila.set(datos)
    if (fila.changed()) {
      await fila.save({ transaction })
      actualizadas++
    }
  }

  // Actividades en la base que ya no existen en las reglas (borradas desde configuración)
  for (const fila of existentes) {
    if (!ACT[fila.codigo] && fila.activa) {
      await fila.update({ activa: false }, { transaction })
      actualizadas++
    }
  }
  return { creadas, actualizadas, total: Object.keys(ACT).length }
}

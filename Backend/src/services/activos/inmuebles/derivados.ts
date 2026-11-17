import { Op as Sq, type Transaction } from 'sequelize'
import ActivosCasos from '../../../models/activos/casos'
import { alertaActualizacion, alertaContacto, diasEstacionado, diasSinGestion, proximaGestion, resumenANS, tiemposActor } from './lib/dominio/indicadores'
import { hoy } from './lib/dominio/calendario'
import type { Caso } from './lib/dominio/tipos'
import { leerCasosPorId } from './persistencia'

// =====================================
// INDICADORES DE CADA CASO (los «derivados» del prototipo)
// El prototipo los calcula en el navegador para todos los casos en cada cambio. Aquí se calculan con
// las mismas funciones y se guardan en activos_casos.derivados con su fecha: al guardar el caso y,
// como dependen del día (vencido, días sin gestión, ANS), se recalculan los de un día anterior al
// consultarlos. Así las listas no abren cada caso completo.
// El pronóstico (motor predictivo) aprende de todos los casos: va en otro cálculo (tableros).
// =====================================

export type Derivados = {
  alerta: string
  alertaContacto: string
  proxima: string | null
  diasSinGestion: number
  estacionado: number
  tiempos: ReturnType<typeof tiemposActor>
  ans: ReturnType<typeof resumenANS>
}

export const calcularDerivados = (c: Caso, hoyIso = hoy()): Derivados => ({
  alerta: alertaActualizacion(c, hoyIso),
  alertaContacto: alertaContacto(c, hoyIso),
  proxima: proximaGestion(c),
  diasSinGestion: diasSinGestion(c, hoyIso),
  estacionado: diasEstacionado(c, hoyIso),
  tiempos: tiemposActor(c, hoyIso),
  ans: resumenANS(c, hoyIso)
})

// Recalcula los de los casos dados que no sean de hoy, en tandas (cada uno se lee completo)
export const refrescarDerivados = async (ids: number[], transaction?: Transaction) => {
  const hoyIso = hoy()
  const viejos = await ActivosCasos.findAll({
    where: { id: { [Sq.in]: ids }, [Sq.or]: [{ derivadosFecha: null }, { derivadosFecha: { [Sq.ne]: hoyIso } }] },
    attributes: ['id'], transaction
  })
  const TANDA = 200
  for (let i = 0; i < viejos.length; i += TANDA) {
    const tanda = viejos.slice(i, i + TANDA).map(v => v.id)
    const casos = await leerCasosPorId(tanda, transaction)
    const filas = await ActivosCasos.findAll({ where: { id: { [Sq.in]: tanda } }, attributes: ['id', 'codigo'], transaction })
    for (const c of casos) {
      const fila = filas.find(f => f.codigo === c.codigo)
      if (fila) await ActivosCasos.update({ derivados: calcularDerivados(c, hoyIso), derivadosFecha: hoyIso }, { where: { id: fila.id }, transaction, silent: true })
    }
  }
  return viejos.length
}

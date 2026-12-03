import { db } from '../../config/db'
import SolicitudesGasto from '../../models/gastos/solicitudesGasto'
import Reintegros from '../../models/gastos/reintegros'
import { estadosReintegro } from './reintegros'
import { codigoEstadoGasto, registrarTrazabilidad } from './estadosGasto'
import { ESTADOS_GASTO, ESTADOS_REINTEGRO } from './constantes'
import { ErrorGastos } from './errores'
import { formatoMoneda } from './formato'

const aCentavos = (valor: number | string | null | undefined) => Math.round(Number(valor ?? 0) * 100)

// Pedido del usuario (2026-12-02): hay gastos que se pagan pero el trámite no se hace (por algún
// motivo) y el trámite se finaliza igual; Legalización no tiene cómo saber que debe pedirle el
// dinero al tramitador. Quien gestiona el trámite en Nodex Trámites lo solicita en el gasto: queda un
// reintegro pendiente (como el de la diferencia con la factura) que Legalización cobra y marca
// recibido por el camino de siempre (boleta del tramitador o "Marcar reintegrado").
// Solo gastos pagados sin factura (estado Pagado; los de caja menor tienen su propio cuadre) y un
// solo reintegro solicitado a la vez. El valor va hasta lo pagado menos lo ya pedido o devuelto.
export const solicitarReintegroDesdeTramite = (
  datos: { tramiteId: number, gastoId: number, valor: number, motivo: string },
  usuarioId: number
) =>
  db.transaction(async transaction => {
    const gasto = await SolicitudesGasto.findByPk(datos.gastoId, { transaction, lock: transaction.LOCK.UPDATE })
    if (!gasto || gasto.solicitudTramiteId !== datos.tramiteId) throw new ErrorGastos('El gasto no es de este trámite', 404)

    const estado = await codigoEstadoGasto(gasto.estadoId)
    if (estado !== ESTADOS_GASTO.PAGADO) {
      throw new ErrorGastos(`${gasto.codigo}: solo se solicita el reintegro de un gasto pagado y aún sin factura`)
    }

    const motivo = String(datos.motivo ?? '').trim()
    if (!motivo) throw new ErrorGastos('Escriba el motivo del reintegro')

    const reintegros = await Reintegros.findAll({ where: { solicitudGastoId: gasto.id }, transaction })
    const idPendiente = await estadosReintegro.id(ESTADOS_REINTEGRO.PENDIENTE)
    if (reintegros.some(r => r.solicitadoEnTramite && r.estadoId === idPendiente)) {
      throw new ErrorGastos(`${gasto.codigo} ya tiene un reintegro solicitado pendiente`)
    }

    const disponibleC = aCentavos(gasto.valorRealmentePagado) - reintegros.reduce((suma, r) => suma + aCentavos(r.valorReintegro), 0)
    const valorC = aCentavos(datos.valor)
    if (!(valorC > 0)) throw new ErrorGastos('El valor del reintegro debe ser mayor a cero')
    if (valorC > disponibleC) {
      throw new ErrorGastos(`El reintegro no puede superar ${formatoMoneda(Math.max(disponibleC, 0) / 100)} (lo pagado menos los reintegros que ya tiene)`)
    }

    const reintegro = await Reintegros.create({
      solicitudGastoId: gasto.id,
      estadoId: idPendiente,
      valorReintegro: String(valorC / 100),
      registradoPor: usuarioId,
      observacion: `Solicitado desde el trámite #${datos.tramiteId}: ${motivo}`,
      solicitadoEnTramite: true
    }, { transaction })

    // Queda en el historial del gasto sin cambiar su estado
    await registrarTrazabilidad({
      solicitudGastoId: gasto.id,
      estadoAnteriorId: gasto.estadoId,
      estadoNuevoId: gasto.estadoId,
      usuarioId,
      observacion: `Reintegro solicitado desde el trámite por ${formatoMoneda(valorC / 100)}: ${motivo}`
    }, transaction)

    return { reintegroId: reintegro.id, gastoId: gasto.id, codigo: gasto.codigo }
  })

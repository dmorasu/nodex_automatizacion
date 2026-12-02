import { Table, Column, DataType, Model, AllowNull, ForeignKey, BelongsTo } from 'sequelize-typescript'
import Usuarios from '../usuarios'
import SolicitudesGasto from './solicitudesGasto'
import EstadosReintegro from './estadosReintegro'

// Sobrante que el tramitador devuelve (ej: se le giraron 200.000 y el trámite costó 190.000).
// Al marcarlo reintegrado, el valor vuelve a la bolsa del gasto.
@Table({
  tableName: 'gastos_reintegros',
  underscored: true
})
class Reintegros extends Model {

  @ForeignKey(() => SolicitudesGasto)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER })
  declare solicitudGastoId: number

  @BelongsTo(() => SolicitudesGasto)
  declare solicitudGasto: SolicitudesGasto

  @ForeignKey(() => EstadosReintegro)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER })
  declare estadoId: number

  @BelongsTo(() => EstadosReintegro)
  declare estado: EstadosReintegro

  @AllowNull(false)
  @Column({ type: DataType.DECIMAL(15, 2) })
  declare valorReintegro: string

  @Column({ type: DataType.DATEONLY })
  declare fechaReintegro: string

  @AllowNull(false)
  @Column({ type: DataType.INTEGER })
  declare registradoPor: number

  @BelongsTo(() => Usuarios, { foreignKey: 'registradoPor', as: 'registrador' })
  declare registrador: Usuarios

  @Column({ type: DataType.TEXT })
  declare observacion: string

  // Pedido desde el trámite (pedido del usuario, 2026-12-02): el gasto se pagó pero el trámite no se
  // hizo, y quien lo gestiona en Nodex Trámites avisa que el tramitador debe devolver el dinero. No
  // es la diferencia con la factura: al registrarla no se borra ni se recalcula
  @AllowNull(false)
  @Column({ type: DataType.BOOLEAN, defaultValue: false })
  declare solicitadoEnTramite: boolean
}

export default Reintegros

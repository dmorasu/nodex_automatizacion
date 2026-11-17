import { Table, Column, DataType, Model, AllowNull } from 'sequelize-typescript'

// Historial de cada asignación por contrato (automática, histórica o manual): quién, cuándo, regla y
// motivo. Nunca se borra
@Table({
  tableName: 'activos_inm_asignacion_historial',
  underscored: true,
  updatedAt: false,
  indexes: [{ fields: ['contrato', 'created_at'] }]
})
class ActivosInmAsignacionHistorial extends Model {

  @AllowNull(false)
  @Column({ type: DataType.STRING(40) })
  declare contrato: string

  @AllowNull(false)
  @Column({ type: DataType.STRING(40) })
  declare analistaId: string

  @AllowNull(false)
  @Column({ type: DataType.STRING(12) })
  declare origen: string

  @AllowNull(false)
  @Column({ type: DataType.TEXT })
  declare regla: string

  @Column({ type: DataType.INTEGER })
  declare posicion: number | null

  @AllowNull(false)
  @Column({ type: DataType.DATEONLY })
  declare fecha: string

  @AllowNull(false)
  @Column({ type: DataType.STRING(40) })
  declare usuarioId: string

  @Column({ type: DataType.TEXT })
  declare motivo: string | null
}

export default ActivosInmAsignacionHistorial

import { Table, Column, DataType, Model, AllowNull, Default, Unique } from 'sequelize-typescript'

// Analista vigente de cada contrato en el reparto de contacto (reglas: lib/dominio/asignacion.ts).
// Una fila por contrato; nunca se recalcula de forma masiva. La posición es el turno estable de llegada.
// analista_id es el id de las reglas (texto): en el cargue inicial puede venir alguien que no es usuario
@Table({
  tableName: 'activos_inm_asignacion_contrato',
  underscored: true
})
class ActivosInmAsignacionContrato extends Model {

  // Solo dígitos (contratoClave de las reglas)
  @Unique
  @AllowNull(false)
  @Column({ type: DataType.STRING(40) })
  declare contrato: string

  @AllowNull(false)
  @Column({ type: DataType.STRING(40) })
  declare analistaId: string

  // HISTORICO | AUTOMATICA | MANUAL
  @AllowNull(false)
  @Column({ type: DataType.STRING(12) })
  declare origen: string

  @AllowNull(false)
  @Column({ type: DataType.TEXT })
  declare regla: string

  // No es única: los contratos de un mismo caso comparten turno (siguientePosicion en las reglas)
  @Column({ type: DataType.INTEGER })
  declare posicion: number | null

  @AllowNull(false)
  @Column({ type: DataType.DATEONLY })
  declare fecha: string

  // Usuario o 'sistema'
  @AllowNull(false)
  @Column({ type: DataType.STRING(40) })
  declare usuarioId: string

  @Column({ type: DataType.TEXT })
  declare motivo: string | null

  // Bloqueo optimista para los ajustes manuales
  @AllowNull(false)
  @Default(1)
  @Column({ type: DataType.INTEGER })
  declare version: number
}

export default ActivosInmAsignacionContrato

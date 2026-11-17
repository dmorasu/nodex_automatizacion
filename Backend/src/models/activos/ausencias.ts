import { Table, Column, DataType, Model, AllowNull, ForeignKey } from 'sequelize-typescript'
import Usuarios from '../usuarios'
import ActivosLineas from './lineas'

// Ausencia con cobertura: los casos del ausente le aparecen al reemplazo sin cambiar el analista
// asignado (al volver, todo sigue como estaba)
@Table({
  tableName: 'activos_ausencias',
  underscored: true,
  indexes: [{ fields: ['linea_id', 'desde', 'hasta'] }]
})
class ActivosAusencias extends Model {

  @ForeignKey(() => ActivosLineas)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER, references: { model: 'activos_lineas', key: 'id' } })
  declare lineaId: number

  @ForeignKey(() => Usuarios)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER, references: { model: 'Usuarios', key: 'id' } })
  declare usuarioId: number

  @ForeignKey(() => Usuarios)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER, references: { model: 'Usuarios', key: 'id' } })
  declare reemplazoId: number

  @AllowNull(false)
  @Column({ type: DataType.DATEONLY })
  declare desde: string

  @AllowNull(false)
  @Column({ type: DataType.DATEONLY })
  declare hasta: string

  @AllowNull(false)
  @Column({ type: DataType.STRING(300) })
  declare motivo: string

  @ForeignKey(() => Usuarios)
  @Column({ type: DataType.INTEGER, references: { model: 'Usuarios', key: 'id' }, onDelete: 'SET NULL' })
  declare creadaPor: number | null

  // Si vuelve antes de `hasta`
  @Column({ type: DataType.DATEONLY })
  declare terminadaEl: string | null
}

export default ActivosAusencias

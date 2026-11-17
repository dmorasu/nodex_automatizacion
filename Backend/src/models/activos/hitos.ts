import { Table, Column, DataType, Model, AllowNull, ForeignKey } from 'sequelize-typescript'
import ActivosCasos from './casos'

// Fechas del proceso (notificación inicial, contacto efectivo, firma…). Las registra el sistema al
// cambiar de actividad; el analista no las digita
@Table({
  tableName: 'activos_hitos',
  underscored: true,
  indexes: [{ unique: true, fields: ['caso_id', 'hito'] }]
})
class ActivosHitos extends Model {

  @ForeignKey(() => ActivosCasos)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER, references: { model: 'activos_casos', key: 'id' }, onDelete: 'CASCADE' })
  declare casoId: number

  @AllowNull(false)
  @Column({ type: DataType.STRING(60) })
  declare hito: string

  @AllowNull(false)
  @Column({ type: DataType.DATEONLY })
  declare fecha: string
}

export default ActivosHitos

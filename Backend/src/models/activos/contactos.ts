import { Table, Column, DataType, Model, AllowNull, Default, ForeignKey } from 'sequelize-typescript'
import ActivosCasos from './casos'

// Personas de contacto del caso; orden 0 = principal
@Table({
  tableName: 'activos_contactos',
  underscored: true,
  indexes: [{ fields: ['caso_id'] }]
})
class ActivosContactos extends Model {

  @ForeignKey(() => ActivosCasos)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER, onDelete: 'CASCADE' })
  declare casoId: number

  @AllowNull(false)
  @Default(0)
  @Column({ type: DataType.INTEGER })
  declare orden: number

  @AllowNull(false)
  @Column({ type: DataType.STRING(200) })
  declare nombre: string

  @Column({ type: DataType.STRING(200) })
  declare correo: string | null

  @Column({ type: DataType.STRING(50) })
  declare telefono: string | null
}

export default ActivosContactos

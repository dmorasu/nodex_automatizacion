import { Table, Column, DataType, Model, AllowNull, Default, ForeignKey } from 'sequelize-typescript'
import ActivosCasos from './casos'

// PRG de cada caso (hasta 5; el último es el actual). Se reescriben al guardar el caso
@Table({
  tableName: 'activos_inm_prg',
  underscored: true,
  indexes: [
    { unique: true, fields: ['prg'] },
    { fields: ['caso_id'] }
  ]
})
class ActivosInmPrg extends Model {

  @ForeignKey(() => ActivosCasos)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER, references: { model: 'activos_casos', key: 'id' }, onDelete: 'CASCADE' })
  declare casoId: number

  @AllowNull(false)
  @Column({ type: DataType.STRING(40) })
  declare prg: string

  @Column({ type: DataType.DATEONLY })
  declare fecha: string | null

  @AllowNull(false)
  @Default(false)
  @Column({ type: DataType.BOOLEAN })
  declare actual: boolean
}

export default ActivosInmPrg

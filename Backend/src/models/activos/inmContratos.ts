import { Table, Column, DataType, Model, AllowNull, ForeignKey } from 'sequelize-typescript'
import ActivosCasos from './casos'

// Contratos de cada caso de Inmuebles (un caso puede tener varios). Se reescriben al guardar el caso
// (la fuente es activos_casos.datos): sirven para buscar por contrato y para hallar los PRG hermanos
@Table({
  tableName: 'activos_inm_contratos',
  underscored: true,
  indexes: [
    { unique: true, fields: ['caso_id', 'contrato'] },
    { fields: ['contrato'] }
  ]
})
class ActivosInmContratos extends Model {

  @ForeignKey(() => ActivosCasos)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER, references: { model: 'activos_casos', key: 'id' }, onDelete: 'CASCADE' })
  declare casoId: number

  // Como viene en el caso; la búsqueda usa solo los dígitos
  @AllowNull(false)
  @Column({ type: DataType.STRING(40) })
  declare contrato: string

  @AllowNull(false)
  @Column({ type: DataType.STRING(40) })
  declare contratoDigitos: string
}

export default ActivosInmContratos

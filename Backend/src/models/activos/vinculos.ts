import { Table, Column, DataType, Model, AllowNull, ForeignKey } from 'sequelize-typescript'
import Usuarios from '../usuarios'
import ActivosCasos from './casos'

// Trámite, gasto o anticipo creado desde el caso. Sin llave foránea al registro: el módulo no
// escribe en las tablas de Trámites ni de Gastos (regla de frontera), solo guarda su id
@Table({
  tableName: 'activos_vinculos',
  underscored: true,
  indexes: [
    { fields: ['caso_id'] },
    { unique: true, fields: ['tipo', 'registro_id'] }
  ]
})
class ActivosVinculos extends Model {

  @ForeignKey(() => ActivosCasos)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER, references: { model: 'activos_casos', key: 'id' } })
  declare casoId: number

  // TRAMITE | GASTO | ANTICIPO
  @AllowNull(false)
  @Column({ type: DataType.STRING(20) })
  declare tipo: string

  @AllowNull(false)
  @Column({ type: DataType.INTEGER })
  declare registroId: number

  @ForeignKey(() => Usuarios)
  @Column({ type: DataType.INTEGER, references: { model: 'Usuarios', key: 'id' }, onDelete: 'SET NULL' })
  declare creadoPor: number | null
}

export default ActivosVinculos

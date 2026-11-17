import { Table, Column, DataType, Model, AllowNull, ForeignKey } from 'sequelize-typescript'
import Usuarios from '../usuarios'
import ActivosLineas from './lineas'

// Parámetros de cada línea (metas, ANS, tarifa de honorarios…). lineaId null = del módulo entero.
// Distinto de gastos_parametros (valores numéricos de Gastos): aquí el valor es texto libre
@Table({
  tableName: 'activos_parametros',
  underscored: true,
  indexes: [{ unique: true, fields: ['linea_id', 'clave'] }]
})
class ActivosParametros extends Model {

  @ForeignKey(() => ActivosLineas)
  @Column({ type: DataType.INTEGER, references: { model: 'activos_lineas', key: 'id' } })
  declare lineaId: number | null

  @AllowNull(false)
  @Column({ type: DataType.STRING(60) })
  declare clave: string

  @AllowNull(false)
  @Column({ type: DataType.TEXT })
  declare valor: string

  @Column({ type: DataType.STRING(300) })
  declare descripcion: string | null

  @ForeignKey(() => Usuarios)
  @Column({ type: DataType.INTEGER, references: { model: 'Usuarios', key: 'id' }, onDelete: 'SET NULL' })
  declare actualizadoPor: number | null
}

export default ActivosParametros

import { Table, Column, DataType, Model, AllowNull, ForeignKey } from 'sequelize-typescript'
import Usuarios from '../usuarios'
import ActivosLineas from './lineas'

// Entradas y salidas de las personas en los equipos de cada línea. Nunca se borran: son la
// trazabilidad del equipo (quién estaba en el reparto en cada fecha)
@Table({
  tableName: 'activos_movimientos_equipo',
  underscored: true,
  indexes: [{ fields: ['linea_id', 'equipo', 'fecha'] }]
})
class ActivosMovimientosEquipo extends Model {

  @ForeignKey(() => ActivosLineas)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER, references: { model: 'activos_lineas', key: 'id' } })
  declare lineaId: number

  @ForeignKey(() => Usuarios)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER, references: { model: 'Usuarios', key: 'id' } })
  declare usuarioId: number

  @AllowNull(false)
  @Column({ type: DataType.STRING(50) })
  declare equipo: string

  // AGREGAR | RETIRAR
  @AllowNull(false)
  @Column({ type: DataType.STRING(10) })
  declare accion: string

  @AllowNull(false)
  @Column({ type: DataType.DATEONLY })
  declare fecha: string

  @ForeignKey(() => Usuarios)
  @Column({ type: DataType.INTEGER, references: { model: 'Usuarios', key: 'id' }, onDelete: 'SET NULL' })
  declare porId: number | null

  @Column({ type: DataType.STRING(300) })
  declare motivo: string | null
}

export default ActivosMovimientosEquipo

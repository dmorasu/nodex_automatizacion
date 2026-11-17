import { Table, Column, DataType, Model, AllowNull, Default, ForeignKey } from 'sequelize-typescript'
import ActivosLineas from './lineas'

// Cargue inicial de una línea desde la base Excel (etapa 2d). Cada caso cargado guarda su cargue en
// activos_casos.cargue_id: así se puede deshacer un cargue concreto mientras sus casos no tengan
// trabajo hecho en la plataforma. Nunca se borra la fila: al deshacer queda en estado DESHECHO
@Table({
  tableName: 'activos_cargues',
  underscored: true,
  indexes: [{ fields: ['linea_id', 'id'] }]
})
class ActivosCargues extends Model {

  @ForeignKey(() => ActivosLineas)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER, references: { model: 'activos_lineas', key: 'id' } })
  declare lineaId: number

  @AllowNull(false)
  @Column({ type: DataType.STRING(255) })
  declare archivo: string

  // Huella del archivo: la confirmación debe ser del mismo archivo que se revisó
  @AllowNull(false)
  @Column({ type: DataType.STRING(64) })
  declare sha256: string

  @Column({ type: DataType.STRING(40) })
  declare flujo: string | null

  // Filas de casos en la hoja, cargados, omitidos (el código ya existía) y con error (no se cargan)
  @AllowNull(false)
  @Default(0)
  @Column({ type: DataType.INTEGER })
  declare filas: number

  @AllowNull(false)
  @Default(0)
  @Column({ type: DataType.INTEGER })
  declare cargados: number

  @AllowNull(false)
  @Default(0)
  @Column({ type: DataType.INTEGER })
  declare omitidos: number

  @AllowNull(false)
  @Default(0)
  @Column({ type: DataType.INTEGER })
  declare conError: number

  // CARGADO | DESHECHO
  @AllowNull(false)
  @Default('CARGADO')
  @Column({ type: DataType.STRING(12) })
  declare estado: string

  @Column({ type: DataType.INTEGER, references: { model: 'Usuarios', key: 'id' }, onDelete: 'SET NULL' })
  declare porId: number | null

  @Column({ type: DataType.INTEGER, references: { model: 'Usuarios', key: 'id' }, onDelete: 'SET NULL' })
  declare deshechoPorId: number | null

  @Column({ type: DataType.DATE })
  declare deshechoEn: Date | null

  // Lo que se informó al cargar: errores y avisos por fila, comerciales creados, dudas de fechas
  @Column({ type: DataType.JSONB })
  declare resumen: Record<string, unknown> | null
}

export default ActivosCargues

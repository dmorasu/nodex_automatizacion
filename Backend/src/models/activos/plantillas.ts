import { Table, Column, DataType, Model, AllowNull, Default, ForeignKey } from 'sequelize-typescript'
import ActivosLineas from './lineas'

// Plantillas de correo de cada línea (P1…), con el texto oficial que entrega la operación
@Table({
  tableName: 'activos_plantillas',
  underscored: true,
  indexes: [{ unique: true, fields: ['linea_id', 'codigo'] }]
})
class ActivosPlantillas extends Model {

  @ForeignKey(() => ActivosLineas)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER, references: { model: 'activos_lineas', key: 'id' } })
  declare lineaId: number

  @AllowNull(false)
  @Column({ type: DataType.STRING(20) })
  declare codigo: string

  @AllowNull(false)
  @Column({ type: DataType.STRING(200) })
  declare nombre: string

  @AllowNull(false)
  @Column({ type: DataType.STRING(300) })
  declare asunto: string

  @AllowNull(false)
  @Column({ type: DataType.TEXT })
  declare cuerpo: string

  // A quién va: locatario, contactos, comercial, copia fija…
  @AllowNull(false)
  @Default({})
  @Column({ type: DataType.JSONB })
  declare destinatarios: Record<string, unknown>

  // Tipos de documento del caso que van adjuntos
  @AllowNull(false)
  @Default([])
  @Column({ type: DataType.JSONB })
  declare adjuntos: string[]

  @AllowNull(false)
  @Default(true)
  @Column({ type: DataType.BOOLEAN })
  declare activa: boolean
}

export default ActivosPlantillas

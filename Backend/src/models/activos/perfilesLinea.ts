import { Table, Column, DataType, Model, AllowNull, Default, ForeignKey, BelongsTo } from 'sequelize-typescript'
import Usuarios from '../usuarios'
import ActivosLineas from './lineas'

// Perfil de un usuario en una línea: COORDINADOR, ANALISTA, ABOGADO o BANCO. Un usuario puede tener
// perfiles distintos en líneas distintas. Quitar un perfil lo desactiva (queda quién y cuándo)
@Table({
  tableName: 'activos_perfiles_linea',
  underscored: true,
  indexes: [
    { unique: true, fields: ['usuario_id', 'linea_id', 'perfil'] },
    { fields: ['linea_id', 'activo'] }
  ]
})
class ActivosPerfilesLinea extends Model {

  @ForeignKey(() => Usuarios)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER })
  declare usuarioId: number

  @ForeignKey(() => ActivosLineas)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER })
  declare lineaId: number

  @AllowNull(false)
  @Column({ type: DataType.STRING(20) })
  declare perfil: string

  // Equipo dentro de la línea (en Inmuebles: Contacto, Escrituración, Jurídico, Catastro)
  @Column({ type: DataType.STRING(50) })
  declare equipo: string | null

  // Cargo con el que firma los correos del caso (ej: Analista de contacto)
  @Column({ type: DataType.STRING(100) })
  declare cargo: string | null

  // Jornada { fraccion, dias, entrada, salida, nota }: ajusta la capacidad en el pronóstico de apoyo.
  // Sin dato = tiempo completo
  @Column({ type: DataType.JSONB })
  declare horario: Record<string, unknown> | null

  // Posición en el reparto equitativo del equipo de contacto
  @Column({ type: DataType.INTEGER })
  declare ordenReparto: number | null

  @AllowNull(false)
  @Default(true)
  @Column({ type: DataType.BOOLEAN })
  declare activo: boolean

  @ForeignKey(() => Usuarios)
  @Column({ type: DataType.INTEGER, references: { model: 'Usuarios', key: 'id' }, onDelete: 'SET NULL' })
  declare asignadoPor: number | null

  @BelongsTo(() => Usuarios, 'usuarioId')
  declare usuario: Usuarios

  @BelongsTo(() => ActivosLineas)
  declare linea: ActivosLineas
}

export default ActivosPerfilesLinea

import { Table, Column, DataType, Model, Unique, AllowNull, Default, ForeignKey, BelongsTo } from 'sequelize-typescript'
import Municipios from '../municipios'
import Entidad from '../entidad'

// Catálogo compartido de notarías (hoja «Notarías» de las tablas de referencia, 924).
// Prefijo nucleo_: lo pueden usar Trámites y las demás líneas, no solo Gestión de Activos
@Table({
  tableName: 'nucleo_notarias',
  underscored: true,
  indexes: [{ fields: ['municipio_id'] }]
})
class Notarias extends Model {

  // ID de la Superintendencia de Notariado: los 5 primeros dígitos son el código DANE del municipio
  @Unique
  @AllowNull(false)
  @Column({ type: DataType.STRING(20) })
  declare codigo: string

  @AllowNull(false)
  @Column({ type: DataType.STRING(200) })
  declare nombre: string

  // Se enlaza al municipio de Nodex por nombre y departamento; si no casa queda null y el texto
  // original se conserva en municipioNombre / departamento para revisarlo
  @ForeignKey(() => Municipios)
  @Column({ type: DataType.INTEGER })
  declare municipioId: number | null

  @Column({ type: DataType.STRING(100) })
  declare municipioNombre: string | null

  @Column({ type: DataType.STRING(100) })
  declare departamento: string | null

  @Column({ type: DataType.STRING(100) })
  declare regional: string | null

  @Column({ type: DataType.STRING(200) })
  declare telefonos: string | null

  @Column({ type: DataType.STRING(200) })
  declare correo: string | null

  @Column({ type: DataType.STRING(300) })
  declare direccion: string | null

  @Column({ type: DataType.STRING(200) })
  declare horario: string | null

  @Column({ type: DataType.STRING(200) })
  declare notario: string | null

  // Entidad de Trámites con la que va el trámite a esta notaría (hoy «Notaría», que es un tipo de
  // entidad y no cada notaría): así un trámite creado desde el caso sale con la entidad correcta
  @ForeignKey(() => Entidad)
  @Column({ type: DataType.INTEGER })
  declare entidadId: number | null

  @AllowNull(false)
  @Default(true)
  @Column({ type: DataType.BOOLEAN })
  declare activo: boolean

  @BelongsTo(() => Municipios)
  declare municipio: Municipios

  @BelongsTo(() => Entidad)
  declare entidad: Entidad
}

export default Notarias

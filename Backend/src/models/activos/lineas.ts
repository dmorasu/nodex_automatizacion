import { Table, Column, DataType, Model, Unique, AllowNull, Default, ForeignKey, BelongsTo, HasMany } from 'sequelize-typescript'
import Operaciones from '../operaciones'
import ClientesEmpresariales from '../gastos/clientesEmpresariales'
import ActivosPerfilesLinea from './perfilesLinea'

// Líneas de negocio: son filas de un catálogo, así una línea nueva aparece en la portada y recibe
// perfiles sin tocar código; solo su proceso (etapas, reglas, plantillas) se construye
@Table({
  tableName: 'activos_lineas',
  underscored: true
})
class ActivosLineas extends Model {

  @Unique
  @AllowNull(false)
  @Column({ type: DataType.STRING(50) })
  declare codigo: string

  @AllowNull(false)
  @Column({ type: DataType.STRING(100) })
  declare nombre: string

  @Column({ type: DataType.STRING(50) })
  declare icono: string | null

  @Column({ type: DataType.STRING(30) })
  declare color: string | null

  // INMUEBLES | VEHICULOS | AMBOS (ver FLUJOS_LINEA): grupo en la portada y carpeta de sus documentos
  @Column({ type: DataType.STRING(20) })
  declare flujo: string | null

  // ACTIVA | PROXIMAMENTE | INACTIVA (ver ESTADOS_LINEA)
  @AllowNull(false)
  @Default('PROXIMAMENTE')
  @Column({ type: DataType.STRING(20) })
  declare estado: string

  // Centro de costos con el que se crean los trámites y gastos desde los casos de la línea
  @ForeignKey(() => Operaciones)
  @Column({ type: DataType.INTEGER })
  declare operacionId: number | null

  // Banco de la línea (Bancolombia, Davivienda)
  @ForeignKey(() => ClientesEmpresariales)
  @Column({ type: DataType.INTEGER })
  declare clienteEmpresarialId: number | null

  @AllowNull(false)
  @Default(0)
  @Column({ type: DataType.INTEGER })
  declare orden: number

  @BelongsTo(() => Operaciones)
  declare operacion: Operaciones

  @BelongsTo(() => ClientesEmpresariales)
  declare clienteEmpresarial: ClientesEmpresariales

  @HasMany(() => ActivosPerfilesLinea)
  declare perfiles: ActivosPerfilesLinea[]
}

export default ActivosLineas

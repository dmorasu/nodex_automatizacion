import { Table, Column, DataType, Model, Unique, AllowNull, Default, ForeignKey, BelongsTo } from 'sequelize-typescript'
import ClientesEmpresariales from '../gastos/clientesEmpresariales'

// Gerentes comerciales del banco (hoja «Comerciales», 220), por cliente empresarial
@Table({
  tableName: 'activos_comerciales',
  underscored: true
})
class ActivosComerciales extends Model {

  // ID de las tablas de referencia (com-1…), para volver a cargar sin duplicar
  @Unique
  @AllowNull(false)
  @Column({ type: DataType.STRING(30) })
  declare codigo: string

  @AllowNull(false)
  @Column({ type: DataType.STRING(200) })
  declare nombre: string

  @Column({ type: DataType.STRING(200) })
  declare correo: string | null

  @ForeignKey(() => ClientesEmpresariales)
  @Column({ type: DataType.INTEGER })
  declare clienteEmpresarialId: number | null

  @AllowNull(false)
  @Default(true)
  @Column({ type: DataType.BOOLEAN })
  declare activo: boolean

  @BelongsTo(() => ClientesEmpresariales)
  declare clienteEmpresarial: ClientesEmpresariales
}

export default ActivosComerciales

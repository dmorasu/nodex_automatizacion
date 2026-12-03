import { Table, Column, DataType, Model, AllowNull, Default, Unique } from 'sequelize-typescript'

// Bancos de las cuentas bancarias (2026-12-02): Tesorería elige el banco de esta lista al crear la
// cuenta. Los crea, renombra y desactiva el Administrador en Nodex Gastos → Catálogos → Bancos
@Table({
  tableName: 'gastos_bancos',
  underscored: true
})
class Bancos extends Model {

  @Unique
  @AllowNull(false)
  @Column({ type: DataType.STRING(100) })
  declare nombre: string

  @AllowNull(false)
  @Default(true)
  @Column({ type: DataType.BOOLEAN })
  declare activo: boolean
}

export default Bancos

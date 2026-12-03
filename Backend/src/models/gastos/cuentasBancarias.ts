import { Table, Column, DataType, Model, AllowNull, Default, Unique, HasMany, ForeignKey, BelongsTo } from 'sequelize-typescript'
import Bancos from './bancos'
import Bolsas from './bolsas'
import SaldosCuentaBancaria from './saldosCuentaBancaria'

// Cuenta del banco donde está el dinero de una o varias bolsas (2026-12-02). Tesorería registra,
// cuando quiere (no es obligatorio a diario), el saldo que ve en el banco y Nodex lo compara con la
// suma de los saldos de sus bolsas: la diferencia muestra si el libro de las bolsas se descuadró.
@Table({
  tableName: 'gastos_cuentas_bancarias',
  underscored: true
})
class CuentasBancarias extends Model {

  // Nombre del banco (copia del catálogo al guardar; las cuentas viejas sin bancoId lo tienen escrito)
  @AllowNull(false)
  @Column({ type: DataType.STRING(100) })
  declare banco: string

  // Banco del catálogo (Catálogos → Bancos). La columna la crea `bancoDeLasCuentasBancarias`
  // en ajustesEsquemaGastos para la tabla que ya existe
  @ForeignKey(() => Bancos)
  @Column({ type: DataType.INTEGER })
  declare bancoId: number | null

  @BelongsTo(() => Bancos)
  declare bancoCatalogo: Bancos | null

  @Unique
  @AllowNull(false)
  @Column({ type: DataType.STRING(50) })
  declare numero: string

  // AHORROS | CORRIENTE
  @AllowNull(false)
  @Default('AHORROS')
  @Column({ type: DataType.STRING(20) })
  declare tipoCuenta: string

  // Nombre corto para reconocerla (ej: "Recaudo Davivienda")
  @Column({ type: DataType.STRING(150) })
  declare nombre: string | null

  @AllowNull(false)
  @Default(true)
  @Column({ type: DataType.BOOLEAN })
  declare activo: boolean

  @HasMany(() => Bolsas)
  declare bolsas: Bolsas[]

  @HasMany(() => SaldosCuentaBancaria)
  declare saldos: SaldosCuentaBancaria[]
}

export default CuentasBancarias

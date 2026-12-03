import { Table, Column, DataType, Model, AllowNull, ForeignKey, BelongsTo } from 'sequelize-typescript'
import Usuarios from '../usuarios'
import CuentasBancarias from './cuentasBancarias'

// Cada saldo del banco que registra Tesorería, con la foto de las bolsas en ese momento: la suma de
// sus saldos y el detalle por bolsa. Así el historial muestra en qué registro apareció o creció la
// diferencia aunque después cambien las bolsas de la cuenta. Nunca se edita ni se borra.
@Table({
  tableName: 'gastos_saldos_cuentas_bancarias',
  underscored: true,
  updatedAt: false,
  indexes: [{ name: 'gastos_saldos_cuentas_bancarias_cuenta', fields: ['cuenta_bancaria_id', 'created_at'] }]
})
class SaldosCuentaBancaria extends Model {

  @ForeignKey(() => CuentasBancarias)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER })
  declare cuentaBancariaId: number

  @BelongsTo(() => CuentasBancarias)
  declare cuentaBancaria: CuentasBancarias

  @AllowNull(false)
  @Column({ type: DataType.DECIMAL(15, 2) })
  declare saldoBanco: string

  // Suma de los saldos de las bolsas de la cuenta al registrar
  @AllowNull(false)
  @Column({ type: DataType.DECIMAL(15, 2) })
  declare saldoBolsas: string

  // saldoBanco − saldoBolsas: negativo = el banco tiene menos de lo que dicen las bolsas
  @AllowNull(false)
  @Column({ type: DataType.DECIMAL(15, 2) })
  declare diferencia: string

  // [{ id, nombre, saldo }] de cada bolsa en ese momento
  @AllowNull(false)
  @Column({ type: DataType.JSONB })
  declare detalleBolsas: { id: number, nombre: string, saldo: string }[]

  @Column({ type: DataType.TEXT })
  declare observacion: string | null

  @ForeignKey(() => Usuarios)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER })
  declare registradoPor: number

  @BelongsTo(() => Usuarios, { foreignKey: 'registradoPor', as: 'registrador' })
  declare registrador: Usuarios
}

export default SaldosCuentaBancaria

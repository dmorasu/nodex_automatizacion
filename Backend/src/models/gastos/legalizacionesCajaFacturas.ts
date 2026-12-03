import { Table, Column, DataType, Model, AllowNull, ForeignKey, BelongsTo } from 'sequelize-typescript'
import LegalizacionesCaja from './legalizacionesCaja'

// Cada factura con que Tesorería legaliza un gasto de caja menor (pedido del usuario, 2026-12-02: a
// veces quien recibió el efectivo trae varias, hasta 4, como en Legalización). La legalización
// (gastos_legalizaciones_caja) sigue siendo una por gasto: guarda el total como valor del soporte,
// que es con lo que se calcula la diferencia con lo entregado y el reembolso, los números separados
// por coma y el beneficiario de la primera. Las legalizadas antes no tienen filas.
@Table({
  tableName: 'gastos_legalizaciones_caja_facturas',
  underscored: true,
  indexes: [{ name: 'gastos_legalizaciones_caja_facturas_legalizacion', fields: ['legalizacion_caja_id'] }]
})
class LegalizacionesCajaFacturas extends Model {

  @ForeignKey(() => LegalizacionesCaja)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER, onDelete: 'CASCADE' })
  declare legalizacionCajaId: number

  @BelongsTo(() => LegalizacionesCaja, { onDelete: 'CASCADE' })
  declare legalizacion: LegalizacionesCaja

  // Orden en que se registraron (1 a 4)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER })
  declare orden: number

  @AllowNull(false)
  @Column({ type: DataType.STRING(50) })
  declare numeroFactura: string

  @AllowNull(false)
  @Column({ type: DataType.DATEONLY })
  declare fechaFactura: string

  @AllowNull(false)
  @Column({ type: DataType.STRING(200) })
  declare beneficiario: string

  // CC | NIT
  @AllowNull(false)
  @Column({ type: DataType.STRING(10) })
  declare tipoIdentificacion: string

  @AllowNull(false)
  @Column({ type: DataType.STRING(30) })
  declare identificacion: string

  @AllowNull(false)
  @Column({ type: DataType.DECIMAL(15, 2) })
  declare valor: string
}

export default LegalizacionesCajaFacturas

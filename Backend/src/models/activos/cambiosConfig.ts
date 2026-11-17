import { Table, Column, DataType, Model, AllowNull, ForeignKey } from 'sequelize-typescript'
import ActivosLineas from './lineas'

// Cambios de configuración de una línea (actividades, plazos, plantillas, parámetros…), como el
// prototipo: la definición vive en las reglas y estos cambios se vuelven a aplicar en orden al
// arrancar. Nunca se borran: son el registro de quién cambió qué
@Table({
  tableName: 'activos_cambios_config',
  underscored: true,
  updatedAt: false,
  indexes: [{ fields: ['linea_id', 'id'] }]
})
class ActivosCambiosConfig extends Model {

  @ForeignKey(() => ActivosLineas)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER, references: { model: 'activos_lineas', key: 'id' } })
  declare lineaId: number

  // 'config' (CambioConfig de lib/datos/configuracion) | 'actividad-config' (ajuste directo de una actividad)
  @AllowNull(false)
  @Column({ type: DataType.STRING(20) })
  declare tipo: string

  @Column({ type: DataType.STRING(40) })
  declare area: string | null

  @AllowNull(false)
  @Column({ type: DataType.JSONB })
  declare cambio: Record<string, unknown>

  @Column({ type: DataType.TEXT })
  declare resumen: string | null

  @Column({ type: DataType.INTEGER, references: { model: 'Usuarios', key: 'id' }, onDelete: 'SET NULL' })
  declare porId: number | null
}

export default ActivosCambiosConfig

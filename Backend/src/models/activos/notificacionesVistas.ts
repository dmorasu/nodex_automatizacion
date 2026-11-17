import { Table, Column, DataType, Model, AllowNull, ForeignKey } from 'sequelize-typescript'
import Usuarios from '../usuarios'
import ActivosLineas from './lineas'

// Hasta cuándo vio cada persona las novedades de la campana, por línea (decisión del usuario, 2026-11-17:
// en el servidor, para que la siga en cualquier equipo). Lo posterior a `vistoHasta` sale como no visto.
// Una fila por persona y línea; «Marcar todo como visto» la actualiza
@Table({
  tableName: 'activos_notificaciones_vistas',
  underscored: true,
  indexes: [{ unique: true, fields: ['usuario_id', 'linea_id'] }]
})
class ActivosNotificacionesVistas extends Model {

  @ForeignKey(() => Usuarios)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER, references: { model: 'Usuarios', key: 'id' }, onDelete: 'CASCADE' })
  declare usuarioId: number

  @ForeignKey(() => ActivosLineas)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER, references: { model: 'activos_lineas', key: 'id' } })
  declare lineaId: number

  @AllowNull(false)
  @Column({ type: DataType.DATE })
  declare vistoHasta: Date
}

export default ActivosNotificacionesVistas

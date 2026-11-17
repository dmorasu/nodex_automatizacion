import { Table, Column, DataType, Model, AllowNull, ForeignKey } from 'sequelize-typescript'
import Usuarios from '../usuarios'

// Consultas, descargas y cambios de configuración del módulo (quién, qué y cuándo)
@Table({
  tableName: 'activos_auditoria',
  underscored: true,
  updatedAt: false,
  indexes: [
    { fields: ['created_at'] },
    { fields: ['entidad', 'entidad_id'] }
  ]
})
class ActivosAuditoria extends Model {

  @ForeignKey(() => Usuarios)
  @Column({ type: DataType.INTEGER, references: { model: 'Usuarios', key: 'id' }, onDelete: 'SET NULL' })
  declare usuarioId: number | null

  // consultar, descargar, exportar, configurar, reasignar…
  @AllowNull(false)
  @Column({ type: DataType.STRING(40) })
  declare accion: string

  // Tabla o recurso: caso, linea, perfil, parametro…
  @AllowNull(false)
  @Column({ type: DataType.STRING(60) })
  declare entidad: string

  @Column({ type: DataType.STRING(60) })
  declare entidadId: string | null

  @Column({ type: DataType.JSONB })
  declare detalle: Record<string, unknown> | null

  @Column({ type: DataType.STRING(60) })
  declare ip: string | null
}

export default ActivosAuditoria

import { Table, Column, DataType, Model, AllowNull, Default, ForeignKey, BelongsTo } from 'sequelize-typescript'
import Usuarios from '../usuarios'
import ActivosCasos from './casos'
import ActivosActividades from './actividades'

// Bitácora del caso: cada gestión, cambio de actividad o de datos, reasignación, evento del portal
// y lo creado desde el caso («Creó el trámite #1234»)
@Table({
  tableName: 'activos_gestiones',
  underscored: true,
  indexes: [
    { fields: ['caso_id', 'created_at'] },
    { fields: ['usuario_id', 'created_at'] },
    { fields: ['lote'] },
    { unique: true, fields: ['caso_id', 'clave'] }
  ]
})
class ActivosGestiones extends Model {

  @ForeignKey(() => ActivosCasos)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER, onDelete: 'CASCADE' })
  declare casoId: number

  // Fecha del hecho: la pone el sistema (hoy) o la elige el usuario; created_at es la marca del sistema
  @AllowNull(false)
  @Column({ type: DataType.DATEONLY })
  declare fechaReal: string

  @Column({ type: DataType.DATEONLY })
  declare fechaBizagi: string | null

  // null = la hizo el sistema o el locatario en el portal
  @ForeignKey(() => Usuarios)
  @Column({ type: DataType.INTEGER })
  declare usuarioId: number | null

  // GPA | PORTAL | SISTEMA
  @AllowNull(false)
  @Default('GPA')
  @Column({ type: DataType.STRING(10) })
  declare origen: string

  @AllowNull(false)
  @Column({ type: DataType.TEXT })
  declare comentario: string

  @ForeignKey(() => ActivosActividades)
  @Column({ type: DataType.INTEGER, references: { model: 'activos_actividades', key: 'id' } })
  declare actividadAnteriorId: number | null

  @ForeignKey(() => ActivosActividades)
  @Column({ type: DataType.INTEGER, references: { model: 'activos_actividades', key: 'id' } })
  declare actividadNuevaId: number | null

  @Column({ type: DataType.STRING(20) })
  declare estadoNuevo: string | null

  @Column({ type: DataType.TEXT })
  declare gestionARealizar: string | null

  // No la ven el banco ni el locatario (el servidor la filtra)
  @AllowNull(false)
  @Default(false)
  @Column({ type: DataType.BOOLEAN })
  declare interno: boolean

  // Gestión masiva: mismo lote para todas sus filas
  @Column({ type: DataType.STRING(40) })
  declare lote: string | null

  // Id de la gestión en las reglas ('g-…'): con él se actualiza la misma fila (las reglas acumulan las
  // cargas de documentos del día en una sola gestión)
  @Column({ type: DataType.STRING(80) })
  declare clave: string | null

  // La gestión completa tal como la manejan las reglas (correo, tipificación, contacto…). Las columnas
  // de arriba son una copia para buscar y reportar
  @Column({ type: DataType.JSONB })
  declare datos: Record<string, unknown> | null

  @BelongsTo(() => Usuarios, 'usuarioId')
  declare usuario: Usuarios
}

export default ActivosGestiones

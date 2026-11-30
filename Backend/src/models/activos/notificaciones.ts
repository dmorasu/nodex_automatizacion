import { Table, Column, DataType, Model, AllowNull, Default, ForeignKey } from 'sequelize-typescript'
import Usuarios from '../usuarios'
import ActivosLineas from './lineas'
import ActivosCasos from './casos'

export type AdjuntoNotificacion =
  | { rutaDirectorio: string, nombreArchivo: string, nombre: string, tipo: string, almacen?: 'tramites' | 'activos' }
  | { formato: string }

// Cada correo del módulo. Se guarda completo aquí y a la cola «activos-correos» solo viaja el id:
// si Redis se pierde, el correo sigue en la base y se puede volver a encolar
@Table({
  tableName: 'activos_notificaciones',
  underscored: true,
  indexes: [
    { fields: ['caso_id', 'created_at'] },
    { fields: ['estado'] },
    { fields: ['sendgrid_id'] },
    { fields: ['caso_id', 'gestion_clave'] }
  ]
})
class ActivosNotificaciones extends Model {

  @ForeignKey(() => ActivosLineas)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER, references: { model: 'activos_lineas', key: 'id' } })
  declare lineaId: number

  @ForeignKey(() => ActivosCasos)
  @Column({ type: DataType.INTEGER, references: { model: 'activos_casos', key: 'id' }, onDelete: 'SET NULL' })
  declare casoId: number | null

  // Código de activos_plantillas (P1…); null = correo libre
  @Column({ type: DataType.STRING(20) })
  declare plantilla: string | null

  @AllowNull(false)
  @Column({ type: DataType.ARRAY(DataType.STRING(200)) })
  declare para: string[]

  @AllowNull(false)
  @Default([])
  @Column({ type: DataType.ARRAY(DataType.STRING(200)) })
  declare cc: string[]

  @AllowNull(false)
  @Column({ type: DataType.STRING(300) })
  declare asunto: string

  @AllowNull(false)
  @Column({ type: DataType.TEXT })
  declare cuerpo: string

  // Adjuntos: archivos de Azure (mismo formato que AdjuntoCorreo de emailServices) o, en Inmuebles,
  // formatos del banco que se generan al enviar con los datos del caso ({ formato: nombre })
  @AllowNull(false)
  @Default([])
  @Column({ type: DataType.JSONB })
  declare adjuntos: AdjuntoNotificacion[]

  // EN_COLA | ENVIADO | REBOTADO | ERROR | NO_ENVIADO_ENSAYO
  @AllowNull(false)
  @Default('EN_COLA')
  @Column({ type: DataType.STRING(20) })
  declare estado: string

  @AllowNull(false)
  @Default(0)
  @Column({ type: DataType.INTEGER })
  declare intentos: number

  // X-Message-Id de SendGrid: con él se cruza el rebote que avisa el webhook
  @Column({ type: DataType.STRING(100) })
  declare sendgridId: string | null

  @Column({ type: DataType.TEXT })
  declare error: string | null

  @Column({ type: DataType.DATE })
  declare enviadoEn: Date | null

  // Id de la gestión del caso que generó el correo ('g-…'); null en correos sueltos
  @Column({ type: DataType.STRING(80) })
  declare gestionClave: string | null

  // null = lo programó el sistema (recordatorios)
  @ForeignKey(() => Usuarios)
  @Column({ type: DataType.INTEGER, references: { model: 'Usuarios', key: 'id' }, onDelete: 'SET NULL' })
  declare creadoPor: number | null
}

export default ActivosNotificaciones

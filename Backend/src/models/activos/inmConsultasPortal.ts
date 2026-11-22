import { Table, Column, DataType, Model, AllowNull } from 'sequelize-typescript'

// Cada consulta del portal del locatario (etapa 5), acierte o no: auditoría y señales de abuso.
// El documento nunca queda en claro: HMAC con el secreto del portal (PORTAL_LOCATARIO_SECRET)
@Table({
  tableName: 'activos_inm_consultas_portal',
  underscored: true,
  updatedAt: false,
  indexes: [{ fields: ['contrato'] }, { fields: ['created_at'] }]
})
class ActivosInmConsultasPortal extends Model {

  @AllowNull(false)
  @Column({ type: DataType.STRING(30) })
  declare contrato: string

  @AllowNull(false)
  @Column({ type: DataType.STRING(64) })
  declare documentoHuella: string

  @AllowNull(false)
  @Column({ type: DataType.BOOLEAN })
  declare exito: boolean

  // Estado del caso al consultar (EN TRÁMITE, DESISTIDO…), solo si acertó
  @Column({ type: DataType.STRING(30) })
  declare estado: string | null

  @Column({ type: DataType.STRING(60) })
  declare ip: string | null
}

export default ActivosInmConsultasPortal

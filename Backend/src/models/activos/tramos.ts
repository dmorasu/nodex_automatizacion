import { Table, Column, DataType, Model, AllowNull, ForeignKey } from 'sequelize-typescript'
import Usuarios from '../usuarios'
import ActivosCasos from './casos'
import ActivosActividades from './actividades'

// Historial de actividades del caso (entrada y salida de cada una): la fuente de todos los tiempos
// (por actor, ANS, evolución semanal y línea de tiempo del portal)
@Table({
  tableName: 'activos_tramos',
  underscored: true,
  indexes: [
    { fields: ['caso_id', 'entrada'] },
    { fields: ['actividad_id', 'salida'] }
  ]
})
class ActivosTramos extends Model {

  @ForeignKey(() => ActivosCasos)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER, references: { model: 'activos_casos', key: 'id' }, onDelete: 'CASCADE' })
  declare casoId: number

  @ForeignKey(() => ActivosActividades)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER, references: { model: 'activos_actividades', key: 'id' } })
  declare actividadId: number

  // Responsable de la actividad en ese momento (se copia: la actividad puede cambiar después)
  @AllowNull(false)
  @Column({ type: DataType.STRING(20) })
  declare responsable: string

  @ForeignKey(() => Usuarios)
  @Column({ type: DataType.INTEGER, references: { model: 'Usuarios', key: 'id' }, onDelete: 'SET NULL' })
  declare analistaId: number | null

  @AllowNull(false)
  @Column({ type: DataType.DATEONLY })
  declare entrada: string

  @Column({ type: DataType.DATEONLY })
  declare salida: string | null

  // Fecha del movimiento en Bizagi (sistema del banco)
  @Column({ type: DataType.DATEONLY })
  declare fechaBizagi: string | null
}

export default ActivosTramos

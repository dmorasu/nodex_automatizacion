import { Table, Column, DataType, Model, AllowNull, Default, ForeignKey, BelongsTo } from 'sequelize-typescript'
import ActivosLineas from './lineas'

// Actividades del proceso de cada línea (en Inmuebles, la hoja «Tabla de asignaciones»): etapa,
// responsable, equipo, plazos en días hábiles, fechas que registra y siguientes sugeridas
@Table({
  tableName: 'activos_actividades',
  underscored: true,
  indexes: [{ unique: true, fields: ['linea_id', 'codigo'] }]
})
class ActivosActividades extends Model {

  @ForeignKey(() => ActivosLineas)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER })
  declare lineaId: number

  // 'contacto-inicial', 'segundo-contacto', … (fijo: las reglas de la línea dependen de él)
  @AllowNull(false)
  @Column({ type: DataType.STRING(80) })
  declare codigo: string

  // Decimal: las actividades que se agregan entre dos existentes toman un orden intermedio (21.5)
  @AllowNull(false)
  @Default(0)
  @Column({ type: DataType.DOUBLE })
  declare orden: number

  @AllowNull(false)
  @Column({ type: DataType.STRING(200) })
  declare nombre: string

  @AllowNull(false)
  @Column({ type: DataType.STRING(100) })
  declare etapa: string

  // Nombre de la actividad en el sistema del banco (Bizagi)
  @Column({ type: DataType.STRING(200) })
  declare actividadBanco: string | null

  // GPA | LOCATARIO | BANCO | NOTARIA | REGISTRO | CATASTRO
  @AllowNull(false)
  @Column({ type: DataType.STRING(20) })
  declare responsable: string

  // Equipo de GPA que la gestiona (null = cierre)
  @Column({ type: DataType.STRING(50) })
  declare equipo: string | null

  @Column({ type: DataType.INTEGER })
  declare seguimientoDias: number | null

  @Column({ type: DataType.INTEGER })
  declare ansDias: number | null

  @AllowNull(false)
  @Default([])
  @Column({ type: DataType.ARRAY(DataType.STRING(60)) })
  declare hitosAlEntrar: string[]

  @AllowNull(false)
  @Default([])
  @Column({ type: DataType.ARRAY(DataType.STRING(60)) })
  declare hitosAlSalir: string[]

  // Paso de la línea de tiempo del portal del locatario (1…6)
  @Column({ type: DataType.INTEGER })
  declare pasoPortal: number | null

  @Column({ type: DataType.STRING(200) })
  declare nombrePortal: string | null

  // Códigos de activos_plantillas (P1, P2…)
  @Column({ type: DataType.STRING(20) })
  declare plantillaAlEntrar: string | null

  @Column({ type: DataType.STRING(20) })
  declare plantillaRecordatorio: string | null

  // Si al entrar se reparte por contrato (equipo de contacto)
  @AllowNull(false)
  @Default(false)
  @Column({ type: DataType.BOOLEAN })
  declare entraAlReparto: boolean

  // Secciones de la ficha que se habilitan (tercero, escritura, registro, corrección, catastro)
  @AllowNull(false)
  @Default([])
  @Column({ type: DataType.ARRAY(DataType.STRING(40)) })
  declare habilita: string[]

  // Códigos de las actividades siguientes sugeridas
  @AllowNull(false)
  @Default([])
  @Column({ type: DataType.ARRAY(DataType.STRING(80)) })
  declare siguientes: string[]

  // «Qué hacer ahora» para el analista
  @Column({ type: DataType.TEXT })
  declare guia: string | null

  @AllowNull(false)
  @Default(true)
  @Column({ type: DataType.BOOLEAN })
  declare activa: boolean

  @BelongsTo(() => ActivosLineas)
  declare linea: ActivosLineas
}

export default ActivosActividades

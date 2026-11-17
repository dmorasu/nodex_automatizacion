import { Table, Column, DataType, Model, AllowNull, Default, ForeignKey } from 'sequelize-typescript'
import Usuarios from '../usuarios'
import ActivosCasos from './casos'

// Documentos del caso en Azure File Share (activos/<línea>/<contrato>/…), con versión y revisión
@Table({
  tableName: 'activos_documentos',
  underscored: true,
  indexes: [
    { fields: ['caso_id', 'tipo'] },
    { fields: ['estado'] },
    { unique: true, fields: ['caso_id', 'clave'] }
  ]
})
class ActivosDocumentos extends Model {

  @ForeignKey(() => ActivosCasos)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER, references: { model: 'activos_casos', key: 'id' }, onDelete: 'CASCADE' })
  declare casoId: number

  // Tipo de documento de la línea ('rut', 'paz-predial', …)
  @AllowNull(false)
  @Column({ type: DataType.STRING(80) })
  declare tipo: string

  // Nombre con el que se subió (el que ve el usuario)
  @AllowNull(false)
  @Column({ type: DataType.STRING(255) })
  declare nombreArchivo: string

  // Archivo en Azure: llega en la etapa 3 (hasta entonces el documento queda registrado sin archivo)
  @Column({ type: DataType.STRING(500) })
  declare rutaDirectorio: string | null

  @Column({ type: DataType.STRING(255) })
  declare nombreAzure: string | null

  @Column({ type: DataType.STRING(100) })
  declare tipoMime: string | null

  @Column({ type: DataType.INTEGER })
  declare tamanoKb: number | null

  @AllowNull(false)
  @Default(1)
  @Column({ type: DataType.INTEGER })
  declare version: number

  // GPA | PORTAL | SISTEMA
  @AllowNull(false)
  @Default('GPA')
  @Column({ type: DataType.STRING(10) })
  declare origen: string

  // null = lo cargó el locatario en el portal
  @ForeignKey(() => Usuarios)
  @Column({ type: DataType.INTEGER, references: { model: 'Usuarios', key: 'id' }, onDelete: 'SET NULL' })
  declare cargadoPor: number | null

  // POR_REVISAR | REVISADO | FALTA | RECHAZADO
  @AllowNull(false)
  @Default('POR_REVISAR')
  @Column({ type: DataType.STRING(20) })
  declare estado: string

  // La ve el locatario en el portal
  @Column({ type: DataType.TEXT })
  declare observacion: string | null

  @ForeignKey(() => Usuarios)
  @Column({ type: DataType.INTEGER, references: { model: 'Usuarios', key: 'id' }, onDelete: 'SET NULL' })
  declare revisadoPor: number | null

  @Column({ type: DataType.DATE })
  declare fechaRevision: Date | null

  // Id del documento en las reglas ('d-…', o 'd-…@COD7' en la copia de otro PRG del contrato)
  @Column({ type: DataType.STRING(120) })
  declare clave: string | null

  // El documento completo como lo manejan las reglas (checklist, pre-revisión…)
  @Column({ type: DataType.JSONB })
  declare datos: Record<string, unknown> | null
}

export default ActivosDocumentos

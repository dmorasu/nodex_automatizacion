import { Table, Column, DataType, Model, AllowNull, Default, ForeignKey, BelongsTo, HasMany } from 'sequelize-typescript'
import Usuarios from '../usuarios'
import Clientes from '../clientes'
import Municipios from '../municipios'
import ActivosLineas from './lineas'
import ActivosActividades from './actividades'
import ActivosContactos from './contactos'
import ActivosGestiones from './gestiones'

// Caso de cualquier línea. Lo común va en columnas; lo propio de cada línea en `datos` (JSONB) o
// en sus tablas activos_<línea>_* (Inmuebles: contratos, PRG, escritura…)
@Table({
  tableName: 'activos_casos',
  underscored: true,
  indexes: [
    { unique: true, fields: ['linea_id', 'codigo'] },
    { fields: ['linea_id', 'estado', 'actividad_id'] },
    { fields: ['analista_id'] },
    { fields: ['matricula'] },
    { fields: ['cliente_id'] },
    { fields: ['cargue_id'] }
  ]
})
class ActivosCasos extends Model {

  @ForeignKey(() => ActivosLineas)
  @AllowNull(false)
  @Column({ type: DataType.INTEGER })
  declare lineaId: number

  // COD1, COD2… (consecutivo por línea)
  @AllowNull(false)
  @Column({ type: DataType.STRING(30) })
  declare codigo: string

  // Locatario, deudor o titular (tercero maestro de Nodex)
  @ForeignKey(() => Clientes)
  @Column({ type: DataType.INTEGER })
  declare clienteId: number | null

  @ForeignKey(() => Municipios)
  @Column({ type: DataType.INTEGER })
  declare municipioId: number | null

  // Matrícula inmobiliaria o placa
  @Column({ type: DataType.STRING(50) })
  declare matricula: string | null

  // Como en las reglas: 'EN TRÁMITE' | 'SUSPENDIDO' | 'FINALIZADO' | 'DESISTIDO'
  @AllowNull(false)
  @Default('EN TRÁMITE')
  @Column({ type: DataType.STRING(20) })
  declare estado: string

  @Column({ type: DataType.STRING(300) })
  declare motivoEstado: string | null

  @ForeignKey(() => ActivosActividades)
  @Column({ type: DataType.INTEGER })
  declare actividadId: number | null

  @ForeignKey(() => Usuarios)
  @Column({ type: DataType.INTEGER })
  declare analistaId: number | null

  // Responsable puesto a mano por la coordinación (por encima del reparto)
  @ForeignKey(() => Usuarios)
  @Column({ type: DataType.INTEGER, references: { model: 'Usuarios', key: 'id' }, onDelete: 'SET NULL' })
  declare responsableManualId: number | null

  @Column({ type: DataType.TEXT })
  declare gestionARealizar: string | null

  @Column({ type: DataType.DATEONLY })
  declare proximaGestion: string | null

  @Column({ type: DataType.DATEONLY })
  declare proximaGestionBizagi: string | null

  @Column({ type: DataType.DATEONLY })
  declare fechaAsignacion: string | null

  @Column({ type: DataType.DATEONLY })
  declare fechaCierre: string | null

  // Honorarios en centavos (regla de Nodex: dinero en centavos)
  @Column({ type: DataType.BIGINT })
  declare honorarios: string | null

  @AllowNull(false)
  @Default(false)
  @Column({ type: DataType.BOOLEAN })
  declare facturado: boolean

  @Column({ type: DataType.DATEONLY })
  declare fechaFacturacion: string | null

  @Column({ type: DataType.STRING(50) })
  declare numeroFactura: string | null

  // Copias para buscar y listar sin abrir `datos`
  @Column({ type: DataType.STRING(255) })
  declare locatario: string | null

  @Column({ type: DataType.STRING(30) })
  declare documento: string | null

  // Indicadores del caso calculados con las reglas (alerta, próxima, días sin gestión, ANS…) y el día
  // en que se calcularon (ver inmuebles/derivados.ts)
  @Column({ type: DataType.JSONB })
  declare derivados: Record<string, unknown> | null

  @Column({ type: DataType.DATEONLY })
  declare derivadosFecha: string | null

  // Cargue inicial del que vino el caso (activos_cargues); null si se creó en la plataforma. Sin llave
  // foránea: la columna se agrega antes de sync(), cuando la tabla de cargues puede no existir aún
  @Column({ type: DataType.INTEGER })
  declare cargueId: number | null

  // Sube en cada guardado (para detectar cambios entre la lectura y el guardado)
  @AllowNull(false)
  @Default(0)
  @Column({ type: DataType.INTEGER })
  declare version: number

  // El caso completo como lo manejan las reglas, sin gestiones ni documentos (van en sus tablas).
  // Inmuebles: tipos.ts Caso (contratos, PRG, contactos, recorrido, hitos, escritura, agenda…)
  @AllowNull(false)
  @Default({})
  @Column({ type: DataType.JSONB })
  declare datos: Record<string, unknown>

  @BelongsTo(() => ActivosLineas)
  declare linea: ActivosLineas

  @BelongsTo(() => Clientes)
  declare cliente: Clientes

  @BelongsTo(() => Municipios)
  declare municipio: Municipios

  @BelongsTo(() => ActivosActividades)
  declare actividad: ActivosActividades

  @BelongsTo(() => Usuarios, 'analistaId')
  declare analista: Usuarios

  @HasMany(() => ActivosContactos)
  declare contactos: ActivosContactos[]

  @HasMany(() => ActivosGestiones)
  declare gestiones: ActivosGestiones[]
}

export default ActivosCasos

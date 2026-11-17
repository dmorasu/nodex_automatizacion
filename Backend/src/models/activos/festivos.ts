import { Table, Column, DataType, Model, Unique, AllowNull } from 'sequelize-typescript'

// Festivos de Colombia (hoja «Festivos»): base de los días hábiles de los ANS y recordatorios.
// Catálogo compartido (prefijo nucleo_); se carga con el script de catálogos y se edita en la app
@Table({
  tableName: 'nucleo_festivos',
  underscored: true
})
class Festivos extends Model {

  @Unique
  @AllowNull(false)
  @Column({ type: DataType.DATEONLY })
  declare fecha: string

  @Column({ type: DataType.STRING(100) })
  declare nombre: string | null
}

export default Festivos

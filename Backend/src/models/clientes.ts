import {Table,Column,DataType,HasMany,Model,ForeignKey,BelongsTo} from 'sequelize-typescript'
import SolicitudTramites from './solicitudTramites'

@Table({
    tableName:'Clientes'
})

class Clientes extends Model{
    
    @Column({
        type:DataType.STRING(255)


    })
    declare nombreCliente:String

    @Column({
        type:DataType.STRING(20)
    })
    declare identificacionCliente:string

    @Column({
        type:DataType.STRING(100)

    })
    declare telefono:string

    @Column({
        type:DataType.STRING(100)
    })
    declare telefonoMovil:string

    // Gestión de Activos (2026-11-16): el cliente es también el locatario o deudor de los casos.
    // Las agrega ajustesEsquemaActivos antes de sync(), con el módulo encendido o apagado
    @Column({
        type:DataType.STRING(255)
    })
    declare correo:string | null

    // CC, NIT, CE, PA…
    @Column({
        type:DataType.STRING(10)
    })
    declare tipoIdentificacion:string | null


    @HasMany(()=>SolicitudTramites,{
         onUpdate:'CASCADE',
         onDelete:'CASCADE'

      })
     declare solicitudTramites:SolicitudTramites
}

export default Clientes
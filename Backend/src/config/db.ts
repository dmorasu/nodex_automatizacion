import { Sequelize } from 'sequelize-typescript'
import dontenv from 'dotenv'
dontenv.config()

// Gestión de Activos: sus modelos (models/activos) solo se cargan con MODULO_ACTIVOS=si. Apagado,
// sync() no crea sus tablas y el arranque queda igual al de antes del módulo.
// No se importa services/activos/constantes para no cargar nada del módulo desde aquí
const carpetasDeModelos = [
    __dirname + "/../models/*",
    __dirname + "/../models/!(activos)/**/*",
    ...(process.env.MODULO_ACTIVOS === 'si' ? [__dirname + "/../models/activos/**/*"] : [])
]

export const db=new Sequelize({
    database:process.env.DB_NAME,
    username:process.env.DB_USER,
    password:process.env.DB_PASSWORD,
    host:process.env.DB_HOST,
    port:Number(process.env.DB_PORT),
    dialect:'postgres',
    models:carpetasDeModelos,
    logging:false
    



})
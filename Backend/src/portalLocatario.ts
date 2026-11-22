import 'dotenv/config'
import colors from 'colors'
import express from 'express'
import { db } from './config/db'
import { moduloActivosEncendido } from './services/activos/constantes'

// =====================================
// PROCESO DEL PORTAL DEL LOCATARIO (PM2: nodex-portal-locatario; etapa 5 de Gestión de Activos)
// Aparte de la API interna: solo expone /api/portal-locatario/* y escucha en 127.0.0.1 (lo llama el
// servidor de la app del portal, nunca el navegador). Si algo aquí falla, Nodex sigue igual.
// No prepara la base: eso lo hace el arranque de nodex-api (ajustes y sync()); aquí solo se cargan
// las reglas de Inmuebles en memoria (iniciarModuloActivos es idempotente).
// Desarrollo: desde Backend/, npx ts-node src/portalLocatario.ts (PORTAL_LOCATARIO_PORT, 4101 por defecto)
// =====================================

if (!moduloActivosEncendido()) {
  console.log(colors.yellow.bold('Gestión de Activos apagado (MODULO_ACTIVOS no es «si»): el portal del locatario no arranca'))
  process.exit(0)
}

const arrancar = async () => {
  await db.authenticate()
  // require diferido: las reglas solo se cargan con el módulo encendido
  const { iniciarModuloActivos, estadoModuloActivos } = require('./services/activos/estadoModulo') as typeof import('./services/activos/estadoModulo')
  await iniciarModuloActivos()
  if (estadoModuloActivos().estado !== 'LISTO') throw new Error(estadoModuloActivos().detalle ?? 'Gestión de Activos no quedó listo')

  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 'loopback')
  app.use(express.json({ limit: '50kb' }))
  app.use('/api/portal-locatario', require('./routes/portalLocatario').default)
  app.use((_req, res) => { res.status(404).json({ error: 'No encontrado' }) })

  const puerto = Number(process.env.PORTAL_LOCATARIO_PORT) || 4101
  app.listen(puerto, '127.0.0.1', () => console.log(colors.cyan.bold(`🏠 Portal del locatario en 127.0.0.1:${puerto}`)))
}

arrancar().catch(error => {
  console.error(colors.red.bold('❌ El portal del locatario no pudo arrancar:'), error)
  process.exit(1)
})

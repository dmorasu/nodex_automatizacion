import { Router } from 'express'
import { estadoModuloActivos } from '../../services/activos/estadoModulo'

// Rutas de Nodex Gestión de Activos (/api/activos). Se montan solo con MODULO_ACTIVOS=si, detrás de
// `autenticacion` y `requiereModuloListo`. Los permisos por línea (requierePerfilLinea) llegan en la etapa 1
const router = Router()

router.get('/estado', (_req, res) => {
  res.json({ estado: estadoModuloActivos().estado })
})

export default router

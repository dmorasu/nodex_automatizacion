import { Router } from 'express'
import { handleInputErrors } from '../../middleware/validation'
import { estadoModuloActivos } from '../../services/activos/estadoModulo'
import inmueblesRouter from './inmuebles'
import { AdministracionActivosController as C } from '../../controllers/activos/AdministracionActivosController'
import { requiereAccesoActivos, requiereAdministradorActivos, requiereCoordinadorGeneral } from '../../middleware/activos/permisos'
import {
  validarActualizarLinea,
  validarActualizarUsuarioActivos,
  validarContrasenaUsuarioActivos,
  validarCrearLinea,
  validarCrearUsuarioActivos,
  validarLineaId,
  validarPerfilesGenerales,
  validarPerfilesLinea,
  validarUsuarioId
} from '../../middleware/activos/validaciones'

// Rutas de Nodex Gestión de Activos (/api/activos). Se montan solo con MODULO_ACTIVOS=si, detrás de
// `autenticacion` y `requiereModuloListo`. Cada ruta revisa sus permisos (middleware/activos/permisos)
const router = Router()

router.get('/estado', (_req, res) => {
  res.json({ estado: estadoModuloActivos().estado })
})

// Sesión: responde aunque no tenga perfiles, para que la app muestre «sin acceso»
router.get('/me', C.me)
router.get('/mis-lineas', requiereAccesoActivos, C.misLineas)

// ── Administración: Administrador y Coordinador Gestión Activos ──
router.get('/catalogos', requiereCoordinadorGeneral, C.catalogos)
router.get('/lineas', requiereCoordinadorGeneral, C.lineas)
// Crear líneas: solo el Administrador. Editar: los dos, pero el estado solo lo cambia el Administrador
router.post('/lineas', requiereAdministradorActivos, validarCrearLinea, handleInputErrors, C.crearLinea)
router.put('/lineas/:lineaId', requiereCoordinadorGeneral, validarActualizarLinea, handleInputErrors, C.actualizarLinea)
router.get('/lineas/:lineaId/perfiles', requiereCoordinadorGeneral, validarLineaId, handleInputErrors, C.perfilesDeLinea)
router.put('/lineas/:lineaId/perfiles', requiereCoordinadorGeneral, validarPerfilesLinea, handleInputErrors, C.guardarPerfilesDeLinea)
router.get('/usuarios', requiereCoordinadorGeneral, C.usuarios)
// Perfiles generales (Administrador / Coordinador Gestión Activos): solo el Administrador
router.put('/usuarios/:usuarioId/perfiles-generales', requiereAdministradorActivos, validarPerfilesGenerales, handleInputErrors, C.guardarPerfilesGenerales)
// Usuarios del módulo: crear (p. ej. los del banco), editar, contraseña y desbloqueo (2026-12-03)
router.get('/usuarios-modulo', requiereCoordinadorGeneral, C.usuariosModulo)
router.post('/usuarios-modulo', requiereCoordinadorGeneral, validarCrearUsuarioActivos, handleInputErrors, C.crearUsuario)
router.put('/usuarios-modulo/:usuarioId', requiereCoordinadorGeneral, validarActualizarUsuarioActivos, handleInputErrors, C.actualizarUsuario)
router.put('/usuarios-modulo/:usuarioId/contrasena', requiereCoordinadorGeneral, validarContrasenaUsuarioActivos, handleInputErrors, C.restablecerContrasena)
router.post('/usuarios-modulo/:usuarioId/desbloquear', requiereCoordinadorGeneral, validarUsuarioId, handleInputErrors, C.desbloquear)

// Finalizaciones Leasing Inmuebles (etapa 2c)
router.use('/inmuebles', requiereAccesoActivos, inmueblesRouter)

export default router

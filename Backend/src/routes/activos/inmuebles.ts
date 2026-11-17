import { Router } from 'express'
import { InmueblesController as C } from '../../controllers/activos/InmueblesController'

// Finalizaciones Leasing Inmuebles: rutas del contrato de API del manual técnico (sección «Contrato de
// API»). Montadas en /api/activos/inmuebles detrás de autenticacion, requiereModuloListo y
// requiereAccesoActivos; el permiso fino (perfil en la línea y acceso al caso) lo revisa cada acción
const router = Router()

router.get('/sesion', C.sesion)
router.get('/casos', C.casos)
router.post('/casos', C.crear)
router.post('/casos/lote', C.crearVarios)
router.get('/casos/:codigo', C.ficha)
router.patch('/casos/:codigo', C.datos)
router.post('/casos/:codigo/gestiones', C.gestionar)
router.post('/casos/:codigo/mercurio', C.mercurio)
router.post('/casos/:codigo/prg', C.prg)
router.post('/casos/:codigo/reasignacion', C.reasignar)
router.post('/casos/:codigo/documentos', C.documento)
router.post('/casos/:codigo/documentos/:docId/revision', C.revisarDocumento)
router.post('/gestiones', C.gestionMasiva)
router.get('/ausencias', C.ausencias)
router.post('/ausencias', C.registrarAusencia)
router.post('/ausencias/:id/terminar', C.terminarAusencia)
router.put('/usuarios/:usuarioId/horario', C.horario)
router.get('/configuracion', C.configuracion)
router.post('/configuracion', C.cambiarConfiguracion)
router.post('/comerciales', C.crearComercial)

export default router

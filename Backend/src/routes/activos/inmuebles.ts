import { Router, type NextFunction, type Request, type Response } from 'express'
import multer from 'multer'
import { InmueblesController as C } from '../../controllers/activos/InmueblesController'

// Finalizaciones Leasing Inmuebles: rutas del contrato de API del manual técnico (sección «Contrato de
// API»). Montadas en /api/activos/inmuebles detrás de autenticacion, requiereModuloListo y
// requiereAccesoActivos; el permiso fino (perfil en la línea y acceso al caso) lo revisa cada acción
const router = Router()

router.get('/sesion', C.sesion)
router.get('/casos', C.casos)
router.get('/casos/completos', C.completos)
router.get('/referencias', C.referencias)
router.post('/casos', C.crear)
router.post('/casos/lote', C.crearVarios)
router.get('/casos/:codigo', C.ficha)
router.patch('/casos/:codigo', C.datos)
router.post('/casos/:codigo/gestiones', C.gestionar)
router.post('/casos/:codigo/mercurio', C.mercurio)
router.post('/casos/:codigo/prg', C.prg)
router.post('/casos/:codigo/reasignacion', C.reasignar)
// Trámites, gastos y anticipos desde el caso (etapa 4)
router.get('/casos/:codigo/vinculos', C.vinculos)
// Dirección del trámite con Google (autocompletar, lugar elegido o enlace de Google Maps pegado)
router.get('/direcciones/disponible', C.direccionDisponible)
router.get('/direcciones/sugerencias', C.direccionSugerencias)
router.get('/direcciones/lugares/:placeId', C.direccionLugar)
router.post('/direcciones/enlace', C.direccionEnlace)
router.get('/casos/:codigo/vinculos/opciones', C.opcionesVinculos)
router.get('/beneficiarios', C.beneficiarios)
router.post('/casos/:codigo/tramites', C.crearTramite)
router.post('/casos/:codigo/gastos', C.crearGastos)
router.post('/casos/:codigo/anticipos', C.crearAnticipo)
// Documento con su archivo (etapa 3): hasta 10 MB; el tipo y el contenido los revisa archivos.ts
const documento = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } }).single('archivo')
const subirDocumento = (req: Request, res: Response, next: NextFunction) => documento(req, res, error => {
  if (!error) return next()
  const mensaje = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE' ? 'El archivo puede pesar máximo 10 MB' : 'No se pudo recibir el archivo'
  res.status(400).json({ error: mensaje })
})
router.post('/casos/:codigo/documentos', subirDocumento, C.documento)
router.get('/casos/:codigo/documentos/:docId/archivo', C.archivoDocumento)
router.get('/casos/:codigo/tramites/:tramiteId/documentos/:docId/archivo', C.archivoDocumentoTramite)
router.get('/casos/:codigo/notificaciones', C.notificaciones)
router.get('/novedades', C.novedades)
router.post('/novedades/vistas', C.marcarNovedadesVistas)
router.post('/casos/:codigo/documentos/:docId/revision', C.revisarDocumento)
router.post('/gestiones', C.gestionMasiva)
router.get('/ausencias', C.ausencias)
router.post('/ausencias', C.registrarAusencia)
router.post('/ausencias/:id/terminar', C.terminarAusencia)
router.put('/usuarios/:usuarioId/horario', C.horario)
router.get('/configuracion', C.configuracion)
router.post('/configuracion', C.cambiarConfiguracion)
router.post('/comerciales', C.crearComercial)
router.post('/metas', C.meta)
router.post('/cortes-factura', C.corteFactura)
router.post('/equipos', C.equipo)

// Cargue inicial desde la base Excel: primero la revisión (no escribe nada) y luego la carga del
// mismo archivo. El límite es el de Nginx (client_max_body_size 25m)
const excel = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, /\.xlsx$/i.test(file.originalname))
}).single('archivo')
const subirExcel = (req: Request, res: Response, next: NextFunction) => excel(req, res, error => {
  if (!error) return next()
  const mensaje = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE' ? 'El archivo supera 25 MB' : 'No se pudo recibir el archivo'
  res.status(400).json({ error: mensaje })
})
router.post('/cargue/revision', subirExcel, C.revisarCargue)
router.post('/cargue', subirExcel, C.cargar)
router.get('/cargues', C.cargues)
router.get('/cargues/:id', C.cargue)
router.post('/cargues/:id/deshacer', C.deshacerCargue)
router.get('/fechas', C.dudasFechas)
router.post('/fechas', C.decidirFechas)

export default router

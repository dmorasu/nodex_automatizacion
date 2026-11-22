import { Router, type NextFunction, type Request, type Response } from 'express'
import multer from 'multer'
import { responderError } from '../controllers/gastos/utilidades'
import * as P from '../services/activos/inmuebles/portal'

// =====================================
// API DEL PORTAL DEL LOCATARIO (/api/portal-locatario, proceso nodex-portal-locatario)
// La llama solo el servidor de la app del portal (Frontend/portal-locatario): la sesión va en
// Authorization (el token del portal, no el de Nodex) y la IP del navegador en X-IP-Cliente.
// =====================================

const router = Router()

const ip = (req: Request) => ((req.headers['x-ip-cliente'] as string) || req.ip || '').slice(0, 60) || null
const sesion = (req: Request) => P.leerSesion(req.headers.authorization?.replace(/^Bearer\s+/i, ''))
const cuerpo = (req: Request) => (req.body && typeof req.body === 'object' ? req.body as Record<string, unknown> : {})
const atender = (accion: (req: Request) => Promise<unknown> | unknown, estado = 200) => async (req: Request, res: Response) => {
  try {
    res.status(estado).json(await accion(req))
  } catch (error) {
    responderError(res, error)
  }
}

router.post('/consulta', atender(req => P.consultar(cuerpo(req), ip(req))))
router.get('/vista', atender(req => P.vistaPortal(sesion(req))))
router.post('/llamada', atender(req => P.solicitarLlamada(sesion(req), cuerpo(req))))
router.post('/cita-firma', atender(req => P.registrarCitaFirma(sesion(req), cuerpo(req))))
router.post('/avisos', atender(req => P.activarAvisos(sesion(req), cuerpo(req))))
router.post('/tercero', atender(req => P.indicarTercero(sesion(req), cuerpo(req))))
router.post('/nodi', atender(req => { sesion(req); return P.preguntarNodi(cuerpo(req)) }))

// Documentos: el campo de cada archivo es el tipo de documento (máx. 10 MB y 12 archivos por envío)
const subida = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 12 } }).any()
const recibir = (req: Request, res: Response, next: NextFunction) => subida(req, res, error => {
  if (!error) return next()
  const mensaje = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE' ? 'Un archivo supera 10 MB' : 'No se pudieron recibir los archivos'
  res.status(400).json({ error: mensaje })
})
router.post('/documentos', recibir, atender(req => {
  const s = sesion(req)
  const archivos = ((req.files ?? []) as Express.Multer.File[]).map(f => ({
    tipo: f.fieldname.slice(0, 60), buffer: f.buffer, nombre: Buffer.from(f.originalname, 'latin1').toString('utf8')
  }))
  return P.subirDocumentos(s, archivos)
}, 201))

export default router

import type { Request, Response } from 'express'
import { responderError } from '../gastos/utilidades'
import { EQUIPOS_POR_LINEA } from '../../services/activos/constantes'
import { esAdministradorActivos, esCoordinadorGeneral, perfilesDelUsuario } from '../../middleware/activos/permisos'
import {
  actualizarLinea,
  actualizarUsuarioActivos,
  catalogosAdministracion,
  crearUsuarioActivos,
  desbloquearUsuarioActivos,
  listarUsuariosModulo,
  restablecerContrasenaActivos,
  crearLinea,
  datosDeSesion,
  guardarPerfilesDeLinea,
  guardarPerfilesGenerales,
  listarLineas,
  listarUsuarios,
  perfilesDeLinea
} from '../../services/activos/administracion'

// IP real del navegador (la pone Nginx o la app como X-IP-Cliente) para la auditoría
const quien = (req: Request) => ({
  usuarioId: req.usuario.id,
  ip: (req.headers['x-ip-cliente'] as string) || (req.headers['x-real-ip'] as string) || req.ip || null
})

export class AdministracionActivosController {

  // GET /me · también responde a quien no tiene perfiles (la app muestra «sin acceso»)
  static me = async (req: Request, res: Response) => {
    try {
      const perfiles = await perfilesDelUsuario(req)
      res.json(await datosDeSesion(req.usuario, req.rolesAsignados ?? [], perfiles, esCoordinadorGeneral(req)))
    } catch (error) {
      responderError(res, error)
    }
  }

  // GET /mis-lineas
  static misLineas = async (req: Request, res: Response) => {
    try {
      const perfiles = await perfilesDelUsuario(req)
      res.json((await datosDeSesion(req.usuario, req.rolesAsignados ?? [], perfiles, esCoordinadorGeneral(req))).lineas)
    } catch (error) {
      responderError(res, error)
    }
  }

  static catalogos = async (_req: Request, res: Response) => {
    try {
      res.json(await catalogosAdministracion())
    } catch (error) {
      responderError(res, error)
    }
  }

  static lineas = async (_req: Request, res: Response) => {
    try {
      res.json(await listarLineas())
    } catch (error) {
      responderError(res, error)
    }
  }

  static crearLinea = async (req: Request, res: Response) => {
    try {
      res.status(201).json(await crearLinea(req.body, quien(req)))
    } catch (error) {
      responderError(res, error)
    }
  }

  static actualizarLinea = async (req: Request, res: Response) => {
    try {
      res.json(await actualizarLinea(Number(req.params.lineaId), req.body, quien(req), esAdministradorActivos(req)))
    } catch (error) {
      responderError(res, error)
    }
  }

  static perfilesDeLinea = async (req: Request, res: Response) => {
    try {
      res.json(await perfilesDeLinea(Number(req.params.lineaId)))
    } catch (error) {
      responderError(res, error)
    }
  }

  static guardarPerfilesDeLinea = async (req: Request, res: Response) => {
    try {
      res.json(await guardarPerfilesDeLinea(Number(req.params.lineaId), req.body.perfiles, quien(req)))
    } catch (error) {
      responderError(res, error)
    }
  }

  static usuarios = async (_req: Request, res: Response) => {
    try {
      res.json(await listarUsuarios())
    } catch (error) {
      responderError(res, error)
    }
  }

  static guardarPerfilesGenerales = async (req: Request, res: Response) => {
    try {
      await guardarPerfilesGenerales(Number(req.params.usuarioId), req.body.roles, quien(req))
      res.json('Perfiles actualizados correctamente')
    } catch (error) {
      responderError(res, error)
    }
  }

  // ── Usuarios del módulo ──

  static usuariosModulo = async (_req: Request, res: Response) => {
    try {
      // Con los equipos fijos por línea (código), para elegir el equipo al crear un usuario
      res.json({ usuarios: await listarUsuariosModulo(), equiposPorLinea: EQUIPOS_POR_LINEA })
    } catch (error) {
      responderError(res, error)
    }
  }

  // POST /usuarios-modulo  { nombreUsuario, correoUsuario, contrasena, lineaId, perfil, equipo? }
  static crearUsuario = async (req: Request, res: Response) => {
    try {
      res.status(201).json(await crearUsuarioActivos(req.body, quien(req)))
    } catch (error) {
      responderError(res, error)
    }
  }

  static actualizarUsuario = async (req: Request, res: Response) => {
    try {
      await actualizarUsuarioActivos(Number(req.params.usuarioId), req.body, quien(req), esAdministradorActivos(req))
      res.json('Usuario actualizado')
    } catch (error) {
      responderError(res, error)
    }
  }

  static restablecerContrasena = async (req: Request, res: Response) => {
    try {
      const nombre = await restablecerContrasenaActivos(Number(req.params.usuarioId), req.body.contrasena, quien(req), esAdministradorActivos(req))
      res.json(`Contraseña de ${nombre} restablecida`)
    } catch (error) {
      responderError(res, error)
    }
  }

  static desbloquear = async (req: Request, res: Response) => {
    try {
      res.json(`${await desbloquearUsuarioActivos(Number(req.params.usuarioId))} desbloqueado`)
    } catch (error) {
      responderError(res, error)
    }
  }
}

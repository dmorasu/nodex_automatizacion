import type { Request, Response, NextFunction } from 'express'
import { Op } from 'sequelize'
import ActivosPerfilesLinea from '../../models/activos/perfilesLinea'
import ActivosLineas from '../../models/activos/lineas'
import { ROLES } from '../../services/gastos/constantes'
import { ESTADOS_LINEA } from '../../services/activos/constantes'

// =====================================
// PERMISOS DE GESTIÓN DE ACTIVOS
// Se revisan en el servidor en cada llamada. Globales: Administrador (en /api/activos la sesión le
// agrega ADMIN, ver middleware/auth) y Coordinador Gestión Activos. Por línea: activos_perfiles_linea.
// =====================================

declare global {
  namespace Express {
    interface Request {
      // Perfiles activos del usuario en las líneas que no están inactivas (una consulta por petición)
      perfilesActivos?: Promise<ActivosPerfilesLinea[]>
    }
  }
}

export const esAdministradorActivos = (req: Request) => (req.roles ?? []).includes(ROLES.ADMIN)

// El Coordinador Gestión Activos maneja todo el módulo salvo crear, activar y desactivar líneas
export const esCoordinadorGeneral = (req: Request) =>
  esAdministradorActivos(req) || (req.roles ?? []).includes(ROLES.COORDINADOR_GESTION_ACTIVOS)

export const perfilesDelUsuario = (req: Request) => {
  req.perfilesActivos ??= ActivosPerfilesLinea.findAll({
    where: { usuarioId: req.usuario.id, activo: true },
    include: [{ model: ActivosLineas, attributes: ['id', 'codigo', 'estado'], where: { estado: { [Op.ne]: ESTADOS_LINEA.INACTIVA } } }]
  })
  return req.perfilesActivos
}

// Entra a la app quien tenga un perfil global o al menos un perfil activo en alguna línea
export const tieneAccesoActivos = async (req: Request) =>
  esCoordinadorGeneral(req) || (await perfilesDelUsuario(req)).length > 0

const prohibido = (res: Response, mensaje = 'No tiene permisos para realizar esta acción') =>
  res.status(403).json({ error: mensaje })

export const requiereAccesoActivos = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (await tieneAccesoActivos(req)) return next()
    prohibido(res, 'No tiene perfiles en Gestión de Activos')
  } catch (error) {
    next(error)
  }
}

export const requiereCoordinadorGeneral = (req: Request, res: Response, next: NextFunction) =>
  esCoordinadorGeneral(req) ? next() : prohibido(res)

// Crear, activar y desactivar líneas, y dar los perfiles globales: solo el Administrador
export const requiereAdministradorActivos = (req: Request, res: Response, next: NextFunction) =>
  esAdministradorActivos(req) ? next() : prohibido(res, 'Solo el Administrador Gestión Activos puede hacerlo')

// Perfil en la línea de la ruta (:lineaId). Los perfiles globales pasan siempre
export const requierePerfilLinea = (...perfiles: string[]) =>
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (esCoordinadorGeneral(req)) return next()
      const lineaId = Number(req.params.lineaId)
      const suyos = await perfilesDelUsuario(req)
      if (suyos.some(p => p.lineaId === lineaId && (perfiles.length === 0 || perfiles.includes(p.perfil)))) return next()
      prohibido(res)
    } catch (error) {
      next(error)
    }
  }

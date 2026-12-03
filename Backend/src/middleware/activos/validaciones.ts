import { body, param } from 'express-validator'
import { ESTADOS_LINEA, FLUJOS_LINEA, LISTA_PERFILES_LINEA } from '../../services/activos/constantes'
import { ROLES_GESTION_ACTIVOS } from '../../services/gastos/constantes'
import { contrasenaSegura } from '../../utils/politicaContrasena'

const idOpcional = (campo: string, nombre: string) =>
  body(campo).optional({ values: 'null' }).isInt({ min: 1 }).withMessage(`${nombre} no válido`).toInt()

const camposLinea = [
  body('nombre').optional().isString().trim().notEmpty().withMessage('El nombre no puede estar vacío')
    .isLength({ max: 100 }).withMessage('El nombre no puede superar 100 caracteres'),
  body('icono').optional({ values: 'null' }).isString().trim().isLength({ max: 50 }).withMessage('Ícono no válido'),
  body('color').optional({ values: 'null' }).isString().trim().isLength({ max: 30 }).withMessage('Color no válido'),
  body('estado').optional().isIn(Object.values(ESTADOS_LINEA)).withMessage('Estado no válido'),
  body('flujo').optional({ values: 'null' }).isIn(Object.values(FLUJOS_LINEA)).withMessage('Flujo no válido'),
  body('orden').optional().isInt({ min: 0, max: 999 }).withMessage('El orden debe ser un número entre 0 y 999').toInt(),
  idOpcional('operacionId', 'Operación'),
  idOpcional('clienteEmpresarialId', 'Cliente empresarial')
]

export const validarLineaId = param('lineaId').isInt({ min: 1 }).withMessage('Línea no válida')

export const validarCrearLinea = [
  body('codigo').isString().withMessage('El código es obligatorio').trim().toUpperCase()
    .matches(/^[A-Z0-9_]{3,50}$/).withMessage('El código lleva de 3 a 50 letras, números o guiones bajos (ej: HIPOTECARIO)'),
  body('nombre').isString().withMessage('El nombre es obligatorio').trim().notEmpty().withMessage('El nombre es obligatorio')
    .isLength({ max: 100 }).withMessage('El nombre no puede superar 100 caracteres'),
  // camposLinea sin `nombre` (ya validado arriba como obligatorio)
  ...camposLinea.slice(1)
]

export const validarActualizarLinea = [validarLineaId, ...camposLinea]

export const validarPerfilesLinea = [
  validarLineaId,
  body('perfiles').isArray({ max: 500 }).withMessage('Envíe la lista de perfiles'),
  body('perfiles.*.usuarioId').isInt({ min: 1 }).withMessage('Usuario no válido').toInt(),
  body('perfiles.*.perfil').isIn(LISTA_PERFILES_LINEA).withMessage('Perfil no válido'),
  body('perfiles.*.equipo').optional({ values: 'null' }).isString().trim().isLength({ max: 50 }).withMessage('El equipo no puede superar 50 caracteres'),
  body('perfiles.*.cargo').optional({ values: 'null' }).isString().trim().isLength({ max: 100 }).withMessage('El cargo no puede superar 100 caracteres'),
  body('perfiles.*.ordenReparto').optional({ values: 'falsy' }).isInt({ min: 1, max: 999 }).withMessage('El orden en el reparto debe ser un número entre 1 y 999').toInt()
]

export const validarPerfilesGenerales = [
  param('usuarioId').isInt({ min: 1 }).withMessage('Usuario no válido'),
  body('roles').isArray().withMessage('Envíe la lista de perfiles'),
  body('roles.*').isIn(ROLES_GESTION_ACTIVOS).withMessage('Perfil no válido')
]

// Usuarios del módulo: mismos datos y la misma política de contraseña de Trámites y Gastos
const usuarioId = param('usuarioId').isInt({ min: 1 }).withMessage('Usuario no válido')
const datosUsuario = [
  body('nombreUsuario').isString().withMessage('El nombre es obligatorio').trim().notEmpty().withMessage('El nombre es obligatorio')
    .isLength({ max: 100 }).withMessage('El nombre no puede superar 100 caracteres'),
  body('correoUsuario').isEmail().withMessage('Correo no válido').isLength({ max: 100 }).withMessage('El correo no puede superar 100 caracteres')
]

export const validarCrearUsuarioActivos = [
  ...datosUsuario,
  contrasenaSegura(),
  body('lineaId').isInt({ min: 1 }).withMessage('Elija la línea').toInt(),
  body('perfil').isIn(LISTA_PERFILES_LINEA).withMessage('Elija el perfil'),
  body('equipo').optional({ values: 'null' }).isString().trim().isLength({ max: 50 }).withMessage('Equipo no válido')
]
export const validarActualizarUsuarioActivos = [usuarioId, ...datosUsuario]
export const validarContrasenaUsuarioActivos = [usuarioId, contrasenaSegura()]
export const validarUsuarioId = usuarioId

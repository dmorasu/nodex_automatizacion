import { z } from "zod"

export const InicioSesionSchema = z.object({
  correoUsuario: z.string()
    .min(1, { message: "El correo es obligatorio" })
    .email({ message: "Correo no válido" }),
  contrasena: z.string()
    .min(1, { message: "La contraseña no puede ir vacía" })
})

export const ErrorRespuestaSchema = z.object({
  error: z.string()
})

export const ESTADOS_LINEA = ["ACTIVA", "PROXIMAMENTE", "INACTIVA"] as const
// Qué gestiona la línea: separa la portada en Inmuebles y Vehículos (AMBOS sale en los dos)
export const FLUJOS_LINEA = ["INMUEBLES", "VEHICULOS", "AMBOS"] as const
export type FlujoLinea = typeof FLUJOS_LINEA[number]
export const PERFILES_LINEA = ["COORDINADOR", "ANALISTA", "ABOGADO", "BANCO"] as const

// Línea tal como la ve el usuario en la portada (GET /activos/me)
export const LineaUsuarioSchema = z.object({
  id: z.number(),
  codigo: z.string(),
  nombre: z.string(),
  icono: z.string().nullable(),
  color: z.string().nullable(),
  // Sin flujo (línea creada antes del 2026-11-23 y aún sin ajustar) cuenta como Inmuebles
  flujo: z.enum(FLUJOS_LINEA).nullable().catch(null).transform(f => f ?? "INMUEBLES"),
  estado: z.enum(ESTADOS_LINEA),
  orden: z.number(),
  perfiles: z.array(z.string())
})

// Respuesta de GET /api/activos/me
export const SesionSchema = z.object({
  id: z.number(),
  nombreUsuario: z.string(),
  correoUsuario: z.string(),
  // Perfiles generales: ADMIN_GESTION_ACTIVOS, COORDINADOR_GESTION_ACTIVOS
  roles: z.array(z.string()),
  lineas: z.array(LineaUsuarioSchema),
  accesos: z.object({ tramites: z.boolean(), gastos: z.boolean() })
})

// GET /api/activos/lineas (administración)
export const LineaSchema = z.object({
  id: z.number(),
  codigo: z.string(),
  nombre: z.string(),
  icono: z.string().nullable(),
  color: z.string().nullable(),
  // Sin flujo (línea creada antes del 2026-11-23 y aún sin ajustar) cuenta como Inmuebles
  flujo: z.enum(FLUJOS_LINEA).nullable().catch(null).transform(f => f ?? "INMUEBLES"),
  estado: z.enum(ESTADOS_LINEA),
  orden: z.number(),
  operacionId: z.number().nullable(),
  clienteEmpresarialId: z.number().nullable(),
  operacion: z.object({ id: z.number(), nombreOperacion: z.string() }).nullable(),
  clienteEmpresarial: z.object({ id: z.number(), nombre: z.string() }).nullable(),
  totalPerfiles: z.number()
})

export const CatalogosSchema = z.object({
  operaciones: z.array(z.object({ id: z.number(), nombreOperacion: z.string() })),
  clientesEmpresariales: z.array(z.object({ id: z.number(), nombre: z.string() }))
})

// GET /api/activos/usuarios
export const UsuarioSchema = z.object({
  id: z.number(),
  nombreUsuario: z.string(),
  correoUsuario: z.string(),
  area: z.string().nullable(),
  gestionActivosTramites: z.boolean(),
  perfilesGenerales: z.array(z.string())
})

// GET /api/activos/usuarios-modulo: usuarios con perfil en alguna línea o perfil general
export const UsuarioModuloSchema = z.object({
  id: z.number(),
  nombreUsuario: z.string(),
  correoUsuario: z.string(),
  perfilesGenerales: z.array(z.string()),
  // Tiene perfiles de Trámites o Gastos: sus datos y su contraseña se cambian en esas apps
  otrasApps: z.boolean(),
  lineas: z.array(z.object({ lineaId: z.number(), linea: z.string(), inactiva: z.boolean(), perfil: z.enum(PERFILES_LINEA), equipo: z.string().nullable() })),
  minutosBloqueo: z.number()
})
export const UsuariosModuloSchema = z.object({
  usuarios: z.array(UsuarioModuloSchema),
  equiposPorLinea: z.record(z.string(), z.record(z.string(), z.string()))
})

// GET /api/activos/lineas/:id/perfiles
export const PerfilesLineaSchema = z.object({
  linea: z.object({ id: z.number(), codigo: z.string(), nombre: z.string(), estado: z.string() }),
  perfiles: z.array(z.object({
    id: z.number(),
    usuarioId: z.number(),
    perfil: z.enum(PERFILES_LINEA),
    equipo: z.string().nullable(),
    cargo: z.string().nullable(),
    ordenReparto: z.number().nullable(),
    usuario: z.object({ id: z.number(), nombreUsuario: z.string(), correoUsuario: z.string() })
  })),
  // Equipos fijos de la línea (código → nombre); null = el equipo se escribe libre
  equipos: z.record(z.string(), z.string()).nullable()
})

export type Sesion = z.infer<typeof SesionSchema>
export type LineaUsuario = z.infer<typeof LineaUsuarioSchema>
export type Linea = z.infer<typeof LineaSchema>
export type Catalogos = z.infer<typeof CatalogosSchema>
export type Usuario = z.infer<typeof UsuarioSchema>
export type PerfilesLinea = z.infer<typeof PerfilesLineaSchema>
export type UsuarioModulo = z.infer<typeof UsuarioModuloSchema>
export type PerfilLinea = (typeof PERFILES_LINEA)[number]
export type EstadoLinea = (typeof ESTADOS_LINEA)[number]

// Lo que devuelven las acciones de los formularios
export type Resultado<T = undefined> = { ok: true, datos?: T } | { ok: false, errores: string[] }

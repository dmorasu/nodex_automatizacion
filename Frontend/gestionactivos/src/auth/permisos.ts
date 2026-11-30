import type { EstadoLinea, FlujoLinea, PerfilLinea, Sesion } from "../schemas"

// Perfiles generales de Gestión de Activos (se asignan en Administración → Perfiles generales)
export const ADMIN = "ADMIN_GESTION_ACTIVOS"
export const COORDINADOR_GENERAL = "COORDINADOR_GESTION_ACTIVOS"

export const NOMBRES_PERFIL_GENERAL: Record<string, string> = {
  [ADMIN]: "Administrador Gestión Activos",
  [COORDINADOR_GENERAL]: "Coordinador Gestión Activos"
}

export const NOMBRES_PERFIL_LINEA: Record<PerfilLinea, string> = {
  COORDINADOR: "Coordinador",
  ANALISTA: "Analista",
  ABOGADO: "Abogado",
  BANCO: "Banco (consulta)"
}

export const NOMBRES_FLUJO_LINEA: Record<FlujoLinea, string> = {
  INMUEBLES: "Inmuebles",
  VEHICULOS: "Vehículos",
  AMBOS: "Inmuebles y vehículos"
}

export const NOMBRES_ESTADO_LINEA: Record<EstadoLinea, string> = {
  ACTIVA: "Activa",
  PROXIMAMENTE: "Próximamente",
  INACTIVA: "Inactiva"
}

export const esAdministrador = (sesion: Sesion) => sesion.roles.includes(ADMIN)

// Administración de líneas y perfiles: Administrador o Coordinador Gestión Activos
// (el servidor revisa lo mismo en cada llamada)
export const administraModulo = (sesion: Sesion) => esAdministrador(sesion) || sesion.roles.includes(COORDINADOR_GENERAL)

export const tieneAcceso = (sesion: Sesion) => administraModulo(sesion) || sesion.lineas.some(l => l.perfiles.length > 0)

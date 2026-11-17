// =====================================
// CONSTANTES DEL MÓDULO GESTIÓN DE ACTIVOS
// Los códigos son fijos (la lógica depende de ellos); los nombres visibles se cambian en la base.
// =====================================

// El módulo se enciende con MODULO_ACTIVOS=si. Con cualquier otro valor (producción hasta el
// ensayo) no se cargan sus modelos ni sus rutas, y el arranque queda igual al de antes del módulo
export const moduloActivosEncendido = () => process.env.MODULO_ACTIVOS === 'si'

// Estado de una línea de negocio en la portada: ACTIVA se puede trabajar, PROXIMAMENTE se ve
// apagada, INACTIVA no se muestra
export const ESTADOS_LINEA = {
  ACTIVA: 'ACTIVA',
  PROXIMAMENTE: 'PROXIMAMENTE',
  INACTIVA: 'INACTIVA'
} as const
export type EstadoLinea = typeof ESTADOS_LINEA[keyof typeof ESTADOS_LINEA]

// Perfiles por línea (activos_perfiles_linea). Los globales (ADMIN_GESTION_ACTIVOS y
// COORDINADOR_GESTION_ACTIVOS) están en gastos/constantes.ts con los demás perfiles de Nodex
export const PERFILES_LINEA = {
  COORDINADOR: 'COORDINADOR',
  ANALISTA: 'ANALISTA',
  ABOGADO: 'ABOGADO',
  BANCO: 'BANCO'
} as const
export type PerfilLinea = typeof PERFILES_LINEA[keyof typeof PERFILES_LINEA]
export const LISTA_PERFILES_LINEA: string[] = Object.values(PERFILES_LINEA)

// Equipos fijos por línea (código → nombre). En Inmuebles el código es el `grupo` de sus reglas
// (lib/datos/catalogos.ts EQUIPO_NOMBRE; sincronizarActividadesInmuebles revisa que coincidan).
// Las líneas sin lista aceptan el equipo como texto libre
export const EQUIPOS_POR_LINEA: Record<string, Record<string, string>> = {
  FINALIZACIONES_LEASING_INMUEBLES: {
    CONTACTO: 'Contacto con el locatario',
    ESCRITURACION: 'Escrituración y registro',
    JURIDICO: 'Jurídico',
    CATASTRO: 'Mutación catastral'
  }
}

// Las 8 líneas del catálogo (decisión del usuario, 2026-11-16). Daciones y Daciones en Pago son
// una sola por ahora. Solo se insertan si no existen: nombre, estado y orden se cambian en la app
export const LINEAS_INICIALES = [
  { codigo: 'FINALIZACIONES_LEASING_INMUEBLES', nombre: 'Finalizaciones Leasing Inmuebles', icono: 'building', estado: ESTADOS_LINEA.ACTIVA, orden: 1 },
  { codigo: 'FINALIZACIONES_LEASING_VEHICULOS', nombre: 'Finalizaciones Leasing Vehículos', icono: 'car', estado: ESTADOS_LINEA.PROXIMAMENTE, orden: 2 },
  { codigo: 'DACIONES_EN_PAGO', nombre: 'Daciones en Pago', icono: 'hand-coins', estado: ESTADOS_LINEA.PROXIMAMENTE, orden: 3 },
  { codigo: 'DIFERENTE_VIVIENDA', nombre: 'Diferente Vivienda', icono: 'store', estado: ESTADOS_LINEA.PROXIMAMENTE, orden: 4 },
  { codigo: 'HIPOTECARIO', nombre: 'Hipotecario', icono: 'home', estado: ESTADOS_LINEA.PROXIMAMENTE, orden: 5 },
  { codigo: 'VEHICULOS_DAVIVIENDA', nombre: 'Vehículos Davivienda', icono: 'truck', estado: ESTADOS_LINEA.PROXIMAMENTE, orden: 6 },
  { codigo: 'ESCRITURACION', nombre: 'Escrituración', icono: 'file-signature', estado: ESTADOS_LINEA.PROXIMAMENTE, orden: 7 },
  { codigo: 'LEASING_FINANCIERO', nombre: 'Leasing Financiero', icono: 'landmark', estado: ESTADOS_LINEA.PROXIMAMENTE, orden: 8 }
]

export const ESTADOS_CASO = {
  EN_TRAMITE: 'EN_TRAMITE',
  SUSPENDIDO: 'SUSPENDIDO',
  FINALIZADO: 'FINALIZADO',
  DESISTIDO: 'DESISTIDO'
} as const

// Quién tiene la pelota en cada actividad (base de los tiempos por actor)
export const RESPONSABLES_ACTIVIDAD = ['GPA', 'LOCATARIO', 'BANCO', 'NOTARIA', 'REGISTRO', 'CATASTRO'] as const

export const ORIGENES = {
  GPA: 'GPA',
  PORTAL: 'PORTAL',
  SISTEMA: 'SISTEMA'
} as const

export const ESTADOS_DOCUMENTO = {
  POR_REVISAR: 'POR_REVISAR',
  REVISADO: 'REVISADO',
  FALTA: 'FALTA',
  RECHAZADO: 'RECHAZADO'
} as const

export const ESTADOS_NOTIFICACION = {
  EN_COLA: 'EN_COLA',
  ENVIADO: 'ENVIADO',
  REBOTADO: 'REBOTADO',
  ERROR: 'ERROR',
  // MODO_ENSAYO sin CORREO_ENSAYO: no sale nada, pero queda constancia
  NO_ENVIADO_ENSAYO: 'NO_ENVIADO_ENSAYO'
} as const

// Lo que se crea desde el caso con los servicios de Trámites y Gastos (activos_vinculos)
export const TIPOS_VINCULO = {
  TRAMITE: 'TRAMITE',
  GASTO: 'GASTO',
  ANTICIPO: 'ANTICIPO'
} as const

// Colas propias del módulo: la cola "notifications" y su programador no se tocan
export const COLA_CORREOS_ACTIVOS = 'activos-correos'
export const COLA_PROGRAMADOR_ACTIVOS = 'activos-programador'

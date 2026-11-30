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

// Flujo de cada línea: qué se gestiona (inmuebles o vehículos). Separa las líneas en la portada y la carpeta
// de sus documentos en Azure. AMBOS = la línea atiende los dos (Clientes Particulares)
export const FLUJOS_LINEA = {
  INMUEBLES: 'INMUEBLES',
  VEHICULOS: 'VEHICULOS',
  AMBOS: 'AMBOS'
} as const
export type FlujoLinea = typeof FLUJOS_LINEA[keyof typeof FLUJOS_LINEA]

const { INMUEBLES, VEHICULOS, AMBOS } = FLUJOS_LINEA
const PROX = ESTADOS_LINEA.PROXIMAMENTE

// Catálogo de líneas (decisión del usuario, 2026-11-23: 21 líneas, separadas en Inmuebles y Vehículos;
// reemplaza las 8 del 2026-11-16). Solo se insertan las que faltan: nombre, estado y orden se cambian en la
// app. Los códigos de las líneas que ya existían no cambian (la lógica y las carpetas de Azure dependen de
// ellos): FINALIZACIONES_LEASING_INMUEBLES es «Día a Día», la única con su proceso construido
export const LINEAS_INICIALES = [
  { codigo: 'FINALIZACIONES_LEASING_INMUEBLES', nombre: 'Finalizaciones Leasing Día a Día', icono: 'building', flujo: INMUEBLES, estado: ESTADOS_LINEA.ACTIVA, orden: 1 },
  { codigo: 'FINALIZACIONES_LEASING_SANEAMIENTOS', nombre: 'Finalizaciones Leasing Saneamientos', icono: 'shield-check', flujo: INMUEBLES, estado: PROX, orden: 2 },
  { codigo: 'FINALIZACIONES_LEASING_VEHICULOS', nombre: 'Finalizaciones Leasing Traspasos Masivos', icono: 'layers', flujo: VEHICULOS, estado: PROX, orden: 3 },
  { codigo: 'FINALIZACIONES_SANEAMIENTOS_VEHICULOS', nombre: 'Finalizaciones Saneamientos', icono: 'wrench', flujo: VEHICULOS, estado: PROX, orden: 4 },
  { codigo: 'FINALIZACIONES_CASOS_ESPECIALES', nombre: 'Finalizaciones Casos Especiales', icono: 'sparkles', flujo: VEHICULOS, estado: PROX, orden: 5 },
  { codigo: 'POSTOBON', nombre: 'Postobón', icono: 'truck', flujo: VEHICULOS, estado: PROX, orden: 6 },
  { codigo: 'VEHICULOS_DAVIVIENDA', nombre: 'Davivienda Comercialización', icono: 'badge-dollar', flujo: VEHICULOS, estado: PROX, orden: 7 },
  { codigo: 'DAVIVIENDA_SANEAMIENTOS', nombre: 'Davivienda Saneamientos', icono: 'clipboard-check', flujo: VEHICULOS, estado: PROX, orden: 8 },
  { codigo: 'SUFI_JURIDICO', nombre: 'Sufi Jurídico', icono: 'scale', flujo: VEHICULOS, estado: PROX, orden: 9 },
  { codigo: 'SUFI_TRAMITES', nombre: 'Sufi Trámites', icono: 'car', flujo: VEHICULOS, estado: PROX, orden: 10 },
  { codigo: 'LEASING_FINANCIERO', nombre: 'Leasing Financiero', icono: 'landmark', flujo: INMUEBLES, estado: PROX, orden: 11 },
  { codigo: 'LEASING_HABITACIONAL', nombre: 'Leasing Habitacional', icono: 'home', flujo: INMUEBLES, estado: PROX, orden: 12 },
  { codigo: 'HIPOTECARIO', nombre: 'Crédito Hipotecario', icono: 'key', flujo: INMUEBLES, estado: PROX, orden: 13 },
  { codigo: 'DIFERENTE_VIVIENDA', nombre: 'Crédito Diferente de Vivienda', icono: 'store', flujo: INMUEBLES, estado: PROX, orden: 14 },
  { codigo: 'DACIONES_EN_PAGO', nombre: 'Daciones Pymes', icono: 'hand-coins', flujo: INMUEBLES, estado: PROX, orden: 15 },
  { codigo: 'DACIONES_EMPRESAS', nombre: 'Daciones Empresas', icono: 'briefcase', flujo: INMUEBLES, estado: PROX, orden: 16 },
  { codigo: 'ESCRITURACION', nombre: 'Escrituración', icono: 'file-signature', flujo: INMUEBLES, estado: PROX, orden: 17 },
  { codigo: 'PROCESOS_EJECUTIVOS_LEASING', nombre: 'Procesos Ejecutivos Leasing', icono: 'gavel', flujo: INMUEBLES, estado: PROX, orden: 18 },
  { codigo: 'PROCESOS_JURIDICOS_LH_IR', nombre: 'Procesos Jurídicos Admón. LH e IR', icono: 'scale', flujo: INMUEBLES, estado: PROX, orden: 19 },
  { codigo: 'COBROS_COACTIVOS', nombre: 'Cobros Coactivos', icono: 'receipt', flujo: INMUEBLES, estado: PROX, orden: 20 },
  { codigo: 'CLIENTES_PARTICULARES', nombre: 'Clientes Particulares', icono: 'users', flujo: AMBOS, estado: PROX, orden: 21 }
]

// Líneas que ya existían con el catálogo del 2026-11-16 (nombre y orden de entonces) → toman nombre, orden e
// ícono nuevos (decisión del usuario, 2026-11-23). Se aplica una sola vez: solo si la línea conserva nombre y
// orden de entonces (después ya no coinciden; si alguien la cambió en la app, no se pisa)
export const LINEAS_ANTERIORES: Record<string, { nombre: string, orden: number }> = {
  FINALIZACIONES_LEASING_INMUEBLES: { nombre: 'Finalizaciones Leasing Inmuebles', orden: 1 },
  FINALIZACIONES_LEASING_VEHICULOS: { nombre: 'Finalizaciones Leasing Vehículos', orden: 2 },
  DACIONES_EN_PAGO: { nombre: 'Daciones en Pago', orden: 3 },
  DIFERENTE_VIVIENDA: { nombre: 'Diferente Vivienda', orden: 4 },
  HIPOTECARIO: { nombre: 'Hipotecario', orden: 5 },
  VEHICULOS_DAVIVIENDA: { nombre: 'Vehículos Davivienda', orden: 6 },
  ESCRITURACION: { nombre: 'Escrituración', orden: 7 },
  LEASING_FINANCIERO: { nombre: 'Leasing Financiero', orden: 8 }
}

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

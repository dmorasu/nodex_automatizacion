import { Op } from 'sequelize'
import { db } from '../config/db'
import Roles from '../models/gastos/roles'
import UsuarioRoles from '../models/gastos/usuarioRoles'
import Usuarios from '../models/usuarios'
import { ROLES } from '../services/gastos/constantes'
import { LINEAS_ANTERIORES, LINEAS_INICIALES } from '../services/activos/constantes'
import type * as ConfiguracionInmuebles from '../services/activos/inmuebles/configuracion'

// =====================================
// AJUSTES DE ESQUEMA DE GESTIÓN DE ACTIVOS
// Idempotentes y solo agregan (se pueden correr en cada arranque).
// =====================================

// Error con el paso que falló, para que el log diga qué arreglar (connectDB solo imprime
// "Fallo la Conexion a la base de Datos" y esconde la causa)
export class ErrorEsquemaActivos extends Error {
  constructor(paso: string, causa: unknown) {
    super(`Gestión de Activos · ${paso}: ${causa instanceof Error ? causa.message : String(causa)}`)
    this.name = 'ErrorEsquemaActivos'
  }
}

const paso = async (nombre: string, fn: () => Promise<void>) => {
  try {
    await fn()
  } catch (error) {
    throw new ErrorEsquemaActivos(nombre, error)
  }
}

const columnasDe = async (tabla: string) => {
  try {
    return await db.getQueryInterface().describeTable(tabla)
  } catch {
    return null // la tabla aún no existe (base nueva: la crea sync)
  }
}

const agregarColumnas = async (tabla: string, nuevas: [string, string][]) => {
  const columnas = await columnasDe(tabla)
  if (!columnas) return
  for (const [columna, tipo] of nuevas) {
    if (!columnas[columna]) await db.query(`ALTER TABLE "${tabla}" ADD COLUMN "${columna}" ${tipo}`)
  }
}

// ── Antes de sync(), con el módulo encendido o apagado ──
// 2026-11-16 · Los modelos Clientes y Municipios ya declaran estas columnas, así que deben existir
// aunque el módulo esté apagado (si no, toda consulta a esas tablas fallaría). Son nulas y nadie
// las lee fuera del módulo
export const ajustarEsquemaNucleoActivos = async () => {
  // Tablas del módulo que ya existen: sus columnas nuevas van antes de sync(), porque sync() crea los
  // índices de los modelos también en tablas existentes y fallaría si la columna aún no está.
  // Con el módulo apagado no se cargan sus modelos y no se tocan
  if (process.env.MODULO_ACTIVOS === 'si') await paso('columnas nuevas de las tablas del módulo', columnasNuevasActivos)
  await paso('columnas nuevas de Clientes', () => agregarColumnas('Clientes', [
    ['correo', 'VARCHAR(255)'],
    ['tipoIdentificacion', 'VARCHAR(10)']
  ]))
  await paso('columnas nuevas de Municipios', () => agregarColumnas('Municipios', [
    ['codigoDane', 'VARCHAR(5)'],
    ['abreviatura', 'VARCHAR(10)']
  ]))
}

// ── Después de sync(), solo con MODULO_ACTIVOS=si ──

const ROLES_ACTIVOS = [
  { codigo: ROLES.ADMIN_GESTION_ACTIVOS, nombre: 'Administrador Gestión Activos', descripcion: 'Gestión de Activos: todo, incluso crear y desactivar líneas y dar perfiles por línea. No administra Trámites ni Gastos' },
  { codigo: ROLES.COORDINADOR_GESTION_ACTIVOS, nombre: 'Coordinador Gestión Activos', descripcion: 'Gestión de Activos: administra la operación de todas las líneas y da perfiles por línea; no crea ni desactiva líneas' }
]

const sembrarPerfiles = async () => {
  for (const rol of ROLES_ACTIVOS) {
    await Roles.findOrCreate({ where: { codigo: rol.codigo }, defaults: rol })
  }
}

// Solo se insertan las que faltan: nombre, estado y orden se cambian en la app y no se pisan.
// 2026-11-23 · Las líneas del catálogo anterior toman nombre, orden e ícono nuevos solo si conservan nombre y
// orden de entonces (idempotente: la segunda vez ya no coinciden), y el flujo solo si aún no tiene
const sembrarLineas = async () => {
  const ActivosLineas = db.model('ActivosLineas')
  for (const linea of LINEAS_INICIALES) {
    const [fila, creada] = await ActivosLineas.findOrCreate({ where: { codigo: linea.codigo }, defaults: linea })
    if (creada) continue
    const actual = fila.get() as { nombre: string, orden: number, flujo: string | null }
    const antes = LINEAS_ANTERIORES[linea.codigo]
    const cambios: Record<string, unknown> = {}
    if (antes && antes.nombre === actual.nombre && antes.orden === actual.orden && (antes.nombre !== linea.nombre || antes.orden !== linea.orden)) Object.assign(cambios, { nombre: linea.nombre, orden: linea.orden, icono: linea.icono })
    if (!actual.flujo) cambios.flujo = linea.flujo
    if (Object.keys(cambios).length) await fila.update(cambios)
  }
}

// El primer Administrador Gestión Activos sale de ACTIVOS_ADMIN_CORREOS (separados por coma).
// Variable propia: GASTOS_ADMIN_CORREOS no se toca, cada app tiene sus administradores
const asignarAdministradoresIniciales = async () => {
  const correos = (process.env.ACTIVOS_ADMIN_CORREOS ?? '')
    .split(',')
    .map(correo => correo.trim().toLowerCase())
    .filter(Boolean)
  if (!correos.length) return

  const admin = await Roles.findOne({ where: { codigo: ROLES.ADMIN_GESTION_ACTIVOS } })
  if (!admin) throw new Error('no existe el perfil ADMIN_GESTION_ACTIVOS')

  for (const correo of correos) {
    const usuario = await Usuarios.findOne({ where: { correoUsuario: { [Op.iLike]: correo } }, attributes: ['id'] })
    if (!usuario) {
      console.warn(`⚠️ ACTIVOS_ADMIN_CORREOS: no existe el usuario ${correo}`)
      continue
    }
    await UsuarioRoles.findOrCreate({ where: { usuarioId: usuario.id, rolId: admin.id } })
  }
}

// Si algo falla lanza ErrorEsquemaActivos: quien llama apaga el módulo y lo dice en el log
// 2026-11-16 · Etapa 2: cargo y horario de cada perfil (las reglas de Inmuebles los usan). La tabla
// la creó sync() en la etapa 0, por eso se agregan aquí
const columnasNuevasActivos = async () => {
  // 2026-11-23 · Flujo de la línea (Inmuebles, Vehículos o Ambos): portada y carpeta en Azure
  await agregarColumnas('activos_lineas', [['flujo', 'VARCHAR(20)']])
  await agregarColumnas('activos_perfiles_linea', [
    ['cargo', 'VARCHAR(100)'],
    ['horario', 'JSONB']
  ])
  // Etapa 2b: el caso, la gestión y el documento guardan el objeto de las reglas
  await agregarColumnas('activos_casos', [
    ['locatario', 'VARCHAR(255)'],
    ['documento', 'VARCHAR(30)'],
    ['version', 'INTEGER NOT NULL DEFAULT 0'],
    // Etapa 2c: indicadores precalculados para las listas
    ['derivados', 'JSONB'],
    ['derivados_fecha', 'DATE'],
    // Etapa 2d: cargue inicial del que vino el caso (para deshacerlo)
    ['cargue_id', 'INTEGER']
  ])
  await agregarColumnas('activos_gestiones', [['clave', 'VARCHAR(80)'], ['datos', 'JSONB']])
  await agregarColumnas('activos_documentos', [['clave', 'VARCHAR(120)'], ['datos', 'JSONB']])
  // Etapa 3: cada correo sabe de qué gestión del caso salió (para mostrar en la ficha si salió o rebotó)
  await agregarColumnas('activos_notificaciones', [['gestion_clave', 'VARCHAR(80)']])
  // Los índices únicos (caso_id, clave) los crea sync() desde los modelos, ya con las columnas
  // El archivo en Azure llega en la etapa 3: mientras tanto el documento queda registrado sin archivo
  const documentos = await columnasDe('activos_documentos')
  for (const columna of ['ruta_directorio', 'nombre_azure']) {
    if (documentos?.[columna] && !documentos[columna].allowNull) {
      await db.query(`ALTER TABLE activos_documentos ALTER COLUMN ${columna} DROP NOT NULL`)
    }
  }
  await db.query(`ALTER TABLE activos_casos ALTER COLUMN estado SET DEFAULT 'EN TRÁMITE'`)
  // El orden de las actividades admite decimales (las reglas ponen 21.5 entre la 21 y la 22). La tabla
  // es del módulo y aún no está en producción; ampliar de entero a decimal no pierde datos
  const actividades = await columnasDe('activos_actividades')
  if (actividades?.orden && actividades.orden.type === 'INTEGER') {
    await db.query('ALTER TABLE activos_actividades ALTER COLUMN orden TYPE DOUBLE PRECISION')
  }
}

export const prepararModuloActivos = async () => {
  await paso('perfiles globales', sembrarPerfiles)
  await paso('líneas de negocio', sembrarLineas)
  await paso('ACTIVOS_ADMIN_CORREOS', asignarAdministradoresIniciales)
  // Reglas de Inmuebles: catálogos desde la base, cambios de configuración reaplicados y reflejo de
  // sus actividades en activos_actividades
  await paso('reglas de Inmuebles', async () => {
    // require (y no import arriba): las reglas solo se cargan con el módulo encendido
    const { prepararInmuebles } = require('../services/activos/inmuebles/configuracion') as typeof ConfiguracionInmuebles
    await prepararInmuebles()
  })
}

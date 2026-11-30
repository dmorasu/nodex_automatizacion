import type { Documento } from './lib/dominio/tipos'

// Dónde está el archivo de un documento (sin dependencias: lo usan la persistencia, los correos y la
// subida). `archivoKey` dice en qué recurso compartido de Azure está:
//   · «activos:<carpeta>/<nombre>» → el de Gestión de Activos (ACTIVOS_AZURE_SHARE, desde 2026-11-23);
//   · «azure:<carpeta>/<nombre>»   → el de Trámites (documentos cargados antes de tener uno propio, o
//     si ACTIVOS_AZURE_SHARE no está configurada).
// Los documentos de los trámites del caso no se copian aquí: se leen del trámite (documentosTramites.ts)

export const PREFIJO_ARCHIVO = 'azure:'
export const PREFIJO_ACTIVOS = 'activos:'

// Mismo criterio que azureFileStorage.shareActivos (aquí sin importarlo: ese archivo exige Azure al cargar)
const conSharePropio = () => Boolean(process.env.ACTIVOS_AZURE_SHARE?.trim())

// Clave del archivo que se acaba de subir con subirArchivo(..., 'activos')
export const claveArchivo = (rutaDirectorio: string, nombreAzure: string) =>
  `${conSharePropio() ? PREFIJO_ACTIVOS : PREFIJO_ARCHIVO}${rutaDirectorio}/${nombreAzure}`

// Carpeta raíz de los documentos de Activos: en su propio recurso compartido no hace falta prefijo;
// en el de Trámites van dentro de «activos/» (ACTIVOS_AZURE_CARPETA) para no mezclarse
export const raizActivos = () => conSharePropio()
  ? ''
  : `${(process.env.ACTIVOS_AZURE_CARPETA?.trim() || 'activos').replace(/\/+$/, '')}/`

const MIME: Record<string, string> = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
}
export const extension = (nombre: string) => nombre.split('.').pop()?.toLowerCase() ?? ''
export const mimeDe = (nombre: string) => MIME[extension(nombre)] ?? 'application/octet-stream'

export const archivoDeDocumento = (d: Pick<Documento, 'archivoKey'>) => {
  const clave = d.archivoKey ?? ''
  const almacen = clave.startsWith(PREFIJO_ACTIVOS) ? 'activos' as const : clave.startsWith(PREFIJO_ARCHIVO) ? 'tramites' as const : null
  if (!almacen) return null
  const ruta = clave.slice(almacen === 'activos' ? PREFIJO_ACTIVOS.length : PREFIJO_ARCHIVO.length)
  const i = ruta.lastIndexOf('/')
  if (i <= 0) return null
  const nombreAzure = ruta.slice(i + 1)
  return { almacen, rutaDirectorio: ruta.slice(0, i), nombreAzure, tipoMime: mimeDe(nombreAzure) }
}

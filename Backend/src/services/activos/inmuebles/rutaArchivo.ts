import type { Documento } from './lib/dominio/tipos'

// Dónde está el archivo de un documento (sin dependencias: lo usan la persistencia, los correos y la
// subida). `archivoKey` = «azure:<carpeta>/<nombre en Azure>» (ver archivos.ts)

export const PREFIJO_ARCHIVO = 'azure:'

const MIME: Record<string, string> = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
}
export const extension = (nombre: string) => nombre.split('.').pop()?.toLowerCase() ?? ''
export const mimeDe = (nombre: string) => MIME[extension(nombre)] ?? 'application/octet-stream'

export const archivoDeDocumento = (d: Pick<Documento, 'archivoKey'>) => {
  if (!d.archivoKey?.startsWith(PREFIJO_ARCHIVO)) return null
  const ruta = d.archivoKey.slice(PREFIJO_ARCHIVO.length)
  const i = ruta.lastIndexOf('/')
  if (i <= 0) return null
  const nombreAzure = ruta.slice(i + 1)
  return { rutaDirectorio: ruta.slice(0, i), nombreAzure, tipoMime: mimeDe(nombreAzure) }
}

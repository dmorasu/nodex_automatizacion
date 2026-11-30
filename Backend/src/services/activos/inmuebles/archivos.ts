import ActivosCasos from '../../../models/activos/casos'
import ActivosAuditoria from '../../../models/activos/auditoria'
import ActivosLineas from '../../../models/activos/lineas'
import { ErrorGastos } from '../../gastos/errores'
import { eliminarArchivo, obtenerArchivo, subirArchivo } from '../../azureFileStorage'
import { nuevoId } from './lib/dominio/motor'
import { hoy } from './lib/dominio/calendario'
import { TIPO_DOC } from './lib/dominio/documentos'
import type { Caso, Documento } from './lib/dominio/tipos'
import { ejecutar } from './ejecutar'
import { leerCasosPorId, soloDigitos } from './persistencia'
import { exigirAcceso, exigirCargarDocumento, type Contexto } from './acceso'
import { archivoDeDocumento, claveArchivo, extension, raizActivos } from './rutaArchivo'

// =====================================
// ARCHIVOS DE LOS DOCUMENTOS DE INMUEBLES (etapa 3)
// Azure File Share, como el resto de Nodex. Reglas del diseño y del manual técnico:
//   · recurso compartido propio de Activos (ACTIVOS_AZURE_SHARE, 2026-11-23) con carpeta por flujo, línea
//     y contrato: <flujo>/<línea>/<contrato>/, ej. inmuebles/finalizaciones-leasing-inmuebles/123456/. La
//     línea va por su código (fijo), no por su nombre (se cambia en la app). El contrato es lo que comparten
//     los PRG: el documento cargado en un PRG se ve en los demás, con el mismo archivo;
//   · el soporte de radicación de la mutación es de cada PRG: …/<contrato>/<PRG>/;
//   · cada carga es una versión nueva (nunca se sobrescribe);
//   · PDF, JPG o PNG de hasta 10 MB; la minuta y los documentos que se trabajan en Word, también .doc
//     y .docx (igual que la pantalla del prototipo). Se revisa el contenido, no solo la extensión.
// El documento guarda en `archivoKey` «activos:<carpeta>/<nombre>» (ver rutaArchivo.ts; el prototipo
// guardaba ahí la clave de IndexedDB); la base lo copia a ruta_directorio y nombre_azure.
// =====================================

export const LIMITE_ARCHIVO = 10 * 1024 * 1024
const CON_WORD = ['minuta', 'minuta-notaria', 'escritura-firmada', 'formato-buen-registro']

// Firma de los primeros bytes de cada formato: un .exe renombrado a .pdf no pasa
const empieza = (b: Buffer, firma: number[]) => firma.every((x, i) => b[i] === x)
const contenidoValido = (ext: string, b: Buffer) => {
  if (ext === 'pdf') return empieza(b, [0x25, 0x50, 0x44, 0x46]) // %PDF
  if (ext === 'png') return empieza(b, [0x89, 0x50, 0x4e, 0x47])
  if (ext === 'jpg' || ext === 'jpeg') return empieza(b, [0xff, 0xd8, 0xff])
  if (ext === 'docx') return empieza(b, [0x50, 0x4b, 0x03, 0x04]) // zip
  if (ext === 'doc') return empieza(b, [0xd0, 0xcf, 0x11, 0xe0]) // OLE
  return false
}

// Carpeta de la línea («inmuebles/finalizaciones-leasing-inmuebles»). Código y flujo no cambian: se guardan
// en memoria
const carpetasLinea = new Map<number, string>()
const carpetaDeLinea = async (lineaId: number) => {
  const guardada = carpetasLinea.get(lineaId)
  if (guardada) return guardada
  const linea = await ActivosLineas.findByPk(lineaId, { attributes: ['codigo', 'flujo'] })
  if (!linea) throw new ErrorGastos('No existe la línea', 404)
  const slug = (texto: string) => texto.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const carpeta = `${slug(linea.flujo || 'INMUEBLES')}/${slug(linea.codigo)}`
  carpetasLinea.set(lineaId, carpeta)
  return carpeta
}

const carpetaDe = async (lineaId: number, caso: Caso, tipo: string) => {
  const contrato = soloDigitos(caso.contratos[0] ?? '') || caso.codigo
  const base = `${raizActivos()}${await carpetaDeLinea(lineaId)}/${contrato}`
  if (tipo !== 'soporte-mutacion') return base
  const prg = (caso.prgs.at(-1)?.prg ?? caso.codigo).replace(/[^\w-]/g, '')
  return `${base}/${prg}`
}

const casoPorCodigo = async (ctx: Contexto, codigo: string) => {
  const fila = await ActivosCasos.findOne({ where: { lineaId: ctx.lineaId, codigo }, attributes: ['id'] })
  if (!fila) throw new ErrorGastos('No existe el caso', 404)
  const [caso] = await leerCasosPorId([fila.id])
  return caso
}

export type ArchivoSubido = { buffer: Buffer, nombre: string }

// Sube el archivo y registra el documento en el caso (y en los PRG del contrato, como el prototipo).
// El archivo sube antes de la transacción (Azure no es transaccional); si las reglas rechazan el
// documento, se borra para no dejar huérfanos
export const subirDocumentoCaso = async (ctx: Contexto, usuarioId: string, codigo: string, tipoPedido: unknown, archivo: ArchivoSubido | undefined) => {
  const tipo = String(tipoPedido ?? '')
  exigirCargarDocumento(ctx, tipo)
  if (!archivo?.buffer?.length) throw new ErrorGastos('Adjunte el archivo')
  if (archivo.buffer.length > LIMITE_ARCHIVO) throw new ErrorGastos('El archivo puede pesar máximo 10 MB')
  const nombre = archivo.nombre.replace(/[\\/]/g, '_').trim().slice(0, 200) || 'archivo'
  const ext = extension(nombre)
  const permitidas = CON_WORD.includes(tipo) ? ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'] : ['pdf', 'jpg', 'jpeg', 'png']
  if (!permitidas.includes(ext)) throw new ErrorGastos(CON_WORD.includes(tipo) ? 'Solo Word, PDF, JPG o PNG' : 'Solo PDF, JPG o PNG')
  if (!contenidoValido(ext, archivo.buffer)) throw new ErrorGastos('El contenido del archivo no corresponde a su extensión')

  const caso = await casoPorCodigo(ctx, codigo)
  exigirAcceso(ctx, caso, 'gestion')
  const version = caso.documentos.filter(d => d.tipo === tipo && !d.id.includes('@')).length + 1
  const rutaDirectorio = await carpetaDe(ctx.lineaId, caso, tipo)
  const nombreAzure = `${tipo}_v${version}_${Date.now()}.${ext}`
  await subirArchivo(rutaDirectorio, nombreAzure, archivo.buffer, 'activos')

  const doc: Documento = {
    id: nuevoId('d'), tipo, nombreArchivo: nombre, tamanoKb: Math.max(1, Math.round(archivo.buffer.length / 1024)),
    origen: 'GPA', cargadoPor: usuarioId, fechaCarga: hoy(),
    // Como la pantalla del prototipo: lo que nadie revisa queda revisado al cargarlo
    estado: TIPO_DOC[tipo]?.revisa ? 'POR REVISAR' : 'REVISADO',
    archivoKey: claveArchivo(rutaDirectorio, nombreAzure)
  }
  try {
    return await ejecutar({ t: 'doc', codigo, doc }, undefined, (_op, casos) => {
      const c = casos.find(x => x.codigo === codigo)
      if (!c) throw new ErrorGastos('No existe el caso', 404)
      exigirAcceso(ctx, c, 'gestion')
    })
  } catch (error) {
    await eliminarArchivo(rutaDirectorio, nombreAzure, 'activos').catch(() => undefined)
    throw error
  }
}

// Documento que carga el locatario desde el portal (etapa 5): mismas reglas de archivo que la carga de GPA;
// queda «POR REVISAR» con origen PORTAL. El portal ya revisó que el caso sea del locatario y que el tipo
// sea uno de los que se le piden
export const subirDocumentoPortal = async (codigo: string, tipo: string, archivo: ArchivoSubido) => {
  if (!archivo.buffer?.length) throw new ErrorGastos('Adjunta el archivo')
  if (archivo.buffer.length > LIMITE_ARCHIVO) throw new ErrorGastos('El archivo supera 10 MB')
  const nombre = archivo.nombre.replace(/[\\/]/g, '_').trim().slice(0, 200) || 'archivo'
  const ext = extension(nombre)
  if (!['pdf', 'jpg', 'jpeg', 'png'].includes(ext)) throw new ErrorGastos('Formato no permitido. Usa PDF, JPG o PNG.')
  if (!contenidoValido(ext, archivo.buffer)) throw new ErrorGastos('El contenido del archivo no corresponde a su formato')
  const fila = await ActivosCasos.findOne({ where: { codigo }, attributes: ['id', 'lineaId'] })
  if (!fila) throw new ErrorGastos('No existe el caso', 404)
  const [caso] = await leerCasosPorId([fila.id])
  const version = caso.documentos.filter(d => d.tipo === tipo && !d.id.includes('@')).length + 1
  const rutaDirectorio = await carpetaDe(fila.lineaId, caso, tipo)
  const nombreAzure = `${tipo}_v${version}_${Date.now()}.${ext}`
  await subirArchivo(rutaDirectorio, nombreAzure, archivo.buffer, 'activos')
  const doc: Documento = {
    id: nuevoId('d'), tipo, nombreArchivo: nombre, tamanoKb: Math.max(1, Math.round(archivo.buffer.length / 1024)),
    origen: 'PORTAL', cargadoPor: 'portal', fechaCarga: hoy(), estado: 'POR REVISAR',
    archivoKey: claveArchivo(rutaDirectorio, nombreAzure)
  }
  try {
    return await ejecutar({ t: 'doc', codigo, doc })
  } catch (error) {
    await eliminarArchivo(rutaDirectorio, nombreAzure, 'activos').catch(() => undefined)
    throw error
  }
}

// Descarga desde la plataforma, con registro de quién descargó (el banco también puede: es consulta)
export const descargarDocumentoCaso = async (ctx: Contexto, usuarioId: number, codigo: string, docId: string, ip: string | null) => {
  const caso = await casoPorCodigo(ctx, codigo)
  exigirAcceso(ctx, caso, 'consulta')
  const doc = caso.documentos.find(d => d.id === docId)
  if (!doc) throw new ErrorGastos('El documento no existe en el caso', 404)
  const archivo = archivoDeDocumento(doc)
  if (!archivo) throw new ErrorGastos('Este documento no tiene archivo en la plataforma', 404)
  const contenido = await obtenerArchivo(archivo.rutaDirectorio, archivo.nombreAzure, archivo.almacen)
  await ActivosAuditoria.create({
    usuarioId, accion: 'descargar', entidad: 'activos_documentos', entidadId: `${codigo}/${docId}`.slice(0, 60),
    detalle: { linea: ctx.lineaId, tipo: doc.tipo, nombre: doc.nombreArchivo }, ip: ip?.slice(0, 60) ?? null
  })
  return { contenido, nombre: doc.nombreArchivo, tipo: archivo.tipoMime }
}

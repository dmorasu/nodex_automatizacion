import { Op } from 'sequelize'
import ActivosAuditoria from '../../../models/activos/auditoria'
import ActivosCasos from '../../../models/activos/casos'
import ActivosVinculos from '../../../models/activos/vinculos'
import DocumentoSolicitud from '../../../models/documentosSolicitud'
import { ErrorGastos } from '../../gastos/errores'
import { obtenerArchivo } from '../../azureFileStorage'
import { exigirAcceso, esBanco, type Contexto } from './acceso'
import { leerCasosPorId } from './persistencia'
import { mimeDe } from './rutaArchivo'
import { TIPOS_VINCULO } from '../constantes'

// =====================================
// DOCUMENTOS DE LOS TRÁMITES DEL CASO (2026-11-23, decisión del usuario)
// Cada archivo vive una sola vez: los del caso en el recurso compartido de Activos y los de un trámite
// en el de Trámites (DocumentosSolicitud). El caso no copia los del trámite: los lee de ahí cada vez,
// por su vínculo (activos_vinculos). Así lo que se sube o se borra en Trámites, venga del tramitador o
// de la pantalla de Trámites, se ve igual en el caso, y nada queda duplicado ni desactualizado.
// =====================================

export type DocumentoDeTramite = { id: number, nombre: string, tipo: string | null, tamanoKb: number, fecha: Date }

// Documentos de varios trámites a la vez (para la lista de lo creado desde el caso)
export const documentosDeTramites = async (tramiteIds: number[]) => {
  const porTramite = new Map<number, DocumentoDeTramite[]>()
  if (!tramiteIds.length) return porTramite
  const filas = await DocumentoSolicitud.findAll({
    where: { solicitudTramiteId: { [Op.in]: tramiteIds } },
    attributes: ['id', 'solicitudTramiteId', 'nombreOriginal', 'tipoDocumento', 'tamano', 'createdAt'],
    order: [['createdAt', 'DESC']]
  })
  for (const f of filas) {
    const lista = porTramite.get(f.solicitudTramiteId) ?? []
    lista.push({ id: f.id, nombre: f.nombreOriginal, tipo: f.tipoDocumento, tamanoKb: Math.max(1, Math.round(Number(f.tamano ?? 0) / 1024)), fecha: f.createdAt })
    porTramite.set(f.solicitudTramiteId, lista)
  }
  return porTramite
}

// Descarga desde el caso: el trámite debe estar vinculado al caso y el documento ser de ese trámite.
// El banco no ve lo creado desde el caso (igual que vinculosCaso). Queda registrado quién descargó
export const descargarDocumentoTramite = async (ctx: Contexto, usuarioId: number, codigo: string, tramiteId: number, docId: number, ip: string | null) => {
  if (esBanco(ctx) || !Number.isInteger(tramiteId) || !Number.isInteger(docId)) throw new ErrorGastos('El documento no existe', 404)
  const fila = await ActivosCasos.findOne({ where: { lineaId: ctx.lineaId, codigo }, attributes: ['id'] })
  if (!fila) throw new ErrorGastos('No existe el caso', 404)
  const [caso] = await leerCasosPorId([fila.id])
  exigirAcceso(ctx, caso, 'consulta')
  const vinculo = await ActivosVinculos.findOne({ where: { casoId: fila.id, tipo: TIPOS_VINCULO.TRAMITE, registroId: tramiteId }, attributes: ['id'] })
  if (!vinculo) throw new ErrorGastos('El trámite no es de este caso', 404)
  const doc = await DocumentoSolicitud.findOne({ where: { id: docId, solicitudTramiteId: tramiteId } })
  if (!doc) throw new ErrorGastos('El documento ya no está en el trámite', 404)
  const i = doc.rutaArchivo.lastIndexOf('/')
  const contenido = await obtenerArchivo(doc.rutaArchivo.slice(0, Math.max(i, 0)), doc.nombreArchivo, 'tramites')
  await ActivosAuditoria.create({
    usuarioId, accion: 'descargar', entidad: 'DocumentosSolicitud', entidadId: String(docId),
    detalle: { linea: ctx.lineaId, caso: codigo, tramite: tramiteId, nombre: doc.nombreOriginal }, ip: ip?.slice(0, 60) ?? null
  })
  return { contenido, nombre: doc.nombreOriginal, tipo: doc.tipoArchivo || mimeDe(doc.nombreArchivo) }
}

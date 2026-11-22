import { QueryTypes } from 'sequelize'
import { db } from '../../../config/db'
import ActivosVinculos from '../../../models/activos/vinculos'
import { eliminarArchivo, subirArchivo } from '../../azureFileStorage'
import { estadoModuloActivos } from '../estadoModulo'
import { ahora, hoy } from './lib/dominio/calendario'
import { nuevoId } from './lib/dominio/motor'
import type { Documento } from './lib/dominio/tipos'
import { ejecutar } from './ejecutar'
import { leerCasosPorId, soloDigitos } from './persistencia'
import { extension, PREFIJO_ARCHIVO } from './rutaArchivo'
import { TIPOS_VINCULO } from './vinculos'

// =====================================
// LO QUE VUELVE AL CASO DESDE TRÁMITES (etapa 4c, sección 6 del diseño)
// Trámites llama aquí después de confirmar su propia transacción (estadoTramite.ts y
// tramitadores/documentosTramite.ts, con require diferido y solo con MODULO_ACTIVOS=si). Nada de esto
// frena al trámite: si falla, queda en el log. Solo para trámites creados desde un caso (activos_vinculos).
//   · Trámite finalizado o desistido → gestión del sistema en la bitácora del caso.
//   · Documento que sube el tramitador → copia en los documentos del caso como «Otro documento»
//     (los tipos del tramitador no corresponden con los de Inmuebles: la analista lo ve con su nombre).
// =====================================

// Estados del trámite que se avisan en el caso (los que lo cierran)
const ESTADOS_AVISADOS = ['finalizado', 'desistido']
const LIMITE = 10 * 1024 * 1024
const PERMITIDAS = ['pdf', 'jpg', 'jpeg', 'png']

// El proceso debe tener el módulo listo (la API lo tiene; un proceso sin él no toca los casos)
const disponible = () => estadoModuloActivos().estado === 'LISTO'

// Casos (código) con el trámite vinculado: normalmente uno
const casosDelTramite = async (tramiteId: number) => {
  const vinculos = await ActivosVinculos.findAll({ where: { tipo: TIPOS_VINCULO.TRAMITE, registroId: tramiteId }, attributes: ['casoId'] })
  if (!vinculos.length) return []
  return leerCasosPorId([...new Set(vinculos.map(v => v.casoId))])
}

const registrar = (texto: string, error: unknown) =>
  console.error(`❌ Gestión de Activos (${texto}):`, error instanceof Error ? error.message : error)

export const alCambiarEstadoTramite = async (tramiteId: number, estado: string | null | undefined) => {
  if (!disponible() || !estado || !ESTADOS_AVISADOS.includes(estado.trim().toLowerCase())) return
  try {
    const casos = await casosDelTramite(tramiteId)
    if (!casos.length) return
    const [t] = await db.query<{ tipo: string | null }>(`
      SELECT tr."nombreTramite" AS tipo FROM "SolicitudTramites" s LEFT JOIN "Tramites" tr ON tr.id = s."tramiteId" WHERE s.id = :id`,
    { replacements: { id: tramiteId }, type: QueryTypes.SELECT })
    const comentario = `El trámite #${tramiteId}${t?.tipo ? ` (${t.tipo})` : ''} quedó ${estado.trim()} en Nodex Trámites.`
    for (const caso of casos) await ejecutar({ t: 'sistema', codigo: caso.codigo, comentario, fechaHora: ahora() })
  } catch (error) {
    registrar(`estado del trámite #${tramiteId}`, error)
  }
}

export type ArchivoTramite = { buffer: Buffer, nombre: string }

export const alSubirDocumentosTramite = async (tramiteId: number, tipoNombre: string, archivos: ArchivoTramite[]) => {
  if (!disponible() || !archivos.length) return
  try {
    const casos = await casosDelTramite(tramiteId)
    for (const caso of casos) {
      // Misma carpeta por contrato de los documentos de Inmuebles (archivos.ts)
      const carpeta = `${(process.env.ACTIVOS_AZURE_CARPETA?.trim() || 'activos').replace(/\/+$/, '')}/inmuebles/${soloDigitos(caso.contratos[0] ?? '') || caso.codigo}`
      for (const archivo of archivos) {
        const ext = extension(archivo.nombre)
        // Lo que el caso no admite (otros formatos o más de 10 MB) se queda solo en el trámite
        if (!PERMITIDAS.includes(ext) || archivo.buffer.length > LIMITE) continue
        const nombre = `Trámite #${tramiteId} · ${tipoNombre} - ${archivo.nombre}`.replace(/[\\/]/g, '_').slice(0, 200)
        const nombreAzure = `tramite${tramiteId}_${Date.now()}_${Math.round(Math.random() * 1e6)}.${ext}`
        await subirArchivo(carpeta, nombreAzure, archivo.buffer)
        const doc: Documento = {
          id: nuevoId('d'), tipo: 'otro', nombreArchivo: nombre, tamanoKb: Math.max(1, Math.round(archivo.buffer.length / 1024)),
          origen: 'GPA', cargadoPor: 'sistema', fechaCarga: hoy(), estado: 'REVISADO',
          archivoKey: `${PREFIJO_ARCHIVO}${carpeta}/${nombreAzure}`
        }
        try {
          await ejecutar({ t: 'doc', codigo: caso.codigo, doc })
        } catch (error) {
          await eliminarArchivo(carpeta, nombreAzure).catch(() => undefined)
          throw error
        }
      }
    }
  } catch (error) {
    registrar(`documentos del trámite #${tramiteId}`, error)
  }
}

// Para el detalle del trámite en Nodex Trámites: «Viene del caso COD123 · Finalizaciones Leasing Inmuebles»
export const casoDeTramite = async (tramiteId: number) => {
  if (!disponible()) return null
  const [fila] = await db.query<{ codigo: string, contrato: string | null, linea: string }>(`
    SELECT c.codigo, c.datos->'contratos'->>0 AS contrato, l.nombre AS linea
    FROM activos_vinculos v
    JOIN activos_casos c ON c.id = v.caso_id
    JOIN activos_lineas l ON l.id = c.linea_id
    WHERE v.tipo = :tipo AND v.registro_id = :id
    ORDER BY v.id LIMIT 1`, { replacements: { tipo: TIPOS_VINCULO.TRAMITE, id: tramiteId }, type: QueryTypes.SELECT })
  return fila ?? null
}

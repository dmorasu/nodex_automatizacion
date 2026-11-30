import { QueryTypes } from 'sequelize'
import { db } from '../../../config/db'
import ActivosVinculos from '../../../models/activos/vinculos'
import { estadoModuloActivos } from '../estadoModulo'
import { ahora } from './lib/dominio/calendario'
import { ejecutar } from './ejecutar'
import { leerCasosPorId } from './persistencia'
import { TIPOS_VINCULO } from './vinculos'

// =====================================
// LO QUE VUELVE AL CASO DESDE TRÁMITES (etapa 4c, sección 6 del diseño)
// Trámites llama aquí después de confirmar su propia transacción (estadoTramite.ts y
// tramitadores/documentosTramite.ts, con require diferido y solo con MODULO_ACTIVOS=si). Nada de esto
// frena al trámite: si falla, queda en el log. Solo para trámites creados desde un caso (activos_vinculos).
//   · Trámite finalizado o desistido → gestión del sistema en la bitácora del caso.
//   · Documento que sube el tramitador → gestión del sistema en la bitácora. El archivo no se copia
//     (2026-11-23): el caso lo lee del trámite (documentosTramites.ts).
// =====================================

// Estados del trámite que se avisan en el caso (los que lo cierran)
const ESTADOS_AVISADOS = ['finalizado', 'desistido']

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

// Documentos que sube el tramitador al trámite: no se copian al caso (el caso los lee del trámite,
// documentosTramites.ts); queda una gestión del sistema en la bitácora para que la analista se entere
export const alSubirDocumentosTramite = async (tramiteId: number, tipoNombre: string, nombres: string[]) => {
  if (!disponible() || !nombres.length) return
  try {
    const casos = await casosDelTramite(tramiteId)
    const lista = nombres.slice(0, 5).join(', ') + (nombres.length > 5 ? ` y ${nombres.length - 5} más` : '')
    const comentario = `El trámite #${tramiteId} recibió ${nombres.length === 1 ? 'un documento' : `${nombres.length} documentos`} (${tipoNombre}): ${lista}. Se ven en la pestaña de trámites del caso.`
    for (const caso of casos) await ejecutar({ t: 'sistema', codigo: caso.codigo, comentario, fechaHora: ahora() })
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

import { QueryTypes } from 'sequelize'
import { db } from '../../../config/db'
import ActivosNotificacionesVistas from '../../../models/activos/notificacionesVistas'
import { coordina, esBanco, type Contexto } from './acceso'
import { idDeNodex } from './usuarios'
import { ErrorGastos } from '../../gastos/errores'

// =====================================
// CAMPANA DE NOTIFICACIONES DE INMUEBLES (2026-11-17)
// La pantalla arma casi todas las novedades con los casos que ya tiene (documentos del portal, casos que
// le llegaron, llamadas del día). Del servidor salen solo los correos que rebotaron o no salieron, que no
// viajan con el caso, y hasta cuándo vio la persona las novedades (activos_notificaciones_vistas).
// =====================================

// Una novedad vieja ya no es novedad: se miran los últimos 30 días
const DIAS = 30

type CorreoConProblema = { id: number, casoCodigo: string, plantilla: string | null, estado: string, error: string | null, fecha: string }

export const novedades = async (ctx: Contexto, usuarioId: number) => {
  if (esBanco(ctx)) throw new ErrorGastos('Sin permiso', 403)
  // La coordinación ve los de toda la línea; cada persona, los de sus casos
  const propios = !coordina(ctx)
  const analista = idDeNodex(ctx.usuario?.id)
  if (propios && !analista) return { vistoHasta: null, correos: [] }
  const correos = await db.query<CorreoConProblema>(`
    SELECT n.id, c.codigo AS "casoCodigo", n.plantilla, n.estado, n.error, n.updated_at AS fecha
    FROM activos_notificaciones n
    JOIN activos_casos c ON c.id = n.caso_id
    WHERE n.linea_id = :linea AND n.estado IN ('REBOTADO', 'ERROR')
      AND n.updated_at >= now() - make_interval(days => :dias)
      ${propios ? 'AND c.analista_id = :analista' : ''}
    ORDER BY n.updated_at DESC
    LIMIT 50`, { replacements: { linea: ctx.lineaId, dias: DIAS, analista }, type: QueryTypes.SELECT })
  const visto = await ActivosNotificacionesVistas.findOne({ where: { usuarioId, lineaId: ctx.lineaId }, attributes: ['vistoHasta'] })
  return { vistoHasta: visto?.vistoHasta ?? null, correos }
}

/** «Marcar todo como visto»: lo que llegó hasta ahora deja de salir como nuevo. */
export const marcarVistas = async (ctx: Contexto, usuarioId: number) => {
  if (esBanco(ctx)) throw new ErrorGastos('Sin permiso', 403)
  const vistoHasta = new Date()
  await ActivosNotificacionesVistas.upsert({ usuarioId, lineaId: ctx.lineaId, vistoHasta }, { conflictFields: ['usuario_id', 'linea_id'] as never })
  return { vistoHasta }
}

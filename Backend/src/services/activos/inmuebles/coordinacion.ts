import { Op as Sq } from 'sequelize'
import { db } from '../../../config/db'
import { ErrorGastos } from '../../gastos/errores'
import ActivosCambiosConfig from '../../../models/activos/cambiosConfig'
import ActivosMovimientosEquipo from '../../../models/activos/movimientosEquipo'
import ActivosPerfilesLinea from '../../../models/activos/perfilesLinea'
import { EQUIPOS_POR_LINEA } from '../constantes'
import { hoy } from './lib/dominio/calendario'
import type { MetaMensual, MovimientoEquipo } from './lib/dominio/tipos'
import { CODIGO_LINEA_INMUEBLES } from './actividades'
import { exigirCoordinacion, type Contexto } from './acceso'

// =====================================
// COORDINACIÓN DE INMUEBLES (etapa 2e, parte 2)
// Lo que el prototipo guardaba como operaciones del store y el servidor aún no tenía:
//   · metas mensuales por persona y fecha de corte de facturas de cada mes: quedan como registros en
//     activos_cambios_config (tipo 'meta' y 'corte-factura'), igual que el prototipo los guardaba
//     como operaciones; la última de cada persona y mes es la vigente. No se borran (son el historial);
//   · equipos: decisión del usuario (2026-11-17): la coordinación mueve a SUS personas entre equipos
//     y las retira desde Configuración; crear personas, cambiar perfiles y pasar la coordinación se
//     hace solo en Administración. Retirar deja la persona en la línea sin equipo (deja de recibir
//     casos y su nombre sigue en el historial). Cada movimiento queda en activos_movimientos_equipo.
// =====================================

const mesValido = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v)
const fechaValida = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))

export const fijarMeta = async (ctx: Contexto, porId: number, cuerpo: Record<string, unknown>) => {
  exigirCoordinacion(ctx)
  const usuarioId = String(cuerpo.usuarioId ?? '')
  if (!ctx.usuarios.some(u => u.id === usuarioId)) throw new ErrorGastos('La persona no tiene perfil en la línea')
  if (!mesValido(cuerpo.mes)) throw new ErrorGastos('Mes no válido')
  const valor = Number(cuerpo.valor)
  const sugerida = Number(cuerpo.sugerida)
  if (!Number.isInteger(valor) || valor < 0 || valor > 100_000) throw new ErrorGastos('Meta no válida')
  const meta: MetaMensual = { usuarioId, mes: cuerpo.mes, valor, sugerida: Number.isFinite(sugerida) ? Math.round(sugerida) : valor, porId: String(porId), fecha: hoy() }
  await ActivosCambiosConfig.create({ lineaId: ctx.lineaId, tipo: 'meta', area: 'metas', cambio: meta, resumen: null, porId })
  return meta
}

export const fijarCorteFactura = async (ctx: Contexto, porId: number, cuerpo: Record<string, unknown>) => {
  exigirCoordinacion(ctx)
  if (!mesValido(cuerpo.mes) || !fechaValida(cuerpo.fecha)) throw new ErrorGastos('Mes o fecha no válidos')
  const corte = { mes: cuerpo.mes, fecha: cuerpo.fecha }
  await ActivosCambiosConfig.create({ lineaId: ctx.lineaId, tipo: 'corte-factura', area: 'facturacion', cambio: corte, resumen: null, porId })
  return corte
}

const EQUIPOS = Object.keys(EQUIPOS_POR_LINEA[CODIGO_LINEA_INMUEBLES])

export const moverEquipo = async (ctx: Contexto, porId: number, cuerpo: Record<string, unknown>) => {
  exigirCoordinacion(ctx)
  const usuarioId = Number(cuerpo.usuarioId)
  const accion = cuerpo.accion === 'RETIRAR' ? 'RETIRAR' : cuerpo.accion === 'AGREGAR' ? 'AGREGAR' : null
  const motivo = typeof cuerpo.motivo === 'string' ? cuerpo.motivo.trim().slice(0, 300) || null : null
  if (!accion) throw new ErrorGastos('Acción no válida')
  return db.transaction(async transaction => {
    // Perfil de trabajo de la persona en la línea (no el de Coordinador)
    const perfiles = await ActivosPerfilesLinea.findAll({ where: { lineaId: ctx.lineaId, usuarioId, activo: true }, transaction, lock: transaction.LOCK.UPDATE })
    const perfil = perfiles.find(p => p.perfil !== 'COORDINADOR') ?? perfiles[0]
    if (!perfil) throw new ErrorGastos('La persona no tiene perfil en la línea: se agrega en Administración', 404)
    let equipo: string
    if (accion === 'AGREGAR') {
      equipo = String(cuerpo.grupo ?? '')
      if (!EQUIPOS.includes(equipo)) throw new ErrorGastos('Equipo no válido')
      if (perfil.perfil === 'BANCO') throw new ErrorGastos('El perfil Banco no hace parte de los equipos')
      // Contacto reparte por orden: quien entra sin orden queda al final
      let ordenReparto = perfil.ordenReparto
      if (equipo === 'CONTACTO' && !ordenReparto) {
        const max = await ActivosPerfilesLinea.max<number, ActivosPerfilesLinea>('ordenReparto', { where: { lineaId: ctx.lineaId, equipo: 'CONTACTO', activo: true, id: { [Sq.ne]: perfil.id } }, transaction })
        ordenReparto = (max ?? 0) + 1
      }
      await perfil.update({ equipo, ordenReparto }, { transaction })
    } else {
      if (!perfil.equipo) throw new ErrorGastos('La persona no está en ningún equipo')
      equipo = perfil.equipo
      await perfil.update({ equipo: null }, { transaction })
    }
    const fila = await ActivosMovimientosEquipo.create({ lineaId: ctx.lineaId, usuarioId, equipo, accion, fecha: hoy(), porId, motivo }, { transaction })
    return movimientoDeFila(fila)
  })
}

export const movimientoDeFila = (m: ActivosMovimientosEquipo): MovimientoEquipo => ({
  id: String(m.id), usuarioId: String(m.usuarioId), grupo: m.equipo as MovimientoEquipo['grupo'], accion: m.accion as MovimientoEquipo['accion'],
  fecha: m.fecha, porId: m.porId ? String(m.porId) : '', motivo: m.motivo ?? undefined
})

// Para /referencias: metas, cortes y movimientos vigentes
export const datosCoordinacion = async (lineaId: number) => {
  const [registros, movimientos] = await Promise.all([
    ActivosCambiosConfig.findAll({ where: { lineaId, tipo: { [Sq.in]: ['meta', 'corte-factura'] } }, order: [['id', 'ASC']] }),
    ActivosMovimientosEquipo.findAll({ where: { lineaId }, order: [['id', 'ASC']] })
  ])
  const cortes: Record<string, string> = {}
  for (const r of registros.filter(x => x.tipo === 'corte-factura')) {
    const c = r.cambio as { mes: string, fecha: string }
    cortes[c.mes] = c.fecha
  }
  return {
    // Todas, en orden: las reglas (metaDe) toman la última de cada persona y mes
    metas: registros.filter(x => x.tipo === 'meta').map(x => x.cambio as unknown as MetaMensual),
    cortesFactura: cortes,
    movimientosEquipo: movimientos.map(movimientoDeFila)
  }
}

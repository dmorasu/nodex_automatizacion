import type { Request, Response } from 'express'
import { Op, WhereOptions, literal } from 'sequelize'
import CuentasCobro from '../../models/gastos/cuentasCobro'
import CuentasCobroGastos from '../../models/gastos/cuentasCobroGastos'
import EstadosCuentaCobro from '../../models/gastos/estadosCuentaCobro'
import TrazabilidadCuentasCobro from '../../models/gastos/trazabilidadCuentasCobro'
import Contabilizaciones from '../../models/gastos/contabilizaciones'
import SolicitudesGasto from '../../models/gastos/solicitudesGasto'
import Terceros from '../../models/gastos/terceros'
import Bolsas from '../../models/gastos/bolsas'
import Reintegros from '../../models/gastos/reintegros'
import DocumentosGasto from '../../models/gastos/documentosGasto'
import TiposDocumentoGasto from '../../models/gastos/tiposDocumentoGasto'
import Usuarios from '../../models/usuarios'
import Operaciones from '../../models/operaciones'
import { db } from '../../config/db'
import { generarExcelCuentasCobro } from '../../services/gastos/excelCuentasCobro'
import {
  actualizarCuenta,
  agregarGastos,
  anularCuenta,
  crearCuenta,
  estadosCuenta,
  legalizarCuenta,
  quitarLinea,
  reversarLegalizacion
} from '../../services/gastos/cuentasCobro'
import { ROLES_TESORERIA_OPERATIVA, ESTADOS_CUENTA_COBRO, ROLES } from '../../services/gastos/constantes'
import { ErrorGastos } from '../../services/gastos/errores'
import { ATRIBUTOS_USUARIO, esAdmin, responderError } from './utilidades'

const ATRIBUTOS_ESTADO = ['id', 'codigo', 'nombre']

const ATRIBUTOS_LISTADO = ['id', 'numeroCuentaCobro', 'tipo', 'fechaRadicacion', 'totalFacturas', 'totalCuatroXMil', 'totalLegalizado', 'fechaLegalizacion', 'observacion', 'createdAt']
const INCLUDES_LISTADO = [
  { model: EstadosCuentaCobro, attributes: ATRIBUTOS_ESTADO },
  { model: Usuarios, as: 'creador', attributes: ATRIBUTOS_USUARIO },
  // Contabilidad ve en lo contabilizado el documento y la fecha
  {
    model: Contabilizaciones,
    attributes: ['contabilizado', 'documentoContable', 'fechaContabilizacion'],
    include: [{ model: Usuarios, as: 'contabilizador', attributes: ATRIBUTOS_USUARIO }]
  }
]

// Filtros del listado y su Excel
const condicionesCuentas = async (req: Request) => {
  const busqueda = String(req.query.busqueda ?? '').trim()
  const condiciones: WhereOptions[] = []
  // Varios estados separados por coma (Legalización, Tesorería y las vistas de Contabilidad)
  if (req.query.estado) {
    const codigos = String(req.query.estado).split(',')
    condiciones.push({ estadoId: { [Op.in]: await Promise.all(codigos.map(codigo => estadosCuenta.id(codigo as never))) } })
  }
  // Número de la cuenta o código de uno de sus gastos
  if (busqueda) {
    condiciones.push({
      [Op.or]: [
        { numeroCuentaCobro: { [Op.iLike]: `%${busqueda}%` } },
        { id: { [Op.in]: literal(`(SELECT l.cuenta_cobro_id FROM gastos_cuentas_cobro_gastos l JOIN gastos_solicitudes g ON g.id = l.solicitud_gasto_id WHERE g.codigo ILIKE ${db.escape(`%${busqueda}%`)})`) } }
      ]
    })
  }
  if (req.query.tipo) condiciones.push({ tipo: String(req.query.tipo) })
  if (req.query.bolsaId) {
    condiciones.push({ id: { [Op.in]: literal(`(SELECT l.cuenta_cobro_id FROM gastos_cuentas_cobro_gastos l JOIN gastos_solicitudes g ON g.id = l.solicitud_gasto_id WHERE g.bolsa_id = ${Number(req.query.bolsaId)})`) } })
  }
  // Rango de la fecha de radicación
  if (req.query.desde) condiciones.push({ fechaRadicacion: { [Op.gte]: String(req.query.desde) } })
  if (req.query.hasta) condiciones.push({ fechaRadicacion: { [Op.lte]: String(req.query.hasta) } })
  // Bandeja de Contabilidad: sin los borradores que ya contabilizó (siguen en Borrador hasta legalizarse)
  if (req.query.porContabilizar === 'si') {
    condiciones.push({ id: { [Op.notIn]: literal('(SELECT cuenta_cobro_id FROM gastos_contabilizaciones WHERE contabilizado)') } })
  }
  // Ya contabilizadas (también los borradores contabilizados que esperan a Legalización)
  if (req.query.contabilizada === 'si') {
    condiciones.push({ id: { [Op.in]: literal('(SELECT cuenta_cobro_id FROM gastos_contabilizaciones WHERE contabilizado)') } })
  }
  return condiciones
}

export class CuentasCobroController {

  // GET /cuentas-cobro?estado=A,B&busqueda=&tipo=&bolsaId=&desde=&hasta=&porContabilizar=si&contabilizada=si&pagina=&tamano=
  static getAll = async (req: Request, res: Response) => {
    try {
      const pagina = Number(req.query.pagina ?? 1)
      const tamano = Math.min(Number(req.query.tamano ?? 20), 200)

      const { count, rows } = await CuentasCobro.findAndCountAll({
        where: { [Op.and]: await condicionesCuentas(req) },
        attributes: ATRIBUTOS_LISTADO,
        include: [
          ...INCLUDES_LISTADO,
          // Bolsa de cada gasto: la lista muestra a qué bolsa(s) corresponde la cuenta (2026-11-11)
          {
            model: CuentasCobroGastos,
            attributes: ['id'],
            include: [{ model: SolicitudesGasto, attributes: ['id'], include: [{ model: Bolsas, attributes: ['id', 'nombre'] }] }]
          }
        ],
        order: [['id', 'DESC']],
        limit: tamano,
        offset: (pagina - 1) * tamano,
        distinct: true
      })

      res.json({
        total: count,
        pagina,
        tamano,
        registros: rows.map(cuenta => {
          const { lineas, ...datos } = cuenta.toJSON()
          const bolsas = [...new Set(lineas.map((l: any) => l.solicitudGasto?.bolsa?.nombre).filter(Boolean))].sort() as string[]
          return { ...datos, cantidadGastos: lineas.length, bolsas }
        })
      })
    } catch (error) {
      responderError(res, error)
    }
  }

  // GET /cuentas-cobro/exportar (mismos filtros del listado, hasta 5.000): hoja de cuentas como la
  // tabla de la pantalla y hoja con cada gasto de cada cuenta (pedido del usuario, 2026-12-02)
  static exportar = async (req: Request, res: Response) => {
    try {
      const cuentas = await CuentasCobro.findAll({
        where: { [Op.and]: await condicionesCuentas(req) },
        attributes: ATRIBUTOS_LISTADO,
        include: [
          ...INCLUDES_LISTADO,
          {
            model: CuentasCobroGastos,
            attributes: ['id', 'valorFactura', 'cuatroXMil', 'valorLegalizado', 'tieneFacturaReal', 'identificacionTerceroReal', 'nombreTerceroReal'],
            include: [{
              model: SolicitudesGasto,
              attributes: ['id', 'codigo', 'conceptoPago', 'placa', 'matriculaInmobiliaria', 'valorRealmentePagado', 'fechaPago', 'numeroFactura', 'numeroEgreso'],
              include: [
                { model: Bolsas, attributes: ['id', 'nombre'] },
                { model: Terceros, attributes: ['identificacion', 'nombre'] },
                { model: Operaciones, attributes: ['nombreOperacion', 'centroDeCostos'] }
              ]
            }]
          }
        ],
        order: [['id', 'DESC'], [{ model: CuentasCobroGastos, as: 'lineas' }, 'id', 'ASC']],
        limit: 5000
      })
      const fecha = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      res.setHeader('Content-Disposition', `attachment; filename="cuentas-de-cobro-${fecha}.xlsx"`)
      res.send(generarExcelCuentasCobro(cuentas))
    } catch (error) {
      responderError(res, error)
    }
  }

  static getById = async (req: Request, res: Response) => {
    try {
      const cuenta = await CuentasCobro.findByPk(Number(req.params.id), {
        include: [
          { model: EstadosCuentaCobro, attributes: ATRIBUTOS_ESTADO },
          { model: Usuarios, as: 'creador', attributes: ATRIBUTOS_USUARIO },
          { model: Contabilizaciones, attributes: ['contabilizado', 'documentoContable', 'fechaContabilizacion'] },
          {
            model: CuentasCobroGastos,
            include: [{
              model: SolicitudesGasto,
              attributes: ['id', 'codigo', 'conceptoPago', 'placa', 'matriculaInmobiliaria', 'valorRealmentePagado', 'fechaPago'],
              include: [
                { model: Terceros, attributes: ['id', 'identificacion', 'nombre'] },
                { model: Bolsas, attributes: ['id', 'nombre'] },
                { model: Reintegros, attributes: ['id', 'valorReintegro'] }
              ]
            }]
          },
          {
            model: TrazabilidadCuentasCobro,
            include: [
              { model: EstadosCuentaCobro, as: 'estadoNuevo', attributes: ['codigo', 'nombre'] },
              { model: Usuarios, attributes: ATRIBUTOS_USUARIO }
            ]
          }
        ],
        order: [
          [{ model: CuentasCobroGastos, as: 'lineas' }, 'id', 'ASC'],
          [{ model: TrazabilidadCuentasCobro, as: 'trazabilidad' }, 'createdAt', 'ASC']
        ]
      })

      if (!cuenta) throw new ErrorGastos('La cuenta de cobro no existe', 404)

      const documentos = await DocumentosGasto.findAll({
        where: { cuentaCobroId: cuenta.id },
        attributes: ['id', 'nombreOriginal', 'tipoArchivo', 'rotacion', 'tamano', 'subidoPor', 'createdAt'],
        include: [
          { model: TiposDocumentoGasto, attributes: ['id', 'nombre'] },
          { model: Usuarios, attributes: ATRIBUTOS_USUARIO }
        ],
        order: [['createdAt', 'DESC']]
      })

      const enBorrador = cuenta.estado.codigo === ESTADOS_CUENTA_COBRO.BORRADOR
      const esLegalizacion = req.roles?.includes(ROLES.LEGALIZACION) || esAdmin(req)
      const esTesoreria = (req.roles ?? []).some(rol => ROLES_TESORERIA_OPERATIVA.includes(rol))

      res.json({
        ...cuenta.toJSON(),
        documentos,
        permisos: {
          // Armar la cuenta (datos, gastos, documentos, anular): solo Legalización
          editar: enBorrador && esLegalizacion,
          // Marcarla como legalizada: Legalización o Tesorería
          legalizar: enBorrador && (esLegalizacion || esTesoreria),
          // Anular: no si Contabilidad ya la contabilizó en borrador (2026-11-11)
          anular: enBorrador && esLegalizacion && !cuenta.contabilizacion?.contabilizado,
          subirDocumentos: esLegalizacion && cuenta.estado.codigo !== ESTADOS_CUENTA_COBRO.ANULADA,
          // Reversar la legalización: Legalización (o Admin), mientras no esté contabilizada
          reversar: esLegalizacion && cuenta.estado.codigo === ESTADOS_CUENTA_COBRO.LEGALIZADA && !cuenta.contabilizacion?.contabilizado
        }
      })
    } catch (error) {
      responderError(res, error)
    }
  }

  static create = async (req: Request, res: Response) => {
    try {
      const cuenta = await crearCuenta(req.body, req.usuario.id)
      res.status(201).json({ id: cuenta.id })
    } catch (error) {
      responderError(res, error)
    }
  }

  static update = async (req: Request, res: Response) => {
    try {
      await actualizarCuenta(Number(req.params.id), req.body)
      res.json('Cuenta de cobro actualizada')
    } catch (error) {
      responderError(res, error)
    }
  }

  // POST /cuentas-cobro/:id/gastos  { gastoIds: [...] }
  static agregarGastos = async (req: Request, res: Response) => {
    try {
      await agregarGastos(Number(req.params.id), req.body.gastoIds, req.usuario.id)
      res.json(`${req.body.gastoIds.length} gasto(s) agregado(s)`)
    } catch (error) {
      responderError(res, error)
    }
  }

  static quitarLinea = async (req: Request, res: Response) => {
    try {
      await quitarLinea(Number(req.params.id), Number(req.params.lineaId), req.usuario.id)
      res.json('Gasto retirado de la cuenta de cobro')
    } catch (error) {
      responderError(res, error)
    }
  }

  // POST /cuentas-cobro/:id/legalizar  { fechaRadicacion? }
  static legalizar = async (req: Request, res: Response) => {
    try {
      await legalizarCuenta(Number(req.params.id), req.body.fechaRadicacion ?? null, req.usuario.id)
      res.json('Cuenta de cobro legalizada')
    } catch (error) {
      responderError(res, error)
    }
  }

  // POST /cuentas-cobro/:id/reversar  { motivo }
  static reversar = async (req: Request, res: Response) => {
    try {
      await reversarLegalizacion(Number(req.params.id), req.body.motivo, req.usuario.id)
      res.json('Legalización reversada: la cuenta de cobro volvió a Borrador')
    } catch (error) {
      responderError(res, error)
    }
  }

  static anular = async (req: Request, res: Response) => {
    try {
      await anularCuenta(Number(req.params.id), req.body.motivo, req.usuario.id)
      res.json('Cuenta de cobro anulada')
    } catch (error) {
      responderError(res, error)
    }
  }
}

import type { Request, Response } from 'express'
import { Op } from 'sequelize'
import Anticipos from '../../models/gastos/anticipos'
import TrazabilidadAnticipos from '../../models/gastos/trazabilidadAnticipos'
import ClientesEmpresariales from '../../models/gastos/clientesEmpresariales'
import Terceros from '../../models/gastos/terceros'
import Bolsas from '../../models/gastos/bolsas'
import DocumentosGasto from '../../models/gastos/documentosGasto'
import TiposDocumentoGasto from '../../models/gastos/tiposDocumentoGasto'
import SolicitudesGasto from '../../models/gastos/solicitudesGasto'
import EstadosGasto from '../../models/gastos/estadosGasto'
import Operaciones from '../../models/operaciones'
import Usuarios from '../../models/usuarios'
import {
  actualizarAnticipo, anularAnticipo, confirmarAnticipos, contarAnticipos, crearAnticipo, editarAnticipoComoAdmin, facturarSolicitudes,
  listarAnticipos, marcarNovedad, saldoDelCliente
} from '../../services/gastos/anticipos'
import { notificarAnticiposConfirmados, notificarNovedadAnticipo, notificarSolicitudesFacturadas } from '../../services/gastos/notificacionesAnticipos'
import { archivosPorSolicitud } from '../../middleware/gastos/uploadDocumentosGasto'
import { CLASES_ANTICIPO, ESTADOS_ANTICIPO, ROLES } from '../../services/gastos/constantes'
import { ErrorGastos } from '../../services/gastos/errores'
import { excelReporteAnticipos, reporteAnticipos } from '../../services/gastos/reporteAnticipos'

const filtrosReporte = (req: Request) => ({
  desde: req.query.desde ? String(req.query.desde) : null,
  hasta: req.query.hasta ? String(req.query.hasta) : null
})
import { ATRIBUTOS_USUARIO, esAdmin, puedeVerTodos, responderError } from './utilidades'

// Quien no puede ver el anticipo recibe 404 (no se revela que existe).
// Lo ven quien lo creó y cualquier rol del módulo de gastos.
export const obtenerAnticipoConAcceso = async (req: Request, id: number) => {
  const anticipo = await Anticipos.findByPk(id)
  if (!anticipo || (!puedeVerTodos(req) && anticipo.creadoPor !== req.usuario.id)) {
    throw new ErrorGastos('El anticipo no existe', 404)
  }
  return anticipo
}

// El creador corrige mientras esté por confirmar o con novedad; el administrador, en cualquier estado
const ESTADOS_CORREGIBLES: string[] = [ESTADOS_ANTICIPO.POR_CONFIRMAR, ESTADOS_ANTICIPO.NOVEDAD]

const esCreadorOAdmin = (req: Request, anticipo: Anticipos) => anticipo.creadoPor === req.usuario.id || esAdmin(req)
const esContabilidad = (req: Request) => esAdmin(req) || (req.roles ?? []).includes(ROLES.CONTABILIDAD)

const archivos = (req: Request) => (req.files ?? []) as Express.Multer.File[]

export class AnticiposController {

  // GET /anticipos?alcance=mios|todos&clase=&estado=A,B&tipo=&bolsaId=&busqueda=&pagina=&tamano=
  static listar = async (req: Request, res: Response) => {
    try {
      const soloMios = req.query.alcance !== 'todos' || !puedeVerTodos(req)
      res.json(await listarAnticipos({
        creadoPor: soloMios ? req.usuario.id : null,
        clase: (req.query.clase as string) || null,
        estado: (req.query.estado as string) || null,
        tipo: (req.query.tipo as string) || null,
        bolsaId: Number(req.query.bolsaId) || null,
        busqueda: (req.query.busqueda as string) || null,
        pagina: Number(req.query.pagina) || 1,
        tamano: Number(req.query.tamano) || 20
      }))
    } catch (error) {
      responderError(res, error)
    }
  }

  // GET /anticipos/reporte?desde=&hasta= → por centro de costos: facturado, por facturar y anticipos
  // (base, IVA y total). Lo ven todos, con lo de toda la empresa (decisión del usuario)
  static reporte = async (req: Request, res: Response) => {
    try {
      const { centros, totales } = await reporteAnticipos(filtrosReporte(req))
      res.json({ centros, totales })
    } catch (error) {
      responderError(res, error)
    }
  }

  // GET /anticipos/reporte/exportar?desde=&hasta= → Excel con el resumen y el detalle
  static exportarReporte = async (req: Request, res: Response) => {
    try {
      const buffer = await excelReporteAnticipos(filtrosReporte(req))
      const fecha = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      res.setHeader('Content-Disposition', `attachment; filename="anticipos-por-centro-de-costos-${fecha}.xlsx"`)
      res.send(Buffer.from(buffer as ArrayBuffer))
    } catch (error) {
      responderError(res, error)
    }
  }

  // GET /anticipos/resumen → pendientes para la pantalla de inicio
  static resumen = async (req: Request, res: Response) => {
    try {
      const [porConfirmar, porFacturar, conNovedad, confirmadosSinGasto] = await Promise.all([
        esContabilidad(req) ? contarAnticipos(ESTADOS_ANTICIPO.POR_CONFIRMAR, { clase: CLASES_ANTICIPO.ANTICIPO }) : Promise.resolve(0),
        esContabilidad(req) ? contarAnticipos(ESTADOS_ANTICIPO.POR_CONFIRMAR, { clase: CLASES_ANTICIPO.FACTURA }) : Promise.resolve(0),
        // Anticipos y solicitudes de factura devueltos al usuario
        contarAnticipos(ESTADOS_ANTICIPO.NOVEDAD, { creadoPor: req.usuario.id }),
        // Confirmados de los que aún no se ha creado ningún gasto
        Anticipos.count({
          where: {
            creadoPor: req.usuario.id,
            clase: CLASES_ANTICIPO.ANTICIPO,
            estado: ESTADOS_ANTICIPO.CONFIRMADO,
            id: { [Op.notIn]: Anticipos.sequelize!.literal('(SELECT g.anticipo_id FROM gastos_solicitudes g WHERE g.anticipo_id IS NOT NULL)') }
          }
        })
      ])
      res.json({ porConfirmar, porFacturar, conNovedad, confirmadosSinGasto })
    } catch (error) {
      responderError(res, error)
    }
  }

  static detalle = async (req: Request, res: Response) => {
    try {
      const { id } = await obtenerAnticipoConAcceso(req, Number(req.params.id))
      const anticipo = (await Anticipos.findByPk(id, {
        include: [
          { model: Terceros, attributes: ['id', 'tipoIdentificacion', 'identificacion', 'nombre', 'telefono', 'direccion', 'ciudad', 'correo'] },
          { model: ClientesEmpresariales, attributes: ['id', 'nombre'] },
          { model: Bolsas, attributes: ['id', 'nombre', 'tipo'] },
          { model: Operaciones, attributes: ['id', 'nombreOperacion', 'centroDeCostos'] },
          { model: Usuarios, as: 'creador', attributes: ATRIBUTOS_USUARIO },
          { model: Usuarios, as: 'confirmador', attributes: ATRIBUTOS_USUARIO },
          { model: TrazabilidadAnticipos, include: [{ model: Usuarios, attributes: ATRIBUTOS_USUARIO }] },
          {
            model: DocumentosGasto,
            attributes: ['id', 'nombreOriginal', 'tipoArchivo', 'rotacion', 'tamano', 'subidoPor', 'createdAt'],
            include: [{ model: TiposDocumentoGasto, attributes: ['id', 'codigo', 'nombre'] }, { model: Usuarios, attributes: ATRIBUTOS_USUARIO }]
          },
          {
            model: SolicitudesGasto,
            attributes: ['id', 'codigo', 'conceptoPago', 'valorSolicitadoPago', 'valorProgramado', 'valorRealmentePagado', 'fechaPago', 'createdAt'],
            include: [{ model: EstadosGasto, attributes: ['codigo', 'nombre'] }]
          }
        ],
        order: [
          [{ model: TrazabilidadAnticipos, as: 'trazabilidad' }, 'createdAt', 'ASC'],
          [{ model: DocumentosGasto, as: 'documentos' }, 'createdAt', 'DESC'],
          [{ model: SolicitudesGasto, as: 'gastos' }, 'createdAt', 'ASC']
        ]
      }))!

      const editable = [ESTADOS_ANTICIPO.POR_CONFIRMAR, ESTADOS_ANTICIPO.NOVEDAD].includes(anticipo.estado as 'NOVEDAD')
      const confirmado = anticipo.estado === ESTADOS_ANTICIPO.CONFIRMADO || anticipo.estado === ESTADOS_ANTICIPO.FACTURADO
      const esAnticipo = anticipo.clase === CLASES_ANTICIPO.ANTICIPO

      res.json({
        ...anticipo.toJSON(),
        // Saldo del cliente en la bolsa (todos sus anticipos menos sus gastos)
        saldoCliente: confirmado ? await saldoDelCliente(anticipo.bolsaId, anticipo.clienteId) : null,
        permisos: {
          editar: (esCreadorOAdmin(req, anticipo) && editable) || esAdmin(req),
          // Fuera de por confirmar / con novedad la edición es del administrador: pide motivo y,
          // si ya entró el dinero, deja corregir el valor recibido, el recibo de caja o la factura
          edicionAdmin: esAdmin(req) && !editable,
          anular: esCreadorOAdmin(req, anticipo) && editable,
          revisar: esContabilidad(req) && anticipo.estado === ESTADOS_ANTICIPO.POR_CONFIRMAR,
          // Las solicitudes de factura no generan gastos
          crearGasto: esCreadorOAdmin(req, anticipo) && esAnticipo && confirmado
        }
      })
    } catch (error) {
      responderError(res, error)
    }
  }

  // POST /anticipos  (multipart: datos = JSON, archivos[] = soporte de la consignación)
  static crear = async (req: Request, res: Response) => {
    try {
      const anticipo = await crearAnticipo(req.body, archivos(req), req.usuario.id)
      res.status(201).json({ id: anticipo.id, codigo: anticipo.codigo })
    } catch (error) {
      responderError(res, error)
    }
  }

  // PUT /anticipos/:id  (multipart; archivos opcionales). Con novedad, vuelve a Contabilidad
  static actualizar = async (req: Request, res: Response) => {
    try {
      const anticipo = await obtenerAnticipoConAcceso(req, Number(req.params.id))
      if (!esCreadorOAdmin(req, anticipo)) throw new ErrorGastos('Solo quien registró el anticipo puede corregirlo', 403)

      // El administrador corrige en cualquier estado (con motivo; el estado no cambia)
      if (esAdmin(req) && !ESTADOS_CORREGIBLES.includes(anticipo.estado)) {
        await editarAnticipoComoAdmin(anticipo.id, req.body, archivos(req), req.usuario.id)
        return res.json({ id: anticipo.id, reenviado: false })
      }

      const { reenviado } = await actualizarAnticipo(anticipo.id, req.body, archivos(req), req.usuario.id)
      res.json({ id: anticipo.id, reenviado })
    } catch (error) {
      responderError(res, error)
    }
  }

  static anular = async (req: Request, res: Response) => {
    try {
      const anticipo = await obtenerAnticipoConAcceso(req, Number(req.params.id))
      if (!esCreadorOAdmin(req, anticipo)) throw new ErrorGastos('Solo quien registró el anticipo puede anularlo', 403)

      await anularAnticipo(anticipo.id, req.body.motivo, req.usuario.id)
      res.json('Anticipo anulado')
    } catch (error) {
      responderError(res, error)
    }
  }

  // POST /anticipos/:id/novedad  { motivo } — Contabilidad lo devuelve al creador
  static novedad = async (req: Request, res: Response) => {
    try {
      const anticipo = await marcarNovedad(Number(req.params.id), req.body.motivo, req.usuario.id)
      void notificarNovedadAnticipo(anticipo.id)
      res.json(anticipo.clase === CLASES_ANTICIPO.FACTURA ? 'Solicitud devuelta al creador con la novedad' : 'Anticipo devuelto al creador con la novedad')
    } catch (error) {
      responderError(res, error)
    }
  }

  // POST /anticipos/confirmar  { anticipos: [{ id, valorRecibido, reciboCaja, observacion }] }
  static confirmar = async (req: Request, res: Response) => {
    try {
      const ids = await confirmarAnticipos(req.body.anticipos, req.usuario.id)
      void notificarAnticiposConfirmados(ids)
      res.json({ confirmados: ids.length })
    } catch (error) {
      responderError(res, error)
    }
  }

  // POST /anticipos/facturar  (multipart: datos = { solicitudes: [{ id, valorRecibido, numeroFactura, observacion }] },
  // pdf_<id> y xml_<id> = la factura de cada una). Confirma el pago y factura en un solo paso
  static facturar = async (req: Request, res: Response) => {
    try {
      const ids = await facturarSolicitudes(req.body.solicitudes, archivosPorSolicitud(req), req.usuario.id)
      void notificarSolicitudesFacturadas(ids)
      res.json({ facturadas: ids.length })
    } catch (error) {
      responderError(res, error)
    }
  }
}

// ── Clientes empresariales (catálogo; los administra el Admin en Catálogos) ──
export class ClientesEmpresarialesController {

  // GET /clientes-empresariales?todos=si (con inactivos, para administrarlos)
  static listar = async (req: Request, res: Response) => {
    try {
      res.json(await ClientesEmpresariales.findAll({
        where: req.query.todos === 'si' ? {} : { activo: true },
        attributes: ['id', 'nombre', 'activo'],
        order: [['nombre', 'ASC']]
      }))
    } catch (error) {
      responderError(res, error)
    }
  }
}

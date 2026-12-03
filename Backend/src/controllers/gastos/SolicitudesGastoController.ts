import type { Request, Response } from 'express'
import { Op, Order, WhereOptions, col, fn, literal, where } from 'sequelize'
import SolicitudesGasto from '../../models/gastos/solicitudesGasto'
import EstadosGasto from '../../models/gastos/estadosGasto'
import TiposGasto from '../../models/gastos/tiposGasto'
import FormasPago from '../../models/gastos/formasPago'
import Terceros from '../../models/gastos/terceros'
import Bolsas from '../../models/gastos/bolsas'
import TrazabilidadGastos from '../../models/gastos/trazabilidadGastos'
import DocumentosGasto from '../../models/gastos/documentosGasto'
import TiposDocumentoGasto from '../../models/gastos/tiposDocumentoGasto'
import Operaciones from '../../models/operaciones'
import Tramitador from '../../models/tramitador'
import Usuarios from '../../models/usuarios'
import Reintegros from '../../models/gastos/reintegros'
import EstadosReintegro from '../../models/gastos/estadosReintegro'
import CuentasCobroGastos from '../../models/gastos/cuentasCobroGastos'
import CuentasCobro from '../../models/gastos/cuentasCobro'
import EstadosCuentaCobro from '../../models/gastos/estadosCuentaCobro'
import FacturasGasto from '../../models/gastos/facturasGasto'
import FacturasDetalleGasto from '../../models/gastos/facturasDetalleGasto'
import SoporteTramitador, { ESTADOS_SOPORTE } from '../../models/tramitadores/soporteTramitador'
import ArchivoSoporte from '../../models/tramitadores/archivoSoporte'
import { actualizarGasto, anularGasto, crearGasto } from '../../services/gastos/solicitudesGasto'
import { INCLUDES_REPORTE, libroDeGastos } from '../../services/gastos/reportes'
import { editarGastoComoAdmin } from '../../services/gastos/edicionAdmin'
import { registrarFactura } from '../../services/gastos/facturas'
import { anularGastoDelLote, anularGastoPagado } from '../../services/gastos/pagos'
import { anularGastoDeCuenta } from '../../services/gastos/cuentasCobro'
import { codigoEstadoGasto, idEstadoGasto, CodigoEstadoGasto } from '../../services/gastos/estadosGasto'
import { ESTADOS_GASTO, ESTADOS_REEMBOLSO_CAJA, ESTADOS_SIN_PAGO, PARAMETROS, ROLES } from '../../services/gastos/constantes'
import { ErrorGastos } from '../../services/gastos/errores'
import { notificarGastosCreados, notificarReintegroSolicitado } from '../../services/gastos/notificacionesGastos'
import { ATRIBUTOS_USUARIO, esAdmin, esAuxiliarCaja, idsTiposCertificados, puedeGestionarFactura, puedeVerTodos, responderError, soloCertificados, veTodosLosGastos } from './utilidades'
import { anularGastoCaja, cajaDelUsuario, ESTADOS_ANULABLES_CAJA, revisarTopeCaja } from '../../services/gastos/cajaMenor'
import { notificarTopeCaja } from '../../services/gastos/notificacionesGastos'
import LegalizacionesCaja from '../../models/gastos/legalizacionesCaja'
import LegalizacionesCajaFacturas from '../../models/gastos/legalizacionesCajaFacturas'
import { solicitarReintegroDesdeTramite } from '../../services/gastos/reintegroDesdeTramite'
import ReembolsosCaja from '../../models/gastos/reembolsosCaja'
import SolicitudTramites from '../../models/solicitudTramites'
import Anticipos from '../../models/gastos/anticipos'
import { creadoresPermitidos, usuariosDeMiArea } from '../../middleware/auth'
import { avisoSaldoCliente, saldoDelCliente } from '../../services/gastos/anticipos'
import { obtenerAnticipoConAcceso } from './AnticiposController'
import { tiposDocumentoDelGasto } from '../../services/gastos/tiposDocumento'
import { programacionDelGasto } from '../../services/gastos/programacionPago'
import { obtenerParametro } from '../../services/gastos/parametros'

// Gastos de anticipos: saldo del cliente en la bolsa y lo que tiene por pagar (incluido este
// gasto), para avisar en Tesorería y en Dirección de Negocio si no le alcanza. null si no es de anticipo.
// `tabla` = alias del gasto en la consulta ("gastos" cuando va incluido en un lote)
export const atributosSaldoAnticipo = (tabla = 'SolicitudesGasto'): [ReturnType<typeof literal>, string][] => [
  [literal(`(
    SELECT COALESCE(SUM(m.valor), 0) FROM gastos_anticipos a
    JOIN gastos_movimientos_bolsa m ON m.bolsa_id = a.bolsa_id AND m.cliente_id = a.cliente_id
    WHERE a.id = "${tabla}"."anticipo_id"
  )`), 'saldoClienteAnticipo'],
  [literal(`(
    SELECT COALESCE(SUM(COALESCE(g2.valor_programado, g2.valor_solicitado_pago)), 0)
    FROM gastos_anticipos a
    JOIN gastos_anticipos a2 ON a2.bolsa_id = a.bolsa_id AND a2.cliente_id = a.cliente_id
    JOIN gastos_solicitudes g2 ON g2.anticipo_id = a2.id
    JOIN gastos_estados_gasto e2 ON e2.id = g2.estado_id AND e2.codigo IN ('SOLICITADO', 'PROGRAMADO', 'APROBADO_PAGO')
    WHERE a.id = "${tabla}"."anticipo_id"
  )`), 'comprometidoClienteAnticipo']
]

// Quién gestiona un gasto (editar, anular, subir documentos): su creador, los roles del módulo
// (Tesorería - Certificados solo las compras de certificados) o la auxiliar de la caja menor del gasto
export const puedeGestionarGasto = async (req: Request, gasto: SolicitudesGasto) => {
  if (gasto.creadoPor === req.usuario.id) return true
  if (soloCertificados(req)) return (await idsTiposCertificados()).includes(gasto.tipoGastoId)
  if (puedeVerTodos(req)) return true
  return esAuxiliarCaja(req) && (await cajaDelUsuario(req.usuario.id))?.id === gasto.bolsaId
}

// Busca el gasto y verifica que el usuario pueda usarlo.
// Para solo ver (soloLectura) también sirven los gastos que crearon los de su área (los encuentra
// al buscar) y Torre de control de Gastos ve cualquiera. A quien no puede se le responde 404
// (no se revela que existe).
export const obtenerGastoConAcceso = async (req: Request, id: number, { soloLectura = false } = {}) => {
  const gasto = await SolicitudesGasto.findByPk(id)
  const puede = gasto && (
    await puedeGestionarGasto(req, gasto) ||
    (soloLectura && veTodosLosGastos(req)) ||
    (soloLectura && (await usuariosDeMiArea(req)).includes(gasto.creadoPor))
  )
  if (!puede) throw new ErrorGastos('El gasto no existe', 404)
  return gasto
}

const esCreadorOAdmin = (req: Request, gasto: SolicitudesGasto) =>
  gasto.creadoPor === req.usuario.id || esAdmin(req)

const INCLUDES_BASE = [
  { model: EstadosGasto, attributes: ['id', 'codigo', 'nombre'] },
  { model: TiposGasto, attributes: ['id', 'codigo', 'nombre'] },
  { model: Operaciones, attributes: ['id', 'nombreOperacion', 'centroDeCostos'] },
  { model: Bolsas, attributes: ['id', 'nombre'] },
  { model: Usuarios, as: 'creador', attributes: ATRIBUTOS_USUARIO }
]

const INCLUDES_LISTADO = [
  ...INCLUDES_BASE,
  { model: Terceros, attributes: ['id', 'identificacion', 'nombre'] },
  { model: FacturasGasto, attributes: ['id', 'numeroFactura', 'valorFactura', 'cuatroXMil', 'valorLegalizado'] },
  { model: Tramitador, attributes: ['id', 'nombreTramitador', 'identificacion'] },
  // Caja menor: lo que registró Tesorería al legalizar (bandejas de caja menor)
  { model: LegalizacionesCaja, attributes: ['id', 'numeroFactura', 'fechaFactura', 'beneficiario', 'quienLegaliza', 'valorSoporte', 'diferencia', 'reembolsoCajaId'] },
  { model: Anticipos, attributes: ['id', 'codigo'] }
]

// Seguimiento desde la app de tramitadores, para Legalización:
// · soporteTramitador: estado del último documento de factura que subió el tramitador
// · estadoTramite: estado actual del trámite en Nodex Trámites
// · reporteRealizado: estado del último reporte "realizado" del tramitador (PENDIENTE / REVISADO)
const ATRIBUTOS_SEGUIMIENTO_TRAMITADOR: [ReturnType<typeof literal>, string][] = [
  [literal(`(
    SELECT s.estado FROM tramitadores_soportes s
    WHERE s.solicitud_gasto_id = "SolicitudesGasto"."id" AND s.tipo = 'FACTURA'
    ORDER BY s.created_at DESC LIMIT 1
  )`), 'soporteTramitador'],
  // Estado actual del trámite; si no lo tiene (trámites viejos o cargados), el último de su historial
  [literal(`(
    SELECT COALESCE(
      e."nombreEstado",
      (SELECT e2."nombreEstado" FROM "EstadosTramites" et JOIN "Estados" e2 ON e2.id = et."estadoId"
       WHERE et."solicitudTramiteId" = t.id ORDER BY et."createdAt" DESC LIMIT 1),
      'Sin Iniciar'
    ) FROM "SolicitudTramites" t
    LEFT JOIN "Estados" e ON e.id = t."estadoActualTramite"
    WHERE t.id = "SolicitudesGasto"."solicitud_tramite_id"
  )`), 'estadoTramite'],
  [literal(`(
    SELECT r.estado FROM tramitadores_reportes_realizado r
    WHERE r.solicitud_tramite_id = "SolicitudesGasto"."solicitud_tramite_id"
    ORDER BY r.created_at DESC LIMIT 1
  )`), 'reporteRealizado']
]

// Factura subida por el tramitador desde su app (pendiente de revisión o aprobada)
const CON_FACTURA_TRAMITADOR = `EXISTS (
  SELECT 1 FROM tramitadores_soportes s
  WHERE s.solicitud_gasto_id = "SolicitudesGasto"."id" AND s.tipo = 'FACTURA' AND s.estado IN ('PENDIENTE', 'APROBADO')
)`

const desdeBogota = (fecha: string) => new Date(`${fecha}T00:00:00-05:00`)
const hastaBogota = (fecha: string) => new Date(`${fecha}T23:59:59.999-05:00`)

// Filtros del listado de gastos (bandejas de cada módulo y panel de administración):
//  alcance=mios|todos · estado · pagados=si (todo lo ya pagado) · tipoGastoId · bolsaId · operacionId
//  tramitadorId · creadoPor · reembolsable=si|no · sinCuentaCobro=si · soporteTramitador=si|no
//  conTramite=si|no · reintegroPendiente=si · desde/hasta (creación) · pagoDesde/pagoHasta · busqueda
//  cajaMenor=si|no (gastos que salen de una caja menor)
//  codigoBpr · placa · matricula (contienen el texto, sin importar mayúsculas, espacios ni guiones)
//  Sin rol (o en "mis gastos") se ven los propios; al buscar o filtrar por operación, también los
//  que crearon los de su misma área
export const condicionesListado = async (req: Request) => {
  const q = req.query
  const condiciones: WhereOptions[] = []

  // Sin rol solo se ven los propios, aunque pida "todos". La auxiliar de caja menor ve los de su caja
  let alcance: WhereOptions | null = null
  if (q.alcance === 'todos' && !veTodosLosGastos(req) && esAuxiliarCaja(req)) {
    alcance = { bolsaId: (await cajaDelUsuario(req.usuario.id))?.id ?? -1 }
  } else if (q.alcance !== 'todos' || !veTodosLosGastos(req)) {
    const buscando = String(q.busqueda ?? '').trim() || q.operacionId
    alcance = { creadoPor: buscando ? await usuariosDeMiArea(req) : req.usuario.id }
  }

  // Gastos que se pagan por caja menor (cajaMenor=si) o el resto (cajaMenor=no)
  if (q.cajaMenor === 'si' || q.cajaMenor === 'no') {
    condiciones.push({
      bolsaId: { [q.cajaMenor === 'si' ? Op.in : Op.notIn]: literal(`(SELECT b.id FROM gastos_bolsas b WHERE b.tipo = 'CAJA_MENOR')`) }
    })
  }

  // Compras de certificados (CTL, Cámara de Comercio y RUNT): las paga Tesorería - Certificados.
  // certificados=si → solo esas · certificados=no → todas menos esas. Quien solo tiene ese rol, solo ve esas.
  const tiposCertificados = await idsTiposCertificados()
  if (q.certificados === 'si' || soloCertificados(req)) condiciones.push({ tipoGastoId: tiposCertificados })
  else if (q.certificados === 'no') condiciones.push({ tipoGastoId: { [Op.notIn]: tiposCertificados } })

  if (q.estado) condiciones.push({ estadoId: await idEstadoGasto(q.estado as CodigoEstadoGasto) })
  // Ya pagados: cualquier estado desde Pagado (sin programados, aprobados sin confirmar ni anulados)
  if (q.pagados === 'si') {
    condiciones.push({
      estadoId: { [Op.notIn]: await Promise.all(ESTADOS_SIN_PAGO.map(codigo => idEstadoGasto(codigo as CodigoEstadoGasto))) }
    })
  }

  if (q.tipoGastoId) condiciones.push({ tipoGastoId: Number(q.tipoGastoId) })
  if (q.bolsaId) condiciones.push({ bolsaId: Number(q.bolsaId) })
  // "abc-123", "ABC 123" y "abc123" encuentran la placa ABC123 (igual el código BPR/FTF y la matrícula)
  for (const [parametro, columna] of [['codigoBpr', 'codigo_bpr'], ['placa', 'placa'], ['matricula', 'matricula_inmobiliaria']]) {
    const texto = String(q[parametro] ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (texto) {
      condiciones.push(where(
        fn('regexp_replace', fn('upper', col(`SolicitudesGasto.${columna}`)), '[^A-Z0-9]', '', 'g'),
        { [Op.like]: `%${texto}%` }
      ))
    }
  }
  if (q.operacionId) condiciones.push({ operacionId: Number(q.operacionId) })
  if (q.tramitadorId) condiciones.push({ tramitadorId: Number(q.tramitadorId) })
  if (q.creadoPor) condiciones.push({ creadoPor: Number(q.creadoPor) })
  if (q.reembolsable) condiciones.push({ reembolsable: q.reembolsable === 'si' })
  if (q.conTramite) condiciones.push({ solicitudTramiteId: q.conTramite === 'si' ? { [Op.ne]: null } : null })
  // Gastos de anticipos: Tesorería los paga directo en su propia bandeja
  if (q.anticipo) condiciones.push({ anticipoId: q.anticipo === 'si' ? { [Op.ne]: null } : null })
  // Gastos de un lote de pago (exportable del detalle del lote)
  if (q.lotePagoId) condiciones.push({ lotePagoId: Number(q.lotePagoId) })

  // Gastos que no están en ninguna cuenta de cobro activa (no reembolsables por contabilizar)
  if (q.sinCuentaCobro === 'si') {
    condiciones.push({
      id: {
        [Op.notIn]: literal(`(
          SELECT l.solicitud_gasto_id
          FROM gastos_cuentas_cobro_gastos l
          JOIN gastos_cuentas_cobro c ON c.id = l.cuenta_cobro_id
          JOIN gastos_estados_cuenta_cobro ec ON ec.id = c.estado_id
          WHERE ec.codigo <> 'ANULADA'
        )`)
      }
    })
  }

  // Con o sin factura subida por el tramitador desde su app
  if (q.soporteTramitador === 'si') condiciones.push(literal(CON_FACTURA_TRAMITADOR))
  if (q.soporteTramitador === 'no') condiciones.push(literal(`NOT ${CON_FACTURA_TRAMITADOR}`))

  if (q.reintegroPendiente === 'si') {
    condiciones.push(literal(`EXISTS (
      SELECT 1 FROM gastos_reintegros r
      JOIN gastos_estados_reintegro er ON er.id = r.estado_id AND er.codigo = 'PENDIENTE'
      WHERE r.solicitud_gasto_id = "SolicitudesGasto"."id"
    )`))
  }

  // Fechas en hora de Colombia
  if (q.desde) condiciones.push({ createdAt: { [Op.gte]: desdeBogota(String(q.desde)) } })
  if (q.hasta) condiciones.push({ createdAt: { [Op.lte]: hastaBogota(String(q.hasta)) } })
  if (q.pagoDesde) condiciones.push({ fechaPago: { [Op.gte]: String(q.pagoDesde) } })
  if (q.pagoHasta) condiciones.push({ fechaPago: { [Op.lte]: String(q.pagoHasta) } })

  const busqueda = String(q.busqueda ?? '').trim()
  if (busqueda) {
    const patron = { [Op.iLike]: `%${busqueda}%` }
    const coincidencias: WhereOptions = {
      [Op.or]: [
        { codigo: patron },
        { conceptoPago: patron },
        { placa: patron },
        { matriculaInmobiliaria: patron },
        { numeroFactura: patron },
        { '$beneficiario.nombre$': patron },
        { '$beneficiario.identificacion$': patron },
        ...(/^\d+$/.test(busqueda) ? [{ solicitudTramiteId: Number(busqueda) }] : [])
      ]
    }
    condiciones.push(coincidencias)
  }
  if (alcance) condiciones.push(alcance)

  return condiciones
}

// ── Exportar el listado a CSV (Legalización: informes y validaciones) ──

const MAXIMO_FILAS_EXPORTAR = 20000

// CSV para Excel en español: separado por ";", decimales con coma y con BOM (tildes bien)
const celdaCsv = (valor: unknown) => {
  const texto = valor === null || valor === undefined ? '' : String(valor)
  return /[;"\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto
}
const numeroCsv = (valor: unknown) => (valor === null || valor === undefined || valor === '' ? '' : Number(valor).toFixed(2).replace('.', ','))
const fechaCsv = (valor: unknown) =>
  !valor ? '' : valor instanceof Date ? valor.toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }) : String(valor).slice(0, 10)

const SOPORTE_TRAMITADOR: Record<string, string> = { PENDIENTE: 'Pendiente de revisión', APROBADO: 'Aprobada', RECHAZADO: 'Rechazada' }
const REPORTE_REALIZADO: Record<string, string> = { PENDIENTE: 'Por revisar', REVISADO: 'Revisado', DEVUELTO: 'Devuelto' }

export const ORDENES: Record<string, Order> = {
  recientes: [['createdAt', 'DESC']],
  antiguos: [['createdAt', 'ASC']],
  pagoReciente: [['fechaPago', 'DESC NULLS LAST'], ['createdAt', 'DESC']],
  valorMayor: [['valorSolicitadoPago', 'DESC']],
  valorMenor: [['valorSolicitadoPago', 'ASC']]
}

export class SolicitudesGastoController {

  // GET /solicitudes  (ver condicionesListado para todos los filtros)
  //   &orden=recientes|antiguos|pagoReciente|valorMayor|valorMenor  &totales=si  &pagina=&tamano=
  static getAll = async (req: Request, res: Response) => {
    try {
      const pagina = Number(req.query.pagina ?? 1)
      const tamano = Number(req.query.tamano ?? 20)
      const where = { [Op.and]: await condicionesListado(req) }

      const [{ count, rows }, sumas] = await Promise.all([
        SolicitudesGasto.findAndCountAll({
          where,
          include: INCLUDES_LISTADO,
          attributes: [
            'id', 'codigo', 'conceptoPago', 'placa', 'matriculaInmobiliaria', 'numeroFactura', 'reembolsable',
            'valorSolicitadoPago', 'valorRealmentePagado',
            'fechaPago', 'createdAt', 'solicitudTramiteId', 'anticipoId',
            // Contabilidad → No reembolsables → Contabilizados muestra el documento y la fecha
            'documentoContable', 'fechaContabilizacion',
            ...ATRIBUTOS_SEGUIMIENTO_TRAMITADOR,
            ...atributosSaldoAnticipo(),
            // Caja menor: cuántos soportes tiene (al legalizar no hay que volver a subirlos)
            ...(req.query.cajaMenor === 'si' ? [[literal(`(
              SELECT COUNT(*)::int FROM gastos_documentos d JOIN gastos_tipos_documento_gasto t ON t.id = d.tipo_documento_id
              WHERE d.solicitud_gasto_id = "SolicitudesGasto"."id" AND t.codigo IN ('SOPORTE_CAJA_MENOR', 'FACTURA')
            )`), 'soportesCaja'] as [ReturnType<typeof literal>, string]] : [])
          ],
          order: ORDENES[String(req.query.orden)] ?? ORDENES.recientes,
          limit: tamano,
          offset: (pagina - 1) * tamano
        }),
        // Totales de todo lo filtrado (no solo de la página): para el panel de administración
        req.query.totales === 'si'
          ? SolicitudesGasto.findOne({
            where,
            include: [{ model: Terceros, attributes: [] }],
            attributes: [
              [fn('COALESCE', fn('SUM', col('valor_solicitado_pago')), 0), 'solicitado'],
              [fn('COALESCE', fn('SUM', col('valor_realmente_pagado')), 0), 'pagado']
            ],
            raw: true
          })
          : Promise.resolve(null)
      ])

      res.json({
        total: count,
        pagina,
        tamano,
        registros: rows,
        ...(sumas && {
          totales: {
            solicitado: Number((sumas as Record<string, unknown>).solicitado),
            pagado: Number((sumas as Record<string, unknown>).pagado)
          }
        })
      })
    } catch (error) {
      responderError(res, error)
    }
  }

  // GET /solicitudes/exportar  (mismos filtros que GET /solicitudes) → CSV con todo lo filtrado
  // (no solo la página), hasta 20.000 filas. El 4x1000 de los gastos sin factura registrada es
  // estimado sobre lo pagado (columna "4x1000 estimado")
  static exportar = async (req: Request, res: Response) => {
    try {
      const [gastos, tasaGmf] = await Promise.all([
        SolicitudesGasto.findAll({
          where: { [Op.and]: await condicionesListado(req) },
          include: [...INCLUDES_LISTADO, { model: FormasPago, attributes: ['nombre'] }],
          attributes: { include: ATRIBUTOS_SEGUIMIENTO_TRAMITADOR },
          order: ORDENES[String(req.query.orden)] ?? ORDENES.recientes,
          limit: MAXIMO_FILAS_EXPORTAR
        }),
        obtenerParametro(PARAMETROS.GMF)
      ])

      const columnas: [string, (g: SolicitudesGasto) => unknown][] = [
        ['Código', g => g.codigo],
        ['Fecha de creación', g => fechaCsv(g.createdAt)],
        ['Estado', g => g.estado?.nombre],
        ['Operación', g => g.operacion?.nombreOperacion],
        ['Centro de costos', g => g.operacion?.centroDeCostos],
        ['Bolsa', g => g.bolsa?.nombre],
        ['Tipo de gasto', g => g.tipoGasto?.nombre],
        ['Forma de pago', g => g.formaPago?.nombre],
        ['Concepto', g => g.conceptoPago],
        ['Placa', g => g.placa],
        ['Matrícula inmobiliaria', g => g.matriculaInmobiliaria],
        ['Código BPR/FTF', g => g.codigoBpr],
        ['Cliente', g => g.nombreClienteBanco],
        ['Identificación del cliente', g => g.identificacionClienteBanco],
        ['Contrato', g => g.contrato],
        ['Reembolsable', g => (g.reembolsable ? 'Sí' : 'No')],
        ['Trámite', g => g.solicitudTramiteId],
        ['Estado del trámite', g => (g.solicitudTramiteId ? g.get('estadoTramite') : '')],
        ['Reporte realizado del tramitador', g => REPORTE_REALIZADO[String(g.get('reporteRealizado'))] ?? ''],
        ['Factura del tramitador', g => SOPORTE_TRAMITADOR[String(g.get('soporteTramitador'))] ?? ''],
        ['Tramitador', g => g.tramitador?.nombreTramitador],
        ['Identificación del tramitador', g => g.tramitador?.identificacion],
        ['Beneficiario', g => g.beneficiario?.nombre],
        ['Identificación del beneficiario', g => g.beneficiario?.identificacion],
        ['Creado por', g => g.creador?.nombreUsuario],
        ['Valor solicitado', g => numeroCsv(g.valorSolicitadoPago)],
        ['Fecha de pago', g => fechaCsv(g.fechaPago)],
        ['Valor pagado', g => numeroCsv(g.valorRealmentePagado)],
        ['Lote de pago', g => g.lotePagoId],
        ['Número de factura', g => g.factura?.numeroFactura],
        ['Valor de la factura', g => numeroCsv(g.factura?.valorFactura)],
        ['4x1000', g => numeroCsv(g.factura ? g.factura.cuatroXMil : g.valorRealmentePagado !== null ? Math.round(Number(g.valorRealmentePagado) * 100 * tasaGmf) / 100 : null)],
        ['4x1000 estimado', g => (g.factura || g.valorRealmentePagado === null ? 'No' : 'Sí')],
        ['Valor a legalizar', g => numeroCsv(g.factura?.valorLegalizado)]
      ]

      const csv = [
        columnas.map(([titulo]) => celdaCsv(titulo)).join(';'),
        ...gastos.map(g => columnas.map(([, valor]) => celdaCsv(valor(g))).join(';'))
      ].join('\r\n')

      const fecha = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
      res.setHeader('Content-Type', 'text/csv; charset=utf-8')
      res.setHeader('Content-Disposition', `attachment; filename="gastos-${fecha}.csv"`)
      res.setHeader('X-Filas', String(gastos.length))
      res.send(`\uFEFF${csv}\r\n`)
    } catch (error) {
      responderError(res, error)
    }
  }

  // GET /solicitudes/exportar-excel  (mismos filtros que GET /solicitudes) → Excel detallado con
  // todo lo filtrado (no solo la página): el mismo del reporte del Tablero (libroDeGastos) más el
  // seguimiento del tramitador. Cada bandeja (Tesorería, Legalización, Contabilidad…) lo pide con
  // sus filtros; `archivo` le da nombre (ej. tesoreria-por-pagar)
  static exportarExcel = async (req: Request, res: Response) => {
    try {
      const gastos = await SolicitudesGasto.findAll({
        where: { [Op.and]: await condicionesListado(req) },
        include: INCLUDES_REPORTE,
        attributes: { include: ATRIBUTOS_SEGUIMIENTO_TRAMITADOR },
        order: ORDENES[String(req.query.orden)] ?? ORDENES.recientes,
        limit: MAXIMO_FILAS_EXPORTAR
      })

      const buffer = await libroDeGastos(gastos)
      const fecha = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
      const nombre = String(req.query.archivo ?? '') || 'gastos'
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      res.setHeader('Content-Disposition', `attachment; filename="${nombre}-${fecha}.xlsx"`)
      res.setHeader('X-Filas', String(gastos.length))
      res.send(Buffer.from(buffer as ArrayBuffer))
    } catch (error) {
      responderError(res, error)
    }
  }

  static getById = async (req: Request, res: Response) => {
    try {
      // También lo ven los de su área; editar, anular y subir documentos queda para quien lo gestiona
      const encontrado = await obtenerGastoConAcceso(req, Number(req.params.id), { soloLectura: true })
      const gestiona = await puedeGestionarGasto(req, encontrado)

      const gasto = await SolicitudesGasto.findByPk(encontrado.id, {
        include: [
          ...INCLUDES_BASE,
          { model: FormasPago, attributes: ['id', 'codigo', 'nombre'] },
          { model: Tramitador, attributes: ['id', 'nombreTramitador', 'identificacion'] },
          { model: Terceros },
          { model: Usuarios, as: 'actualizador', attributes: ATRIBUTOS_USUARIO },
          { model: Usuarios, as: 'contabilizador', attributes: ATRIBUTOS_USUARIO },
          {
            model: Anticipos,
            attributes: ['id', 'codigo', 'tipo', 'valorRecibido', 'reciboCaja', 'bolsaId', 'clienteId'],
            include: [{ model: Terceros, attributes: ['id', 'nombre', 'tipoIdentificacion', 'identificacion'] }]
          },
          {
            model: FacturasGasto,
            include: [
              { model: Usuarios, as: 'registrador', attributes: ATRIBUTOS_USUARIO },
              // Cada factura cuando son varias
              { model: FacturasDetalleGasto, attributes: ['id', 'facturaId', 'orden', 'numeroFactura', 'identificacionTercero', 'nombreTercero', 'valor'], separate: true, order: [['orden', 'ASC']] }
            ]
          },
          {
            // Legalización en caja menor y el reembolso donde está
            model: LegalizacionesCaja,
            include: [
              { model: Usuarios, as: 'registrador', attributes: ATRIBUTOS_USUARIO },
              // Cada factura cuando son varias
              { model: LegalizacionesCajaFacturas, attributes: ['id', 'orden', 'numeroFactura', 'fechaFactura', 'beneficiario', 'tipoIdentificacion', 'identificacion', 'valor'], separate: true, order: [['orden', 'ASC']] },
              { model: ReembolsosCaja, attributes: ['id', 'codigo', 'estado', 'fechaLegalizacion'] }
            ]
          },
          {
            model: TrazabilidadGastos,
            include: [
              { model: EstadosGasto, as: 'estadoAnterior', attributes: ['codigo', 'nombre'] },
              { model: EstadosGasto, as: 'estadoNuevo', attributes: ['codigo', 'nombre'] },
              { model: Usuarios, attributes: ATRIBUTOS_USUARIO }
            ]
          },
          {
            model: Reintegros,
            attributes: ['id', 'valorReintegro', 'fechaReintegro', 'observacion', 'createdAt'],
            include: [
              { model: EstadosReintegro, attributes: ['id', 'codigo', 'nombre'] },
              { model: Usuarios, as: 'registrador', attributes: ATRIBUTOS_USUARIO }
            ]
          },
          {
            // Cuentas de cobro donde ha estado el gasto (incluye anuladas como historial)
            model: CuentasCobroGastos,
            attributes: ['id', 'tieneFacturaReal', 'valorFactura', 'cuatroXMil', 'valorLegalizado', 'nombreTerceroReal', 'identificacionTerceroReal'],
            include: [{
              model: CuentasCobro,
              attributes: ['id', 'numeroCuentaCobro', 'fechaRadicacion'],
              include: [{ model: EstadosCuentaCobro, attributes: ['id', 'codigo', 'nombre'] }]
            }]
          },
          {
            model: DocumentosGasto,
            attributes: ['id', 'nombreOriginal', 'tipoArchivo', 'rotacion', 'tamano', 'subidoPor', 'createdAt'],
            include: [
              { model: TiposDocumentoGasto, attributes: ['id', 'nombre'] },
              { model: Usuarios, attributes: ATRIBUTOS_USUARIO }
            ]
          }
        ],
        // sequelize-typescript nombra la relación con el nombre de la propiedad del modelo
        order: [
          [{ model: TrazabilidadGastos, as: 'trazabilidad' }, 'createdAt', 'ASC'],
          [{ model: DocumentosGasto, as: 'documentos' }, 'createdAt', 'DESC']
        ]
      })

      const estado = await codigoEstadoGasto(gasto.estadoId)
      const creadorOAdmin = esCreadorOAdmin(req, gasto)

      // Soportes de los reintegros
      const documentosReintegros = gasto.reintegros.length
        ? await DocumentosGasto.findAll({
          where: { reintegroId: gasto.reintegros.map(r => r.id) },
          attributes: ['id', 'reintegroId', 'nombreOriginal', 'tipoArchivo', 'rotacion', 'tamano', 'subidoPor', 'createdAt'],
          include: [
            { model: TiposDocumentoGasto, attributes: ['id', 'nombre'] },
            { model: Usuarios, attributes: ATRIBUTOS_USUARIO }
          ]
        })
        : []

      // Soportes del pago: están en el lote, no en el gasto (el del banco puede traer otros
      // gastos del lote: no se muestra a quien solo ve el gasto por su área; Torre de control de
      // Gastos sí lo ve, porque ve todos los gastos)
      const documentosPago = gasto.lotePagoId && (gestiona || veTodosLosGastos(req))
        ? await DocumentosGasto.findAll({
          where: { lotePagoId: gasto.lotePagoId },
          attributes: ['id', 'nombreOriginal', 'tipoArchivo', 'rotacion', 'tamano', 'subidoPor', 'createdAt'],
          include: [
            { model: TiposDocumentoGasto, attributes: ['id', 'nombre'] },
            { model: Usuarios, attributes: ATRIBUTOS_USUARIO }
          ],
          order: [['createdAt', 'DESC']]
        })
        : []

      // El frontend usa estos permisos para mostrar u ocultar botones;
      // las rutas igual los validan
      const json = gasto.toJSON()
      const esLegalizacion = puedeGestionarFactura(req, gasto.reembolsable)

      // Lo que subió el tramitador y aún nadie revisa: no está en los documentos ni en el reintegro
      // hasta que se apruebe (caso del trámite 6262), así que el detalle lo avisa. Los archivos solo
      // se listan a quien puede revisarlos (la ruta para verlos exige ese mismo permiso)
      const soportesPendientes = await SoporteTramitador.findAll({
        where: { solicitudGastoId: gasto.id, estado: ESTADOS_SOPORTE.PENDIENTE },
        attributes: ['id', 'tipo', 'observacion', 'createdAt'],
        include: [
          { model: Tramitador, attributes: ['id', 'nombreTramitador'] },
          { model: Reintegros, attributes: ['id', 'valorReintegro'] },
          ...(esLegalizacion ? [{ model: ArchivoSoporte, attributes: ['id', 'nombreOriginal', 'tipoArchivo', 'tamano'] }] : [])
        ],
        order: [['createdAt', 'ASC']]
      })

      res.json({
        ...json,
        reintegros: json.reintegros.map((r: { id: number }) => ({
          ...r,
          documentos: documentosReintegros.filter(d => d.reintegroId === r.id)
        })),
        documentosPago,
        soportesPendientes,
        // Gasto de un anticipo: cómo va el saldo del cliente en la bolsa
        saldoAnticipo: gasto.anticipo ? await saldoDelCliente(gasto.anticipo.bolsaId, gasto.anticipo.clienteId) : null,
        // Tipos de documento que se pueden subir en la etapa actual del gasto
        tiposDocumento: gestiona ? await tiposDocumentoDelGasto(gasto) : [],
        permisos: {
          // La factura se registra o corrige mientras el gasto no esté en una cuenta de cobro
          registrarFactura: esLegalizacion && (
            ([ESTADOS_GASTO.PAGADO, ESTADOS_GASTO.FACTURADO] as string[]).includes(estado) ||
            // un no reembolsable legalizado puede corregir su factura hasta que se contabilice
            (!gasto.reembolsable && estado === ESTADOS_GASTO.LEGALIZADO)
          ),
          editar: (creadorOAdmin && estado === ESTADOS_GASTO.SOLICITADO) || (esAdmin(req) && estado !== ESTADOS_GASTO.ANULADO),
          // Edición del Administrador fuera de Solicitado: pide motivo y no cambia valor ni forma de pago
          edicionAdmin: esAdmin(req) && estado !== ESTADOS_GASTO.SOLICITADO && estado !== ESTADOS_GASTO.ANULADO,
          // Fuera de Solicitado solo el Administrador de Gastos, en cualquier estado (2026-11-19).
          // Un reembolso de caja enviado o aprobado lo tiene que devolver Dirección primero.
          anular: (creadorOAdmin && estado === ESTADOS_GASTO.SOLICITADO) || (
            esAdmin(req) && estado !== ESTADOS_GASTO.ANULADO &&
            (estado !== ESTADOS_GASTO.EN_REEMBOLSO || gasto.legalizacionCaja?.reembolso?.estado === ESTADOS_REEMBOLSO_CAJA.BORRADOR)
          ),
          subirDocumentos: gestiona && estado !== ESTADOS_GASTO.ANULADO && estado !== ESTADOS_GASTO.CONTABILIZADO,
          // Aprobar o rechazar lo que subió el tramitador (Legalización o Contabilidad, según el gasto)
          revisarSoportes: esLegalizacion,
          soloLectura: !gestiona
        }
      })
    } catch (error) {
      responderError(res, error)
    }
  }

  static create = async (req: Request, res: Response) => {
    try {
      // El gasto de un anticipo lo crea quien registró el anticipo (o un administrador)
      if (req.body.anticipoId) {
        const anticipo = await obtenerAnticipoConAcceso(req, Number(req.body.anticipoId))
        if (anticipo.creadoPor !== req.usuario.id && !esAdmin(req)) {
          throw new ErrorGastos('Solo quien registró el anticipo puede crear sus gastos', 403)
        }
      }

      const gasto = await crearGasto(req.body, req.usuario.id)

      // Fuera de la transacción: un fallo en el correo no revierte el gasto
      void notificarGastosCreados([gasto.id])

      // Se crea aunque supere el saldo del cliente, pero se avisa en pantalla
      const avisoSaldo = gasto.anticipoId ? await avisoSaldoCliente(gasto.anticipoId) : null

      // Cuándo lo programa Tesorería (para el aviso en pantalla). La caja menor no se programa:
      // se paga en efectivo. Si no se puede calcular, el gasto se crea igual sin el aviso
      const deCaja = (await FormasPago.findByPk(gasto.formaPagoId, { attributes: ['codigo'] }))?.codigo === 'CAJA_MENOR'
      const programacion = deCaja ? null : await programacionDelGasto(gasto.createdAt).catch(() => null)

      res.status(201).json({ id: gasto.id, codigo: gasto.codigo, avisoSaldo, programacion })
    } catch (error) {
      responderError(res, error)
    }
  }

  static update = async (req: Request, res: Response) => {
    try {
      const gasto = await obtenerGastoConAcceso(req, Number(req.params.id))

      if (!esCreadorOAdmin(req, gasto)) {
        throw new ErrorGastos('Solo quien creó el gasto puede editarlo', 403)
      }

      // Fuera de Solicitado solo lo edita el Administrador de Gastos, con motivo y ajustes de bolsa
      if (esAdmin(req) && await codigoEstadoGasto(gasto.estadoId) !== ESTADOS_GASTO.SOLICITADO) {
        await editarGastoComoAdmin(gasto.id, req.body, String(req.body.motivo ?? ''), req.usuario.id)
        return res.json({ id: gasto.id, codigo: gasto.codigo, avisoSaldo: null })
      }

      await actualizarGasto(gasto, req.body, req.usuario.id)
      const avisoSaldo = gasto.anticipoId ? await avisoSaldoCliente(gasto.anticipoId) : null
      res.json({ id: gasto.id, codigo: gasto.codigo, avisoSaldo })
    } catch (error) {
      responderError(res, error)
    }
  }

  // PUT /solicitudes/:id/factura  — solo Legalización
  // GET /tramites/:id/gastos — gastos de un trámite (pestaña Gastos del frontend de trámites)
  static porTramite = async (req: Request, res: Response) => {
    try {
      const tramite = await SolicitudTramites.findByPk(Number(req.params.id), { attributes: ['id', 'usuarioId'] })

      // Gestión de activos solo ve los gastos de los trámites que crearon él o los de su área
      const permitidos = tramite && await creadoresPermitidos(req)
      if (!tramite || (permitidos && !permitidos.includes(tramite.usuarioId))) {
        throw new ErrorGastos('El trámite no existe', 404)
      }

      const gastos = await SolicitudesGasto.findAll({
        where: { solicitudTramiteId: tramite.id },
        attributes: [
          'id', 'codigo', 'conceptoPago', 'placa', 'matriculaInmobiliaria', 'numeroFactura',
          'valorSolicitadoPago', 'valorRealmentePagado', 'fechaPago', 'numeroEgreso', 'createdAt'
        ],
        include: [
          ...INCLUDES_LISTADO,
          { model: Reintegros, attributes: ['id', 'valorReintegro', 'solicitadoEnTramite', 'observacion'], include: [{ model: EstadosReintegro, attributes: ['codigo', 'nombre'] }] }
        ],
        order: [['createdAt', 'DESC']]
      })

      res.json(gastos)
    } catch (error) {
      responderError(res, error)
    }
  }

  // POST /tramites/:id/gastos/:gastoId/reintegro — reintegro de un gasto pagado cuyo trámite no se
  // hizo (pedido del usuario, 2026-12-02). Mismo acceso que la pestaña Gastos del trámite
  static solicitarReintegro = async (req: Request, res: Response) => {
    try {
      const tramite = await SolicitudTramites.findByPk(Number(req.params.id), { attributes: ['id', 'usuarioId'] })
      const permitidos = tramite && await creadoresPermitidos(req)
      if (!tramite || (permitidos && !permitidos.includes(tramite.usuarioId))) {
        throw new ErrorGastos('El trámite no existe', 404)
      }

      const resultado = await solicitarReintegroDesdeTramite({
        tramiteId: tramite.id,
        gastoId: Number(req.params.gastoId),
        valor: Number(req.body.valor),
        motivo: req.body.motivo
      }, req.usuario.id)

      void notificarReintegroSolicitado(resultado.reintegroId, req.usuario.nombreUsuario ?? null)
      res.status(201).json(resultado)
    } catch (error) {
      responderError(res, error)
    }
  }

  // Legalización registra la factura de los reembolsables; Contabilidad la de los no reembolsables
  static registrarFactura = async (req: Request, res: Response) => {
    try {
      const gasto = await SolicitudesGasto.findByPk(Number(req.params.id), { attributes: ['id', 'reembolsable'] })
      if (!gasto) throw new ErrorGastos('El gasto no existe', 404)
      if (!puedeGestionarFactura(req, gasto.reembolsable)) {
        throw new ErrorGastos(gasto.reembolsable
          ? 'La factura de un gasto reembolsable la registra Legalización'
          : 'La factura de un gasto no reembolsable la registra Contabilidad', 403)
      }

      const { diferencia } = await registrarFactura(Number(req.params.id), req.body, req.usuario.id)
      res.json({ diferencia })
    } catch (error) {
      responderError(res, error)
    }
  }

  static anular = async (req: Request, res: Response) => {
    try {
      const gasto = await obtenerGastoConAcceso(req, Number(req.params.id))

      if (!esCreadorOAdmin(req, gasto)) {
        throw new ErrorGastos('Solo quien creó el gasto puede anularlo', 403)
      }

      // Fuera de Solicitado solo el Administrador de Gastos, en cualquier estado (2026-11-19)
      const estado = await codigoEstadoGasto(gasto.estadoId)
      if (estado === ESTADOS_GASTO.ANULADO) throw new ErrorGastos(`${gasto.codigo} ya está anulado`)
      if (estado !== ESTADOS_GASTO.SOLICITADO && !esAdmin(req)) {
        throw new ErrorGastos('Solo el Administrador de Gastos anula un gasto que ya no está en Solicitado', 403)
      }
      const { motivo } = req.body

      if (ESTADOS_ANULABLES_CAJA.includes(estado)) {
        // Caja menor sin reembolso legalizado: el efectivo vuelve a la caja
        const { bolsaId } = await anularGastoCaja(gasto.id, motivo, req.usuario.id)
        void revisarTopeCaja(bolsaId, notificarTopeCaja)
      } else if (estado === ESTADOS_GASTO.PROGRAMADO || estado === ESTADOS_GASTO.APROBADO_PAGO) {
        await anularGastoDelLote(gasto.id, motivo, req.usuario.id)
      } else if (estado === ESTADOS_GASTO.EN_CUENTA_COBRO) {
        await anularGastoDeCuenta(gasto.id, motivo, req.usuario.id)
      } else if (estado === ESTADOS_GASTO.SOLICITADO || estado === ESTADOS_GASTO.LEGALIZADO_CAJA) {
        // Solicitado: no ha salido dinero. Caja menor con reembolso legalizado: la caja ya se repuso
        // con ese dinero, no se mueve nada
        await anularGasto(gasto, motivo, req.usuario.id)
      } else {
        // Pagado, Facturado, Legalizado o Contabilizado: lo pagado vuelve a la bolsa (pedido del
        // usuario, 2026-11-19), menos lo que ya había vuelto al legalizar su cuenta de cobro
        await anularGastoPagado(gasto.id, motivo, req.usuario.id)
      }
      res.json('Gasto anulado correctamente')
    } catch (error) {
      responderError(res, error)
    }
  }
}

import { Router } from 'express'
import { autenticacion } from '../../middleware/auth'
import { handleInputErrors } from '../../middleware/validation'
import { requiereRol } from '../../middleware/gastos/requiereRol'
import {
  validarCrearCatalogo,
  validarActualizarCatalogo,
  validarActualizarParametro,
  validarAsignarRoles,
  validarCrearUsuario,
  validarActualizarUsuario,
  validarRestablecerContrasena,
  validarCatalogo,
  validarEliminarCatalogo
} from '../../middleware/gastos/validacionesAdmin'
import { LISTA_TIPOS_CUENTA_COBRO, ROLES } from '../../services/gastos/constantes'
import { FILTROS_ARQUEO, ORDENES_ARQUEO } from '../../services/gastos/anticipos'
import { CatalogosGastosController } from '../../controllers/gastos/CatalogosGastosController'
import { ParametrosGastosController } from '../../controllers/gastos/ParametrosGastosController'
import { RolesGastosController } from '../../controllers/gastos/RolesGastosController'
import { SolicitudesGastoController } from '../../controllers/gastos/SolicitudesGastoController'
import { DocumentosGastoController } from '../../controllers/gastos/DocumentosGastoController'
import { ApoyoGastosController } from '../../controllers/gastos/ApoyoGastosController'
import { BolsasController } from '../../controllers/gastos/BolsasController'
import { CuentasBancariasController } from '../../controllers/gastos/CuentasBancariasController'
import { TIPOS_CUENTA_BANCARIA } from '../../services/gastos/cuentasBancarias'
import { PagosController } from '../../controllers/gastos/PagosController'
import { CuentasCobroController } from '../../controllers/gastos/CuentasCobroController'
import { ReintegrosController } from '../../controllers/gastos/ReintegrosController'
import { ContabilidadController } from '../../controllers/gastos/ContabilidadController'
import { TableroController } from '../../controllers/gastos/TableroController'
import { CargueMasivoGastosController, recibirExcel } from '../../controllers/gastos/CargueMasivoGastosController'
import { CorreccionMasivaGastosController } from '../../controllers/gastos/CorreccionMasivaGastosController'
import {
  validarAgregarGastos,
  validarContabilizacion,
  validarContabilizacionGastos,
  validarFiltrosReporte,
  validarFiltrosTablero,
  validarFiltrosPagadoTramitador,
  validarEgreso,
  validarCuentaCobro,
  validarLegalizar,
  validarFactura,
  validarReintegrar,
  validarAjuste,
  validarProgramacion,
  validarPagoDirecto,
  validarAprobacionLote,
  validarSalidaLote,
  validarNovedadPago,
  validarConfirmacionPago,
  validarConfirmacionPagos,
  validarRecarga,
  validarAnulacion,
  validarReverso,
  validarContabilizarReembolso,
  validarCorreccionValor,
  validarBolsa,
  validarCrearBolsa,
  validarGasto,
  validarId,
  validarListado,
  validarListadoLotes
} from '../../middleware/gastos/validacionesSolicitud'
import { recibirDocumentos, recibirFacturas, recibirSoportesPago } from '../../middleware/gastos/uploadDocumentosGasto'
import { AnticiposController, ClientesEmpresarialesController } from '../../controllers/gastos/AnticiposController'
import {
  leerDatosJson,
  validarAnticipo,
  validarConfirmacionAnticipos,
  validarFacturacion,
  validarListadoAnticipos,
  validarReporteAnticipos,
  validarMotivo
} from '../../middleware/gastos/validacionesAnticipos'
import { CajaMenorController } from '../../controllers/gastos/CajaMenorController'
import {
  validarActualizarCaja,
  validarAsignacion,
  validarCaja,
  validarGastosReembolso,
  validarHistorialCaja,
  validarLegalizacionCaja,
  validarLegalizacionReembolso,
  validarListadoReembolsos,
  validarNuevoReembolso,
  validarPagoCaja
} from '../../middleware/gastos/validacionesCajaMenor'
import { RevisionSoportesController } from '../../controllers/tramitadores/SoportesTramitadorController'
import { CuentasCobroTesoreriaController, recibirSoportePago } from '../../controllers/CuentasCobroTramitadoresController'
import { body, param, query } from 'express-validator'

// =====================================
// MÓDULO DE GASTOS  →  /api/gastos
// Todas las rutas requieren sesión iniciada.
// =====================================

const router = Router()

router.use(autenticacion)


// ── Sesión ──────────────────────────
router.get('/me', RolesGastosController.me)


// ── Catálogos y parámetros (lectura) ─
router.get('/catalogos', CatalogosGastosController.getAll)
router.get('/parametros', ParametrosGastosController.getAll)


// ── Apoyo para formularios ──────────
router.get('/apoyo/operaciones', ApoyoGastosController.operaciones)
router.get('/apoyo/tramitadores', ApoyoGastosController.tramitadores)
router.get('/apoyo/bolsas', ApoyoGastosController.bolsas)
router.get('/apoyo/municipios', ApoyoGastosController.municipios)
router.get('/apoyo/tipos-tramite', ApoyoGastosController.tiposTramite)
router.get('/apoyo/tramites/:id', validarId, handleInputErrors, ApoyoGastosController.tramite)
router.get('/terceros', ApoyoGastosController.terceros)


// ── Gastos de un trámite (frontend de trámites) ──
const quienVeGastosDelTramite = requiereRol(ROLES.GESTION_ACTIVOS, ROLES.TORRE_CONTROL, ROLES.TESORERIA, ROLES.ANALISTA_TESORERIA, ROLES.LEGALIZACION, ROLES.CONTABILIDAD)
router.get('/tramites/:id/gastos',
  quienVeGastosDelTramite,
  validarId,
  handleInputErrors,
  SolicitudesGastoController.porTramite
)
// Reintegro de un gasto pagado cuyo trámite no se hizo: lo pide quien ve los gastos del trámite
router.post('/tramites/:id/gastos/:gastoId/reintegro',
  quienVeGastosDelTramite,
  validarId,
  param('gastoId').isInt({ min: 1 }).toInt(),
  body('valor').isFloat({ gt: 0 }).withMessage('El valor del reintegro debe ser mayor a cero').toFloat(),
  body('motivo').isString().withMessage('Escriba el motivo del reintegro').trim()
    .notEmpty().withMessage('Escriba el motivo del reintegro')
    .isLength({ max: 500 }).withMessage('El motivo no puede superar 500 caracteres'),
  handleInputErrors,
  SolicitudesGastoController.solicitarReintegro
)


// ── Cargue masivo de gastos (Nodex Trámites y Nodex Gastos) ──
// Como crear un gasto uno a uno: cualquier usuario. Gestión de activos sigue limitado a
// los trámites de su área (lo valida el servicio)
router.get('/cargue-masivo/plantilla', CargueMasivoGastosController.plantilla)
router.post('/cargue-masivo/validar', recibirExcel, CargueMasivoGastosController.validar)
router.post('/cargue-masivo/cargar', recibirExcel, CargueMasivoGastosController.cargar)


// ── Solicitudes de gasto ────────────
// Cualquier usuario crea gastos; ver todos, editar y anular se valida en el controlador
router.get('/solicitudes', validarListado, handleInputErrors, SolicitudesGastoController.getAll)
router.post('/solicitudes', validarGasto, handleInputErrors, SolicitudesGastoController.create)
// Antes de /solicitudes/:id: CSV con los mismos filtros del listado
router.get('/solicitudes/exportar', validarListado, handleInputErrors, SolicitudesGastoController.exportar)
router.get('/solicitudes/exportar-excel', validarListado, handleInputErrors, SolicitudesGastoController.exportarExcel)
router.get('/solicitudes/:id', validarId, handleInputErrors, SolicitudesGastoController.getById)
router.put('/solicitudes/:id', validarId, validarGasto, handleInputErrors, SolicitudesGastoController.update)
router.post('/solicitudes/:id/anular', validarAnulacion, handleInputErrors, SolicitudesGastoController.anular)


// ── Anticipos de clientes del banco ──
// Cualquier usuario los registra (como los gastos); Contabilidad confirma o devuelve con novedad.
// Ver, corregir y anular se valida en el controlador.
const contabilidadAnticipos = requiereRol(ROLES.CONTABILIDAD)
router.get('/anticipos', validarListadoAnticipos, handleInputErrors, AnticiposController.listar)
router.get('/anticipos/resumen', AnticiposController.resumen)
// Reporte por centro de costos: cualquier usuario de Gastos (va antes de /anticipos/:id)
router.get('/anticipos/reporte', validarReporteAnticipos, handleInputErrors, AnticiposController.reporte)
router.get('/anticipos/reporte/exportar', validarReporteAnticipos, handleInputErrors, AnticiposController.exportarReporte)
router.post('/anticipos', recibirDocumentos, leerDatosJson, validarAnticipo, handleInputErrors, AnticiposController.crear)
router.post('/anticipos/confirmar', contabilidadAnticipos, validarConfirmacionAnticipos, handleInputErrors, AnticiposController.confirmar)
router.post('/anticipos/facturar', contabilidadAnticipos, recibirFacturas, leerDatosJson, validarFacturacion, handleInputErrors, AnticiposController.facturar)
router.get('/anticipos/:id', validarId, handleInputErrors, AnticiposController.detalle)
router.put('/anticipos/:id', recibirDocumentos, leerDatosJson, validarId, validarAnticipo, handleInputErrors, AnticiposController.actualizar)
router.post('/anticipos/:id/anular', validarId, validarMotivo, handleInputErrors, AnticiposController.anular)
router.post('/anticipos/:id/novedad', contabilidadAnticipos, validarId, validarMotivo, handleInputErrors, AnticiposController.novedad)

// Clientes empresariales (ej: Davivienda): los ve todo el que registra anticipos.
// Los crea y edita solo el Administrador en Catálogos (/admin/catalogos/clientesEmpresariales)
router.get('/clientes-empresariales', ClientesEmpresarialesController.listar)


// ── Documentos ──────────────────────
router.post('/solicitudes/:id/documentos', recibirDocumentos, validarId, handleInputErrors, DocumentosGastoController.subir)
router.get('/documentos/:documentoId/ver', DocumentosGastoController.ver)
router.patch('/documentos/:documentoId/rotacion',
  param('documentoId').isInt({ min: 1 }).withMessage('Documento no válido'),
  body('rotacion').isIn([0, 90, 180, 270]).withMessage('Giro no válido').toInt(),
  handleInputErrors,
  DocumentosGastoController.girar
)
// Descarga masiva (ZIP): los roles del módulo que revisan documentos, y desde Mis gastos cualquier
// usuario con los gastos que puede ver (lo revisa el controlador, verificarGastosDescarga)
const validarGastosDescarga = [
  body('gastoIds').isArray({ min: 1, max: 1000 }).withMessage('Seleccione entre 1 y 1000 gastos'),
  body('gastoIds.*').isInt({ min: 1 }).withMessage('Gasto no válido')
]
router.post('/documentos/descargar/revision', validarGastosDescarga, handleInputErrors, DocumentosGastoController.revisionPdfsDePago)
router.post('/documentos/descargar',
  validarGastosDescarga,
  // Por gasto: los ids de los documentos y/o los códigos de tipo que se unen en su PDF (o la elección de antes)
  body('pdfPago.*').optional().custom(valor => Array.isArray(valor)
    ? valor.length <= 200 && valor.every(v => (Number.isInteger(v) && v > 0) || (typeof v === 'string' && /^[A-Z0-9_]{1,50}$/.test(v)))
    : ['SOPORTE', 'FACTURA', 'AMBOS'].includes(valor)).withMessage('Elección del PDF unificado no válida'),
  handleInputErrors,
  DocumentosGastoController.descargarVarios
)
router.delete('/documentos/:documentoId', DocumentosGastoController.eliminar)


// ── Bolsas (Tesorería) ──────────────
// Crear, editar, recargar y ver movimientos de bolsas (y configurar cajas): solo Tesorería. El
// Analista de Tesorería no administra bolsas, pero las ve en la lista al pagar
const soloTesoreria = requiereRol(ROLES.TESORERIA)
const soloAdmin = requiereRol(ROLES.ADMIN)
// Usuarios: cada administrador maneja los perfiles de su app (lo limita el controlador)
const administraUsuarios = requiereRol(ROLES.ADMIN_GASTOS, ROLES.ADMIN_TRAMITES, ROLES.ADMIN_TORRE_CONTROL)

// Tesorería - Certificados también consulta los saldos (paga desde las bolsas)
const tesoreriaOCertificados = requiereRol(ROLES.TESORERIA, ROLES.ANALISTA_TESORERIA, ROLES.TESORERIA_CERTIFICADOS)
router.get('/bolsas', tesoreriaOCertificados, BolsasController.getAll)
router.post('/bolsas', soloTesoreria, validarCrearBolsa, handleInputErrors, BolsasController.create)
router.put('/bolsas/:id', soloTesoreria, validarId, validarBolsa, handleInputErrors, BolsasController.update)
router.get('/bolsas/:id/movimientos', soloTesoreria, validarId, handleInputErrors, BolsasController.movimientos)
// Saldo de cada cliente en una bolsa de anticipos (Tesorería y Contabilidad)
// Arqueo: Tesorería y Contabilidad
const verArqueo = requiereRol(ROLES.TESORERIA, ROLES.CONTABILIDAD)
const filtrosArqueo = [
  query('filtro').optional({ values: 'falsy' }).isIn(FILTROS_ARQUEO).withMessage('Filtro no válido'),
  query('orden').optional({ values: 'falsy' }).isIn(ORDENES_ARQUEO).withMessage('Orden no válido'),
  query('busqueda').optional().isString().isLength({ max: 100 }),
  query('pagina').optional().isInt({ min: 1 }),
  query('tamano').optional().isInt({ min: 1, max: 200 })
]
const periodoArqueo = [
  validarId,
  param('clienteId').isInt({ min: 1 }).withMessage('Cliente no válido'),
  query(['desde', 'hasta']).optional({ values: 'falsy' }).isISO8601({ strict: true }).withMessage('Fecha no válida')
]
router.get('/bolsas/:id/clientes', verArqueo, validarId, ...filtrosArqueo, handleInputErrors, BolsasController.clientes)
router.get('/bolsas/:id/clientes/exportar', verArqueo, validarId, ...filtrosArqueo, handleInputErrors, BolsasController.exportarArqueo)
// Estado de cuenta de un cliente (movimientos con saldo corrido, por pagar y anticipos)
router.get('/bolsas/:id/clientes/:clienteId', verArqueo, ...periodoArqueo, handleInputErrors, BolsasController.estadoDeCuenta)
router.get('/bolsas/:id/clientes/:clienteId/exportar', verArqueo, ...periodoArqueo, handleInputErrors, BolsasController.exportarEstadoCuenta)
router.post('/bolsas/:id/recargas', soloTesoreria, validarRecarga, handleInputErrors, BolsasController.recargar)
router.post('/bolsas/:id/ajustes', soloAdmin, validarAjuste, handleInputErrors, BolsasController.ajustar)

// Cuentas bancarias de las bolsas: Tesorería crea, asigna bolsas y registra el saldo del banco;
// Contabilidad consulta (decisión del usuario, 2026-12-02)
const verCuentasBancarias = requiereRol(ROLES.TESORERIA, ROLES.CONTABILIDAD)
// Al crear el campo es obligatorio; al editar, opcional (solo se valida si viene)
const campo = (nombre: string, crear: boolean, mensaje: string) =>
  crear ? body(nombre).exists().withMessage(mensaje).bail() : body(nombre).optional()
const validarCuentaBancaria = (crear: boolean) => [
  campo('bancoId', crear, 'Elija el banco').isInt({ min: 1 }).withMessage('Elija el banco').toInt(),
  campo('numero', crear, 'Escriba el número de la cuenta').isString().trim()
    .notEmpty().withMessage('Escriba el número de la cuenta').isLength({ max: 50 }).withMessage('El número no puede superar 50 caracteres'),
  campo('tipoCuenta', crear, 'Elija el tipo de cuenta').isIn(TIPOS_CUENTA_BANCARIA).withMessage('Tipo de cuenta no válido'),
  body('nombre').optional({ values: 'null' }).isString().trim().isLength({ max: 150 }).withMessage('El nombre no puede superar 150 caracteres'),
  body('activo').optional().isBoolean().toBoolean(),
  body('bolsaIds').optional().isArray({ max: 100 }).withMessage('Bolsas no válidas'),
  body('bolsaIds.*').isInt({ min: 1 }).withMessage('Bolsa no válida').toInt()
]
const fechasCuentaBancaria = query(['desde', 'hasta']).optional({ values: 'falsy' }).isISO8601({ strict: true }).withMessage('Fecha no válida')
router.get('/cuentas-bancarias', verCuentasBancarias, CuentasBancariasController.listar)
router.post('/cuentas-bancarias', soloTesoreria, ...validarCuentaBancaria(true), handleInputErrors, CuentasBancariasController.crear)
router.put('/cuentas-bancarias/:id', soloTesoreria, validarId, ...validarCuentaBancaria(false), handleInputErrors, CuentasBancariasController.actualizar)
router.get('/cuentas-bancarias/:id/saldos', verCuentasBancarias, validarId, fechasCuentaBancaria, handleInputErrors, CuentasBancariasController.historial)
router.post('/cuentas-bancarias/:id/saldos',
  soloTesoreria,
  validarId,
  body('saldo').isFloat({ min: -1e13, max: 1e13 }).withMessage('Escriba el saldo del banco').toFloat(),
  body('observacion').optional({ values: 'null' }).isString().trim().isLength({ max: 1000 }).withMessage('La observación no puede superar 1000 caracteres'),
  handleInputErrors,
  CuentasBancariasController.registrarSaldo
)


// ── Pagos: Tesorería programa → Dirección de Negocio aprueba → Tesorería confirma ──
// Quién paga qué (general o certificados) se valida en el controlador
const soloDireccion = requiereRol(ROLES.DIRECCION_NEGOCIO)
router.post('/lotes', tesoreriaOCertificados, validarProgramacion, handleInputErrors, PagosController.programar)
// Compras de certificados: pago directo, sin aprobación de Dirección
// multipart: datos (JSON) + soporte_<gastoId> por cada gasto (obligatorio) + archivos del banco (opcional)
router.post('/pagos', tesoreriaOCertificados, recibirSoportesPago, leerDatosJson, validarPagoDirecto, handleInputErrors, PagosController.pagarCertificados)
// Novedad de pago (sin fondos, sin tramitador u otro motivo): solo deja la nota en el historial
router.post('/solicitudes/novedad-pago', tesoreriaOCertificados, validarNovedadPago, handleInputErrors, PagosController.novedadPago)
router.post('/lotes/:id/aprobar', soloDireccion, validarAprobacionLote, handleInputErrors, PagosController.aprobar)
router.post('/lotes/:id/rechazar', soloDireccion, validarSalidaLote, handleInputErrors, PagosController.rechazar)
router.post('/lotes/:id/quitar', tesoreriaOCertificados, validarSalidaLote, handleInputErrors, PagosController.quitar)
router.post('/lotes/:id/confirmar', tesoreriaOCertificados, validarConfirmacionPago, handleInputErrors, PagosController.confirmar)
// Corregir el valor de un gasto ya pagado y ajustar la bolsa por la diferencia (solo Administrador de Gastos)
router.put('/solicitudes/:id/valor-pagado', soloAdmin, validarCorreccionValor, handleInputErrors, PagosController.corregirValor)
// Corrección masiva por Excel: tipo, bolsa, valores y placa / tránsito / matrícula (solo Administrador de
// Gastos). La plantilla sale con los filtros del Tablero de Control
router.get('/correccion-masiva/plantilla', soloAdmin, validarListado, handleInputErrors, CorreccionMasivaGastosController.plantilla)
router.post('/correccion-masiva/validar', soloAdmin, recibirExcel, CorreccionMasivaGastosController.validar)
router.post('/correccion-masiva/aplicar', soloAdmin, recibirExcel, CorreccionMasivaGastosController.aplicar)
// Uno o varios lotes aprobados a la vez, adjuntando el soporte del banco en el mismo paso
// (multipart: datos = JSON con loteIds, fechaPago y observacion; archivos[])
router.post('/lotes/confirmar', tesoreriaOCertificados, recibirSoportesPago, leerDatosJson, validarConfirmacionPagos, handleInputErrors, PagosController.confirmarVarios)
// Contabilidad también consulta los pagos para registrarles el número de egreso
const verLotes = requiereRol(ROLES.TESORERIA, ROLES.ANALISTA_TESORERIA, ROLES.TESORERIA_CERTIFICADOS, ROLES.CONTABILIDAD, ROLES.DIRECCION_NEGOCIO)
router.get('/lotes', verLotes, validarListadoLotes, handleInputErrors, PagosController.getLotes)
router.get('/lotes/:id', verLotes, validarId, handleInputErrors, PagosController.getLote)
router.post('/lotes/:id/documentos', tesoreriaOCertificados, recibirDocumentos, validarId, handleInputErrors, DocumentosGastoController.subirALote)


// ── Legalización ────────────────────
const soloLegalizacion = requiereRol(ROLES.LEGALIZACION)
// Contabilidad y Tesorería también consultan las cuentas de cobro
const verCuentas = requiereRol(ROLES.LEGALIZACION, ROLES.CONTABILIDAD, ROLES.TESORERIA, ROLES.ANALISTA_TESORERIA)
// Tesorería también puede legalizar (marcar como legalizada) una cuenta de cobro
const legalizarCuentas = requiereRol(ROLES.LEGALIZACION, ROLES.TESORERIA, ROLES.ANALISTA_TESORERIA)

// Factura real: con ella se calcula la retención, el 4x1000 y el reintegro
// Legalización (reembolsables) o Contabilidad (no reembolsables): se valida en el controlador
const gestionFactura = requiereRol(ROLES.LEGALIZACION, ROLES.CONTABILIDAD)
router.put('/solicitudes/:id/factura', gestionFactura, validarFactura, handleInputErrors, SolicitudesGastoController.registrarFactura)

const filtrosCuentas = [
  query('busqueda').optional().isString().trim().isLength({ max: 100 }),
  query('tipo').optional({ values: 'falsy' }).isIn(LISTA_TIPOS_CUENTA_COBRO).withMessage('Tipo no válido'),
  query('bolsaId').optional({ values: 'falsy' }).isInt({ min: 1 }).withMessage('Bolsa no válida'),
  query(['desde', 'hasta']).optional({ values: 'falsy' }).isISO8601({ strict: true }).withMessage('Fecha no válida'),
  query(['pagina', 'tamano']).optional({ values: 'falsy' }).isInt({ min: 1 })
]
router.get('/cuentas-cobro', verCuentas, filtrosCuentas, handleInputErrors, CuentasCobroController.getAll)
// Antes de /cuentas-cobro/:id: Excel con los mismos filtros
router.get('/cuentas-cobro/exportar', verCuentas, filtrosCuentas, handleInputErrors, CuentasCobroController.exportar)
router.post('/cuentas-cobro', soloLegalizacion, validarCuentaCobro, handleInputErrors, CuentasCobroController.create)
router.get('/cuentas-cobro/:id', verCuentas, validarId, handleInputErrors, CuentasCobroController.getById)
router.put('/cuentas-cobro/:id', soloLegalizacion, validarId, validarCuentaCobro, handleInputErrors, CuentasCobroController.update)
router.post('/cuentas-cobro/:id/gastos', soloLegalizacion, validarAgregarGastos, handleInputErrors, CuentasCobroController.agregarGastos)
router.delete('/cuentas-cobro/:id/gastos/:lineaId', soloLegalizacion, validarId, handleInputErrors, CuentasCobroController.quitarLinea)
router.post('/cuentas-cobro/:id/legalizar', legalizarCuentas, validarLegalizar, handleInputErrors, CuentasCobroController.legalizar)
router.post('/cuentas-cobro/:id/anular', soloLegalizacion, validarAnulacion, handleInputErrors, CuentasCobroController.anular)
router.post('/cuentas-cobro/:id/reversar', soloLegalizacion, validarReverso, handleInputErrors, CuentasCobroController.reversar)
router.post('/cuentas-cobro/:id/documentos', soloLegalizacion, recibirDocumentos, validarId, handleInputErrors, DocumentosGastoController.subirACuenta)

router.get('/reintegros', soloLegalizacion, ReintegrosController.getAll)
router.post('/reintegros/:id/reintegrar', soloLegalizacion, validarReintegrar, handleInputErrors, ReintegrosController.reintegrar)
router.post('/reintegros/:id/documentos', soloLegalizacion, recibirDocumentos, validarId, handleInputErrors, DocumentosGastoController.subirAReintegro)

// Soportes que suben los tramitadores desde su app (facturas y comprobantes de reintegro)
// Legalización revisa los de gastos reembolsables y Contabilidad los de no reembolsables
router.get('/soportes-tramitador', gestionFactura, RevisionSoportesController.listar)
router.get('/soportes-tramitador/archivos/:id/ver', gestionFactura, validarId, handleInputErrors, RevisionSoportesController.verArchivo)
router.post('/soportes-tramitador/:id/aprobar',
  gestionFactura,
  validarId,
  body('fechaReintegro').optional({ values: 'falsy' }).isISO8601({ strict: true }).withMessage('Fecha no válida'),
  handleInputErrors,
  RevisionSoportesController.aprobar
)
router.post('/soportes-tramitador/:id/rechazar',
  gestionFactura,
  validarId,
  body('motivo').isString().trim()
    .notEmpty().withMessage('Indique el motivo del rechazo')
    .isLength({ max: 1000 }).withMessage('El motivo no puede superar 1000 caracteres'),
  handleInputErrors,
  RevisionSoportesController.rechazar
)


// ── Contabilidad ────────────────────
const soloContabilidad = requiereRol(ROLES.CONTABILIDAD)

router.put('/lotes/:id/egreso', soloContabilidad, validarEgreso, handleInputErrors, ContabilidadController.registrarEgreso)
// Pagos viejos que nunca tendrán egreso: "No aplica" con motivo (o quitarlo)
router.post('/lotes/egreso-no-aplica',
  soloContabilidad,
  body('loteIds').isArray({ min: 1, max: 500 }).withMessage('Seleccione entre 1 y 500 pagos'),
  body('loteIds.*').isInt({ min: 1 }).withMessage('Pago no válido').toInt(),
  body('quitar').optional().isBoolean().toBoolean(),
  body('motivo').if(body('quitar').not().equals('true')).isString().trim()
    .notEmpty().withMessage('Escriba el motivo')
    .isLength({ max: 500 }).withMessage('El motivo no puede superar 500 caracteres'),
  handleInputErrors,
  ContabilidadController.egresoNoAplica
)
router.post('/contabilidad/contabilizar', soloContabilidad, validarContabilizacion, handleInputErrors, ContabilidadController.contabilizar)
router.post('/contabilidad/contabilizar-gastos', soloContabilidad, validarContabilizacionGastos, handleInputErrors, ContabilidadController.contabilizarGastos)


// ── Tablero y reportes ──────────────
// El Analista de Tesorería no ve Indicadores ni Reportes (decisión del usuario)
const verTablero = requiereRol(ROLES.TESORERIA, ROLES.LEGALIZACION, ROLES.CONTABILIDAD)

router.get('/tablero', verTablero, validarFiltrosTablero, handleInputErrors, TableroController.getTablero)
router.get('/tablero/estado-tramite/exportar', verTablero, validarFiltrosTablero, handleInputErrors, TableroController.exportarPorEstadoTramite)
// Pagado por tramitador (reemplaza Reintegros por tramitador): también el Analista de Tesorería
const verPagadoTramitador = requiereRol(ROLES.TESORERIA, ROLES.ANALISTA_TESORERIA, ROLES.LEGALIZACION, ROLES.CONTABILIDAD)
router.get('/pagado-tramitador', verPagadoTramitador, validarFiltrosPagadoTramitador, handleInputErrors, TableroController.getPagadoPorTramitador)
router.get('/pagado-tramitador/exportar', verPagadoTramitador, validarFiltrosPagadoTramitador, handleInputErrors, TableroController.exportarPagadoPorTramitador)
// Estado de las bolsas por centro de costos (mismos perfiles: desde ahí se baja a Pagado por tramitador)
router.get('/estado-bolsas', verPagadoTramitador, validarFiltrosTablero, handleInputErrors, TableroController.getEstadoBolsas)
router.get('/reportes/gastos', verTablero, validarFiltrosReporte, handleInputErrors, TableroController.exportarGastos)


// ── Administración ──────────────────

router.get('/admin/roles', administraUsuarios, RolesGastosController.getRoles)
router.get('/admin/usuarios', administraUsuarios, RolesGastosController.getUsuarios)
router.post('/admin/usuarios', administraUsuarios, validarCrearUsuario, handleInputErrors, RolesGastosController.crearUsuario)
router.put('/admin/usuarios/:usuarioId', administraUsuarios, validarActualizarUsuario, handleInputErrors, RolesGastosController.actualizarUsuario)
router.put('/admin/usuarios/:usuarioId/contrasena', administraUsuarios, validarRestablecerContrasena, handleInputErrors, RolesGastosController.restablecerContrasena)
router.post('/admin/usuarios/:usuarioId/desbloquear', administraUsuarios, RolesGastosController.desbloquear)
router.put('/admin/usuarios/:usuarioId/roles',
  administraUsuarios,
  validarAsignarRoles,
  handleInputErrors,
  RolesGastosController.asignarRoles
)

router.get('/admin/catalogos/:catalogo',
  soloAdmin,
  validarCatalogo,
  handleInputErrors,
  CatalogosGastosController.getCatalogo
)
router.post('/admin/catalogos/:catalogo',
  soloAdmin,
  validarCrearCatalogo,
  handleInputErrors,
  CatalogosGastosController.create
)
router.put('/admin/catalogos/:catalogo/:id',
  soloAdmin,
  validarActualizarCatalogo,
  handleInputErrors,
  CatalogosGastosController.update
)
router.delete('/admin/catalogos/:catalogo/:id',
  soloAdmin,
  validarEliminarCatalogo,
  handleInputErrors,
  CatalogosGastosController.remove
)

router.put('/admin/parametros/:clave',
  soloAdmin,
  validarActualizarParametro,
  handleInputErrors,
  ParametrosGastosController.update
)


// =====================================
// CAJA MENOR
// Tesorería maneja todas las cajas; la Auxiliar de Tesorería - Caja menor, solo la suya (lo
// verifica el controlador). Dirección de Negocio aprueba los reembolsos.
// =====================================
const tesoreriaCaja = requiereRol(ROLES.TESORERIA, ROLES.ANALISTA_TESORERIA, ROLES.AUXILIAR_TESORERIA_CAJA)
// Contabilidad también ve los reembolsos: los marca como contabilizados en SIESA (2026-11-11)
const cajaODireccion = requiereRol(ROLES.TESORERIA, ROLES.ANALISTA_TESORERIA, ROLES.AUXILIAR_TESORERIA_CAJA, ROLES.DIRECCION_NEGOCIO, ROLES.CONTABILIDAD)

router.get('/caja-menor/cajas', tesoreriaCaja, CajaMenorController.cajas)
router.get('/caja-menor/cajas/:id/historial', tesoreriaCaja, validarHistorialCaja, handleInputErrors, CajaMenorController.historial)
router.get('/caja-menor/cajas/:id/historial/exportar', tesoreriaCaja, validarHistorialCaja, handleInputErrors, CajaMenorController.exportarHistorial)
router.post('/caja-menor/cajas', soloTesoreria, validarCaja, handleInputErrors, CajaMenorController.crearCaja)
router.put('/caja-menor/cajas/:id', soloTesoreria, validarActualizarCaja, handleInputErrors, CajaMenorController.actualizarCaja)
router.get('/caja-menor/usuarios', soloTesoreria, CajaMenorController.usuarios)
router.put('/caja-menor/usuarios/:usuarioId', soloTesoreria, validarAsignacion, handleInputErrors, CajaMenorController.asignar)

router.post('/caja-menor/pagar', tesoreriaCaja, validarPagoCaja, handleInputErrors, CajaMenorController.pagar)
router.post('/caja-menor/gastos/:id/legalizar', tesoreriaCaja, recibirDocumentos, leerDatosJson, validarLegalizacionCaja, handleInputErrors, CajaMenorController.legalizarGasto)
router.post('/caja-menor/gastos/:id/soportes', tesoreriaCaja, recibirDocumentos, validarId, handleInputErrors, CajaMenorController.subirSoportes)
router.post('/caja-menor/gastos/:id/deshacer', tesoreriaCaja, validarId, handleInputErrors, CajaMenorController.deshacerLegalizacion)

router.get('/caja-menor/reembolsos', cajaODireccion, validarListadoReembolsos, handleInputErrors, CajaMenorController.reembolsos)
router.post('/caja-menor/reembolsos', tesoreriaCaja, validarNuevoReembolso, handleInputErrors, CajaMenorController.crearReembolso)
router.get('/caja-menor/reembolsos/exportar', cajaODireccion, validarListadoReembolsos, handleInputErrors, CajaMenorController.exportarReembolsos)
router.get('/caja-menor/reembolsos/:id', cajaODireccion, validarId, handleInputErrors, CajaMenorController.reembolso)
router.post('/caja-menor/reembolsos/:id/agregar', tesoreriaCaja, validarGastosReembolso, handleInputErrors, CajaMenorController.agregar)
router.post('/caja-menor/reembolsos/:id/quitar', tesoreriaCaja, validarGastosReembolso, handleInputErrors, CajaMenorController.quitar)
router.post('/caja-menor/reembolsos/:id/enviar', tesoreriaCaja, validarId, handleInputErrors, CajaMenorController.enviar)
router.post('/caja-menor/reembolsos/:id/anular', tesoreriaCaja, validarId, handleInputErrors, CajaMenorController.anular)
router.post('/caja-menor/reembolsos/:id/aprobar', soloDireccion, validarId, handleInputErrors, CajaMenorController.aprobar)
router.post('/caja-menor/reembolsos/:id/rechazar', soloDireccion, validarId, validarMotivo, handleInputErrors, CajaMenorController.rechazar)
router.post('/caja-menor/reembolsos/:id/contabilizar', soloContabilidad, validarContabilizarReembolso, handleInputErrors, CajaMenorController.contabilizar)
router.post('/caja-menor/reembolsos/:id/legalizar', tesoreriaCaja, recibirDocumentos, leerDatosJson, validarLegalizacionReembolso, handleInputErrors, CajaMenorController.legalizar)


// ── Cuentas de cobro de tramitadores (llegan con el visto bueno de Torre de control) ──
const tesoreriaTramitadores = requiereRol(ROLES.TESORERIA, ROLES.ANALISTA_TESORERIA)
router.get('/cuentas-tramitadores', tesoreriaTramitadores, CuentasCobroTesoreriaController.listar)
router.get('/cuentas-tramitadores/:id', tesoreriaTramitadores, validarId, handleInputErrors, CuentasCobroTesoreriaController.detalle)
router.get('/cuentas-tramitadores/:id/pdf', tesoreriaTramitadores, validarId, handleInputErrors, CuentasCobroTesoreriaController.pdf)
router.get('/cuentas-tramitadores/:id/soporte-pago', tesoreriaTramitadores, validarId, handleInputErrors, CuentasCobroTesoreriaController.soportePago)
router.post('/cuentas-tramitadores/:id/pagar',
  tesoreriaTramitadores,
  recibirSoportePago,
  validarId,
  body('fechaPago').isISO8601({ strict: true }).withMessage('Indique la fecha de pago'),
  body('observacion').optional({ values: 'falsy' }).isString().isLength({ max: 1000 }),
  body('bolsaId').isInt({ min: 1 }).withMessage('Elija la bolsa con que se paga'),
  handleInputErrors,
  CuentasCobroTesoreriaController.pagar
)
// Ajuste de la retención que calculó Nodex (con motivo)
router.put('/cuentas-tramitadores/:id/retencion',
  tesoreriaTramitadores,
  validarId,
  body('valor').isFloat({ min: 0 }).withMessage('La retención debe ser un valor de cero o más'),
  body('motivo').isString().trim().notEmpty().withMessage('Indique el motivo del ajuste').isLength({ max: 1000 }),
  handleInputErrors,
  CuentasCobroTesoreriaController.ajustarRetencion
)

export default router

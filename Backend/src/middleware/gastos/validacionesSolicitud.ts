import { body, param, query } from 'express-validator'
import { ESTADOS_GASTO, LISTA_TIPOS_CUENTA_COBRO, MOTIVOS_NOVEDAD_PAGO } from '../../services/gastos/constantes'

// Validan forma y tipos. Las reglas de negocio (tipo de gasto, beneficiario,
// relaciones) se validan en services/gastos/solicitudesGasto.ts
const idOpcional = (campo: string) =>
  body(campo)
    .optional({ values: 'null' })
    .isInt({ min: 1 }).withMessage(`${campo} no válido`)
    .toInt()

const textoOpcional = (campo: string, max: number) =>
  body(campo)
    .optional({ values: 'null' })
    .isString().withMessage(`${campo} debe ser texto`)
    .trim()
    .isLength({ max }).withMessage(`${campo} no puede superar ${max} caracteres`)

export const validarId = param('id').isInt({ min: 1 }).withMessage('Id no válido').toInt()

export const validarGasto = [
  body('operacionId').isInt({ min: 1 }).withMessage('Debe seleccionar la operación').toInt(),
  body('bolsaId').isInt({ min: 1 }).withMessage('Debe seleccionar la bolsa').toInt(),
  body('tipoGastoId').isInt({ min: 1 }).withMessage('Debe seleccionar el tipo de gasto').toInt(),
  body('formaPagoId').isInt({ min: 1 }).withMessage('Debe seleccionar la forma de pago').toInt(),
  idOpcional('solicitudTramiteId'),
  idOpcional('tramitadorId'),
  idOpcional('beneficiarioId'),
  idOpcional('anticipoId'),

  body('conceptoPago')
    .isString().trim()
    .notEmpty().withMessage('El concepto de pago es obligatorio')
    .isLength({ max: 200 }).withMessage('El concepto de pago no puede superar 200 caracteres'),

  body('valorSolicitado')
    .isFloat({ gt: 0 }).withMessage('El valor solicitado debe ser un número mayor a cero')
    .toFloat(),

  // Retención (solo inmuebles; vacía = valores por defecto)
  body('valorLiquidacion')
    .optional({ values: 'falsy' })
    .isFloat({ gt: 0 }).withMessage('El valor de la liquidación debe ser un número mayor a cero')
    .toFloat(),
  body('baseRetencion')
    .optional({ values: 'falsy' })
    .isFloat({ min: 0 }).withMessage('La base de retención debe ser un número mayor o igual a cero')
    .toFloat(),
  body('porcentajeRetencion')
    .optional({ values: 'null' })
    .isFloat({ min: 0, max: 100 }).withMessage('El porcentaje de retención debe estar entre 0 y 100')
    .toFloat(),

  body('reembolsable').optional().isBoolean().withMessage('Reembolsable debe ser verdadero o falso').toBoolean(),

  // Legalizado con varias facturas guarda sus números separados por coma
  textoOpcional('numeroFactura', 250),
  textoOpcional('matriculaInmobiliaria', 50),
  textoOpcional('placa', 100),
  textoOpcional('transito', 100),
  textoOpcional('contrato', 50),
  textoOpcional('nombreClienteBanco', 200),
  textoOpcional('identificacionClienteBanco', 30),
  textoOpcional('codigoBpr', 50),
  textoOpcional('observacion', 2000),
  // Solo en la edición del Administrador fuera de Solicitado (el servicio lo exige)
  textoOpcional('motivo', 500),

  body('beneficiario').optional({ values: 'null' }).isObject().withMessage('Beneficiario no válido'),
  body('beneficiario.identificacion').optional().isString().trim().isLength({ max: 30 }),
  body('beneficiario.nombre').optional().isString().trim().isLength({ max: 200 }),
  body('beneficiario.tipoIdentificacion').optional({ values: 'null' }).isString().trim().isLength({ max: 10 }),
  body('beneficiario.banco').optional({ values: 'null' }).isString().trim().isLength({ max: 100 }),
  body('beneficiario.tipoCuenta').optional({ values: 'falsy' }).isIn(['AHORROS', 'CORRIENTE']).withMessage('Tipo de cuenta no válido'),
  body('beneficiario.numeroCuenta').optional({ values: 'null' }).isString().trim().isLength({ max: 30 }),
  body('beneficiario.correo').optional({ values: 'falsy' }).isEmail().withMessage('Correo del beneficiario no válido')
]

export const validarAnulacion = [
  validarId,
  body('motivo')
    .isString().trim()
    .notEmpty().withMessage('Debe indicar el motivo de la anulación')
    .isLength({ max: 1000 }).withMessage('El motivo no puede superar 1000 caracteres')
]

// Reversar la legalización de una cuenta de cobro
export const validarReverso = [
  validarId,
  body('motivo')
    .isString().trim()
    .notEmpty().withMessage('Debe indicar el motivo del reverso')
    .isLength({ max: 1000 }).withMessage('El motivo no puede superar 1000 caracteres')
]

// Contabilidad marca un reembolso de caja menor como contabilizado en SIESA
export const validarContabilizarReembolso = [
  validarId,
  body('documentoContable')
    .isString().trim()
    .notEmpty().withMessage('Indique el documento contable de SIESA')
    .isLength({ max: 100 }).withMessage('El documento contable no puede superar 100 caracteres')
]

// Corrección del valor de un gasto pagado (Administrador de Gastos)
export const validarCorreccionValor = [
  validarId,
  body('valorSolicitado').isFloat({ gt: 0 }).withMessage('El valor solicitado debe ser mayor a cero').toFloat(),
  body('valorPagado').isFloat({ gt: 0 }).withMessage('El valor pagado debe ser mayor a cero').toFloat(),
  body('motivo')
    .isString().trim()
    .notEmpty().withMessage('Debe indicar el motivo de la corrección')
    .isLength({ max: 1000 }).withMessage('El motivo no puede superar 1000 caracteres')
]

export const validarBolsa = [
  body('nombre')
    .optional()
    .isString().trim()
    .notEmpty().withMessage('El nombre de la bolsa es obligatorio')
    .isLength({ max: 100 }).withMessage('El nombre no puede superar 100 caracteres'),
  body('lineaNegocio').optional({ values: 'null' }).isString().trim().isLength({ max: 100 }),
  body('activo').optional().isBoolean().withMessage('Activo debe ser verdadero o falso'),
  body('sinSaldo').optional().isBoolean().withMessage('Sin saldo debe ser verdadero o falso')
]

export const validarCrearBolsa = [
  body('nombre').exists().withMessage('El nombre de la bolsa es obligatorio'),
  body('tipo').optional({ values: 'falsy' }).isIn(['GENERAL', 'ANTICIPOS', 'FACTURAS']).withMessage('Tipo de bolsa no válido'),
  ...validarBolsa
]

export const validarRecarga = [
  validarId,
  body('valor').isFloat({ gt: 0 }).withMessage('El valor de la recarga debe ser mayor a cero').toFloat(),
  body('observacion').optional({ values: 'null' }).isString().trim().isLength({ max: 1000 })
]

export const validarAjuste = [
  validarId,
  body('valor')
    .isFloat().withMessage('El valor del ajuste debe ser un número (negativo para restar)')
    .custom(valor => Number(valor) !== 0).withMessage('El valor del ajuste no puede ser cero')
    .toFloat(),
  body('observacion')
    .isString().trim()
    .notEmpty().withMessage('Debe explicar el motivo del ajuste')
    .isLength({ max: 1000 }),
  // Bolsas de anticipos: cliente al que se le ajusta el saldo
  body('clienteId').optional({ values: 'falsy' }).isInt({ min: 1 }).withMessage('Cliente no válido').toInt()
]

// Tesorería programa el pago (aún no descuenta la bolsa)
export const validarProgramacion = [
  body('bolsaId').isInt({ min: 1 }).withMessage('Debe seleccionar la bolsa').toInt(),
  body('fechaPago').isISO8601({ strict: true }).withMessage('Fecha programada no válida'),
  body('observacion').optional({ values: 'null' }).isString().trim().isLength({ max: 1000 }),
  body('gastos')
    .isArray({ min: 1, max: 200 }).withMessage('Debe seleccionar entre 1 y 200 gastos'),
  body('gastos.*.id').isInt({ min: 1 }).withMessage('Gasto no válido').toInt(),
  body('gastos.*.valorProgramado')
    .isFloat({ gt: 0 }).withMessage('El valor a pagar de cada gasto debe ser mayor a cero')
    .toFloat(),
]

// Pago directo de compras de certificados
export const validarPagoDirecto = [
  body('bolsaId').isInt({ min: 1 }).withMessage('Debe seleccionar la bolsa').toInt(),
  body('fechaPago').isISO8601({ strict: true }).withMessage('Fecha de pago no válida'),
  body('observacion').optional({ values: 'null' }).isString().trim().isLength({ max: 1000 }),
  body('gastos').isArray({ min: 1, max: 200 }).withMessage('Debe seleccionar entre 1 y 200 gastos'),
  body('gastos.*.id').isInt({ min: 1 }).withMessage('Gasto no válido').toInt(),
  body('gastos.*.valorRealmentePagado').isFloat({ gt: 0 }).withMessage('El valor pagado de cada gasto debe ser mayor a cero').toFloat(),
  body('soporteCompartido').optional().isBoolean().toBoolean()
]

// Gastos del lote a aprobar (opcional: sin lista se aprueban todos los pendientes)
export const validarAprobacionLote = [
  validarId,
  body('gastoIds').optional({ values: 'null' }).isArray({ min: 1, max: 200 }).withMessage('Seleccione los gastos'),
  body('gastoIds.*').isInt({ min: 1 }).withMessage('Gasto no válido').toInt()
]

// Rechazar (Dirección) o quitar (Tesorería) gastos del lote: siempre con motivo
export const validarSalidaLote = [
  validarId,
  body('gastoIds').isArray({ min: 1, max: 200 }).withMessage('Seleccione los gastos'),
  body('gastoIds.*').isInt({ min: 1 }).withMessage('Gasto no válido').toInt(),
  body('motivo').isString().trim().isLength({ min: 3, max: 500 }).withMessage('Indique el motivo (mínimo 3 caracteres)')
]

export const validarNovedadPago = [
  body('gastoIds').isArray({ min: 1, max: 200 }).withMessage('Seleccione los gastos'),
  body('gastoIds.*').isInt({ min: 1 }).withMessage('Gasto no válido').toInt(),
  body('motivo').isIn(Object.keys(MOTIVOS_NOVEDAD_PAGO)).withMessage('Elija el motivo'),
  body('observacion').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }).withMessage('La observación puede tener máximo 500 caracteres')
]

export const validarConfirmacionPago = [
  validarId,
  body('fechaPago').isISO8601({ strict: true }).withMessage('Fecha de pago no válida'),
  body('observacion').optional({ values: 'null' }).isString().trim().isLength({ max: 1000 })
]

// Uno o varios lotes aprobados con el mismo soporte del banco
export const validarConfirmacionPagos = [
  body('loteIds').isArray({ min: 1, max: 100 }).withMessage('Seleccione entre 1 y 100 lotes'),
  body('loteIds.*').isInt({ min: 1 }).withMessage('Lote no válido').toInt(),
  body('fechaPago').isISO8601({ strict: true }).withMessage('Fecha de pago no válida'),
  body('observacion').optional({ values: 'null' }).isString().trim().isLength({ max: 1000 }),
  body('soporteCompartido').optional().isBoolean().toBoolean()
]

// ── Legalización ──────────────────────────

const fechaOpcional = (campo: string) =>
  body(campo).optional({ values: 'falsy' }).isISO8601({ strict: true }).withMessage('Fecha no válida')

export const validarCuentaCobro = [
  body('numeroCuentaCobro')
    .isString().trim()
    .notEmpty().withMessage('El número de la cuenta de cobro es obligatorio')
    .isLength({ max: 50 }).withMessage('El número no puede superar 50 caracteres'),
  body('tipo')
    .isIn(LISTA_TIPOS_CUENTA_COBRO).withMessage('Seleccione el tipo de cuenta de cobro'),
  // Obligatoria al crear y al editar (pedido del usuario, 2026-12-02)
  body('fechaRadicacion').isISO8601({ strict: true }).withMessage('Indique la fecha de radicación de la cuenta de cobro'),
  body('observacion').optional({ values: 'null' }).isString().trim().isLength({ max: 2000 })
]

export const validarAgregarGastos = [
  validarId,
  body('gastoIds').isArray({ min: 1, max: 200 }).withMessage('Debe seleccionar entre 1 y 200 gastos'),
  body('gastoIds.*').isInt({ min: 1 }).withMessage('Gasto no válido').toInt()
]

export const validarFactura = [
  validarId,
  body('numeroFactura').optional({ values: 'null' }).isString().trim().isLength({ max: 50 }),
  body('tieneFacturaReal').isBoolean().withMessage('Indique si tiene factura real').toBoolean(),
  // Una factura (valorFactura) o varias (facturas: hasta 4, cada una con su número, tercero y valor)
  body('valorFactura').if(body('facturas').not().exists()).isFloat({ gt: 0 }).withMessage('El valor de la factura debe ser mayor a cero').toFloat(),
  body('facturas').optional().isArray({ min: 1, max: 4 }).withMessage('Registre entre 1 y 4 facturas'),
  body('facturas.*.numeroFactura').optional({ values: 'null' }).isString().trim().isLength({ max: 50 }).withMessage('El número de factura no puede superar 50 caracteres'),
  body('facturas.*.identificacionTercero').optional({ values: 'null' }).isString().trim().isLength({ max: 30 }).withMessage('La identificación del tercero no puede superar 30 caracteres'),
  body('facturas.*.nombreTercero').optional({ values: 'null' }).isString().trim().isLength({ max: 200 }).withMessage('El nombre del tercero no puede superar 200 caracteres'),
  body('facturas.*.valor').isFloat({ gt: 0 }).withMessage('El valor de cada factura debe ser mayor a cero').toFloat(),
  body('identificacionTerceroReal').optional({ values: 'null' }).isString().trim().isLength({ max: 30 }),
  body('nombreTerceroReal').optional({ values: 'null' }).isString().trim().isLength({ max: 200 }),
  body('observacion').optional({ values: 'null' }).isString().trim().isLength({ max: 2000 })
]

export const validarLegalizar = [validarId, fechaOpcional('fechaRadicacion')]

export const validarReintegrar = [
  validarId,
  body('fechaReintegro').isISO8601({ strict: true }).withMessage('Indique la fecha en que se recibió el reintegro')
]

// ── Contabilidad ──────────────────────────

export const validarEgreso = [
  validarId,
  body('numeroEgreso')
    .isString().trim()
    .notEmpty().withMessage('Indique el número de egreso')
    .isLength({ max: 50 }).withMessage('El número de egreso no puede superar 50 caracteres')
]

export const validarContabilizacion = [
  body('cuentas').isArray({ min: 1, max: 200 }).withMessage('Seleccione entre 1 y 200 cuentas de cobro'),
  body('cuentas.*.id').isInt({ min: 1 }).withMessage('Cuenta de cobro no válida').toInt(),
  body('cuentas.*.documentoContable')
    .isString().trim()
    .notEmpty().withMessage('El documento contable es obligatorio en cada cuenta')
    .isLength({ max: 50 }).withMessage('El documento contable no puede superar 50 caracteres'),
  fechaOpcional('fechaContabilizacion')
]

// ── Tablero y reportes ────────────────────

const fechaQuery = (campo: string) =>
  query(campo).optional({ values: 'falsy' }).isISO8601({ strict: true }).withMessage('Fecha no válida')

export const validarFiltrosTablero = [
  query('bolsaId').optional({ values: 'falsy' }).isInt({ min: 1 }).withMessage('Bolsa no válida'),
  fechaQuery('desde'),
  fechaQuery('hasta')
]

export const validarFiltrosPagadoTramitador = [
  ...validarFiltrosTablero,
  query('busqueda').optional().isString().isLength({ max: 100 }).withMessage('Búsqueda no válida'),
  query('estadoTramite').optional().isString().isLength({ max: 100 }).withMessage('Estado del trámite no válido'),
  query('mostrar').optional({ values: 'falsy' }).isIn(['todos', 'porJustificar', 'reintegroPendiente']).withMessage('Opción no válida'),
  query('centroCostos').optional().isString().isLength({ max: 100 }).withMessage('Centro de costos no válido')
]

export const validarFiltrosReporte = [
  ...validarFiltrosTablero,
  query('estado').optional({ values: 'falsy' }).isIn(Object.values(ESTADOS_GASTO)).withMessage('Estado no válido')
]

export const validarListadoLotes = [
  query('busqueda').optional().isString().trim().isLength({ max: 100 }),
  query('bolsaId').optional({ values: 'falsy' }).isInt({ min: 1 }).withMessage('Bolsa no válida'),
  query('desde').optional({ values: 'falsy' }).isISO8601({ strict: true }).withMessage('Fecha no válida'),
  query('hasta').optional({ values: 'falsy' }).isISO8601({ strict: true }).withMessage('Fecha no válida'),
  query('egreso').optional({ values: 'falsy' }).isIn(['pendiente', 'registrado', 'no-aplica']),
  // Filtros por columna de Contabilidad → Egresos
  query('lote').optional({ values: 'falsy' }).isInt({ min: 1 }).withMessage('Número de lote no válido'),
  query('creadoPor').optional({ values: 'falsy' }).isInt({ min: 1 }).withMessage('Usuario no válido'),
  query('numeroEgreso').optional({ values: 'falsy' }).isString().trim().isLength({ max: 50 }),
  query('gasto').optional({ values: 'falsy' }).isString().trim().isLength({ max: 100 }),
  query('valor').optional({ values: 'falsy' }).isFloat({ min: 0 }).withMessage('Valor no válido'),
  // Uno o varios estados del lote separados por coma (PROGRAMADO,APROBADO)
  query('estado').optional({ values: 'falsy' }).matches(/^(PROGRAMADO|APROBADO|PAGADO|RECHAZADO)(,(PROGRAMADO|APROBADO|PAGADO|RECHAZADO))*$/).withMessage('Estado no válido'),
  query('pagina').optional().isInt({ min: 1 }).toInt()
]

export const validarContabilizacionGastos = [
  body('gastos').isArray({ min: 1, max: 200 }).withMessage('Seleccione entre 1 y 200 gastos'),
  body('gastos.*.id').isInt({ min: 1 }).withMessage('Gasto no válido').toInt(),
  body('gastos.*.documentoContable')
    .isString().trim()
    .notEmpty().withMessage('El documento contable es obligatorio en cada gasto')
    .isLength({ max: 50 }).withMessage('El documento contable no puede superar 50 caracteres'),
  fechaOpcional('fechaContabilizacion')
]

export const validarListado = [
  // Los filtros vacíos (formularios GET) se ignoran
  query('alcance').optional({ values: 'falsy' }).isIn(['mios', 'todos']).withMessage('Alcance no válido'),
  query('estado').optional({ values: 'falsy' }).isIn(Object.values(ESTADOS_GASTO)).withMessage('Estado no válido'),
  query('tipoGastoId').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
  query('bolsaId').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
  query('reembolsable').optional({ values: 'falsy' }).isIn(['si', 'no']).withMessage('reembolsable debe ser si o no'),
  query('sinCuentaCobro').optional().isIn(['si']),
  query('soporteTramitador').optional({ values: 'falsy' }).isIn(['si', 'no']),
  query('pagados').optional({ values: 'falsy' }).isIn(['si']),
  query('certificados').optional({ values: 'falsy' }).isIn(['si', 'no']),
  query('conTramite').optional({ values: 'falsy' }).isIn(['si', 'no']),
  query('anticipo').optional({ values: 'falsy' }).isIn(['si', 'no']),
  query('reintegroPendiente').optional({ values: 'falsy' }).isIn(['si']),
  query(['operacionId', 'tramitadorId', 'creadoPor', 'lotePagoId']).optional({ values: 'falsy' }).isInt({ min: 1 }).withMessage('Filtro no válido'),
  // Nombre del archivo exportado (solo letras, números y guiones)
  query('archivo').optional({ values: 'falsy' }).matches(/^[a-z0-9-]{1,50}$/).withMessage('Nombre de archivo no válido'),
  query(['desde', 'hasta', 'pagoDesde', 'pagoHasta']).optional({ values: 'falsy' }).isISO8601({ strict: true }).withMessage('Fecha no válida'),
  query('orden').optional({ values: 'falsy' }).isIn(['recientes', 'antiguos', 'pagoReciente', 'valorMayor', 'valorMenor']),
  query('totales').optional({ values: 'falsy' }).isIn(['si']),
  query('busqueda').optional().isString().trim().isLength({ max: 100 }),
  query('pagina').optional().isInt({ min: 1 }).toInt(),
  // 1000 = "Seleccionar los N" de las bandejas paginadas (traerGastosFiltrados en Nodex Gastos)
  query('tamano').optional().isInt({ min: 1, max: 1000 }).toInt()
]

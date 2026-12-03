import XLSX from 'xlsx'
import type { FiltrosHistorialCaja, historialCaja } from './cajaMenor'
import type ReembolsosCaja from '../../models/gastos/reembolsosCaja'
import { fechaHora, hoja } from './excelArqueo'
import { formatoMoneda } from './formato'
import type LegalizacionesCajaFacturas from '../../models/gastos/legalizacionesCajaFacturas'

// Solo con varias facturas: número · fecha · beneficiario · valor de cada una
const detalleDeFacturas = (facturas: LegalizacionesCajaFacturas[] | undefined) =>
  (facturas?.length ?? 0) < 2 ? '' : facturas!.map(f => [
    f.numeroFactura, f.fechaFactura, `${f.beneficiario} (${f.tipoIdentificacion} ${f.identificacion})`, formatoMoneda(f.valor)
  ].join(' · ')).join(' | ')

// =====================================
// EXCEL DEL HISTORIAL DE UNA CAJA MENOR
// Lo entregado, lo legalizado y en qué reembolso quedó cada gasto (con los filtros de la pantalla)
// =====================================

const ESTADOS_REEMBOLSO: Record<string, string> = {
  BORRADOR: 'Borrador', POR_APROBAR: 'Por aprobar', APROBADO: 'Aprobado', LEGALIZADO: 'Legalizado', ANULADO: 'Anulado'
}

const numero = (valor: string | null | undefined) => (valor === null || valor === undefined ? '' : Number(valor))

export const generarExcelHistorialCaja = (
  caja: { nombre: string, saldoActual: string, fondoAsignado: string | null },
  historial: Awaited<ReturnType<typeof historialCaja>>,
  filtros: FiltrosHistorialCaja
) => {
  const libro = XLSX.utils.book_new()
  const { totales } = historial
  const periodo = filtros.desde || filtros.hasta ? `${filtros.desde ?? '…'} a ${filtros.hasta ?? '…'}` : 'Todo'

  const resumen = [
    [`Historial de ${caja.nombre}`, ''],
    ['Generado', fechaHora(new Date())],
    ['Entregas del período', periodo],
    ['Fondo asignado', Number(caja.fondoAsignado ?? 0)],
    ['Disponible hoy', Number(caja.saldoActual)],
    ['Total entregado (filtrado)', totales.entregado],
    ['Total de soportes legalizados (filtrado)', totales.soporte],
    ['Gastos', `${totales.cantidad} (${totales.sinLegalizar} sin legalizar)`]
  ]

  const filas = historial.gastos.map(g => {
    const l = g.legalizacionCaja
    return {
      Gasto: g.codigo,
      Concepto: g.conceptoPago,
      'Solicitado por': g.creador?.nombreUsuario ?? '',
      Estado: g.estado?.nombre ?? '',
      'Fecha de entrega': g.fechaPago ?? '',
      Entregado: numero(g.valorRealmentePagado),
      Factura: l?.numeroFactura ?? '',
      'Detalle de las facturas': detalleDeFacturas(l?.facturas),
      'Fecha de factura': l?.fechaFactura ?? '',
      Beneficiario: l?.beneficiario ?? '',
      'Tipo de documento': l?.tipoIdentificacion ?? '',
      'Identificación': l?.identificacion ?? '',
      'Placa / matrícula': l?.placa ?? l?.matriculaInmobiliaria ?? g.placa ?? g.matriculaInmobiliaria ?? '',
      'Quién legaliza': l?.quienLegaliza ?? '',
      'Valor del soporte': numero(l?.valorSoporte),
      'Diferencia (soporte − entregado)': numero(l?.diferencia),
      'Legalizado en Nodex': l ? fechaHora(l.createdAt) : '',
      'Registró': l?.registrador?.nombreUsuario ?? '',
      Reembolso: l?.reembolso?.codigo ?? '',
      'Estado del reembolso': l?.reembolso ? ESTADOS_REEMBOLSO[l.reembolso.estado] ?? l.reembolso.estado : '',
      'Reembolso legalizado el': l?.reembolso?.fechaLegalizacion ?? ''
    }
  })

  XLSX.utils.book_append_sheet(libro, hoja(filas, ['Entregado', 'Valor del soporte', 'Diferencia (soporte − entregado)'], resumen), 'Historial')
  return XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' }) as Buffer
}

// =====================================
// EXCEL DE LOS REEMBOLSOS DE CAJA MENOR (Contabilidad, 2026-11-12)
// Hoja "Reembolsos": uno por fila, con su aprobación y contabilización. Hoja "Gastos": cada gasto
// legalizado de esos reembolsos con la factura, el beneficiario y los valores, para registrarlos
// en SIESA sin abrir uno por uno.
// =====================================

export const generarExcelReembolsosCaja = (reembolsos: ReembolsosCaja[]) => {
  const libro = XLSX.utils.book_new()
  const total = reembolsos.reduce((suma, r) => suma + Number(r.total ?? 0), 0)

  const resumen = [
    ['Reembolsos de caja menor', ''],
    ['Generado', fechaHora(new Date())],
    ['Reembolsos', reembolsos.length],
    ['Total', total]
  ]

  const filasReembolsos = reembolsos.map(r => ({
    Reembolso: r.codigo,
    Caja: r.bolsa?.nombre ?? '',
    Estado: ESTADOS_REEMBOLSO[r.estado] ?? r.estado,
    Gastos: r.legalizaciones?.length ?? 0,
    Total: numero(r.total),
    'Creado': fechaHora(r.createdAt),
    'Creado por': r.creador?.nombreUsuario ?? '',
    'Enviado': fechaHora(r.fechaEnvio),
    'Aprobado': fechaHora(r.fechaAprobacion),
    'Aprobado por': r.aprobador?.nombreUsuario ?? '',
    'Dinero recibido el': r.fechaLegalizacion ?? '',
    'Contabilizado': fechaHora(r.contabilizadoEn),
    'Documento contable': r.documentoContable ?? '',
    'Contabilizado por': r.contabilizador?.nombreUsuario ?? '',
    'Observación': r.observacion ?? ''
  }))

  const filasGastos = reembolsos.flatMap(r => (r.legalizaciones ?? []).map(l => {
    const g = l.solicitudGasto
    return {
      Reembolso: r.codigo,
      Caja: r.bolsa?.nombre ?? '',
      Gasto: g?.codigo ?? '',
      Concepto: g?.conceptoPago ?? '',
      'Centro de costos': g?.operacion?.centroDeCostos ?? '',
      'Operación': g?.operacion?.nombreOperacion ?? '',
      'Solicitado por': g?.creador?.nombreUsuario ?? '',
      'Fecha de entrega': g?.fechaPago ?? '',
      Entregado: numero(g?.valorRealmentePagado),
      Factura: l.numeroFactura ?? '',
      'Fecha de factura': l.fechaFactura ?? '',
      Beneficiario: l.beneficiario ?? '',
      'Tipo de documento': l.tipoIdentificacion ?? '',
      'Identificación': l.identificacion ?? '',
      'Placa / matrícula': l.placa ?? l.matriculaInmobiliaria ?? g?.placa ?? g?.matriculaInmobiliaria ?? '',
      'Quién legaliza': l.quienLegaliza ?? '',
      'Valor del soporte': numero(l.valorSoporte),
      'Diferencia (soporte − entregado)': numero(l.diferencia),
      'Observación': l.observacion ?? ''
    }
  }))

  XLSX.utils.book_append_sheet(libro, hoja(filasReembolsos, ['Total'], resumen), 'Reembolsos')
  XLSX.utils.book_append_sheet(libro, hoja(filasGastos, ['Entregado', 'Valor del soporte', 'Diferencia (soporte − entregado)']), 'Gastos')
  return XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' }) as Buffer
}

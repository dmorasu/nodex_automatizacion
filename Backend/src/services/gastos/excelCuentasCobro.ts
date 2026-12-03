import XLSX from 'xlsx'
import type CuentasCobro from '../../models/gastos/cuentasCobro'
import { fechaHora, hoja } from './excelArqueo'

// =====================================
// EXCEL DE CUENTAS DE COBRO (Contabilidad → Cuentas por contabilizar, 2026-12-02)
// Hoja "Cuentas" con lo mismo de la tabla de la pantalla y hoja "Gastos" con cada gasto de cada
// cuenta, como el Excel de Cajas menores
// =====================================

const TIPOS: Record<string, string> = {
  POR_PAGO: 'Cuenta de cobro por pago',
  LEGALIZACION_SIN_PAGO: 'Cuenta de cobro legalización sin pago',
  ANTICIPO: 'Cuenta de cobro de anticipo'
}

const numero = (valor: string | null | undefined) => (valor === null || valor === undefined ? '' : Number(valor))

export const generarExcelCuentasCobro = (cuentas: CuentasCobro[]) => {
  const libro = XLSX.utils.book_new()
  const total = cuentas.reduce((suma, c) => suma + Number(c.totalLegalizado ?? 0), 0)

  const resumen = [
    ['Cuentas de cobro', ''],
    ['Generado', fechaHora(new Date())],
    ['Cuentas', cuentas.length],
    ['Total legalizado', total]
  ]

  const filasCuentas = cuentas.map(c => {
    const bolsas = [...new Set((c.lineas ?? []).map(l => l.solicitudGasto?.bolsa?.nombre).filter(Boolean))].sort()
    return {
      'Cuenta de cobro': c.numeroCuentaCobro,
      Tipo: TIPOS[c.tipo] ?? c.tipo,
      Estado: c.estado?.nombre ?? '',
      Bolsa: bolsas.join(', '),
      'Radicación': c.fechaRadicacion ?? '',
      'Legalizada': fechaHora(c.fechaLegalizacion),
      Gastos: c.lineas?.length ?? 0,
      Facturas: numero(c.totalFacturas),
      '4x1000': numero(c.totalCuatroXMil),
      'Total legalizado': numero(c.totalLegalizado),
      'Creada por': c.creador?.nombreUsuario ?? '',
      'Creada': fechaHora(c.createdAt),
      'Contabilizada': c.contabilizacion?.contabilizado ? 'Sí' : 'No',
      'Documento contable': c.contabilizacion?.contabilizado ? c.contabilizacion.documentoContable ?? '' : '',
      'Fecha de contabilización': c.contabilizacion?.contabilizado ? fechaHora(c.contabilizacion.fechaContabilizacion) : '',
      'Contabilizada por': c.contabilizacion?.contabilizado ? c.contabilizacion.contabilizador?.nombreUsuario ?? '' : '',
      'Observación': c.observacion ?? ''
    }
  })

  const filasGastos = cuentas.flatMap(c => (c.lineas ?? []).map(l => {
    const g = l.solicitudGasto
    return {
      'Cuenta de cobro': c.numeroCuentaCobro,
      Tipo: TIPOS[c.tipo] ?? c.tipo,
      Estado: c.estado?.nombre ?? '',
      Gasto: g?.codigo ?? '',
      Concepto: g?.conceptoPago ?? '',
      Bolsa: g?.bolsa?.nombre ?? '',
      'Centro de costos': g?.operacion?.centroDeCostos ?? '',
      'Operación': g?.operacion?.nombreOperacion ?? '',
      Beneficiario: g?.beneficiario?.nombre ?? '',
      'Identificación beneficiario': g?.beneficiario?.identificacion ?? '',
      'Placa / matrícula': g?.placa ?? g?.matriculaInmobiliaria ?? '',
      'Fecha de pago': g?.fechaPago ?? '',
      'N.º de egreso': g?.numeroEgreso ?? '',
      Pagado: numero(g?.valorRealmentePagado),
      Factura: g?.numeroFactura ?? '',
      'Factura real': l.tieneFacturaReal ? 'Sí' : 'No',
      'Tercero de la factura': l.nombreTerceroReal ?? '',
      'Identificación del tercero': l.identificacionTerceroReal ?? '',
      'Valor factura': numero(l.valorFactura),
      '4x1000': numero(l.cuatroXMil),
      'Valor legalizado': numero(l.valorLegalizado)
    }
  }))

  XLSX.utils.book_append_sheet(libro, hoja(filasCuentas, ['Facturas', '4x1000', 'Total legalizado'], resumen), 'Cuentas')
  XLSX.utils.book_append_sheet(libro, hoja(filasGastos, ['Pagado', 'Valor factura', '4x1000', 'Valor legalizado']), 'Gastos')
  return XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' }) as Buffer
}

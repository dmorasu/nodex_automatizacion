import { db } from '../config/db'

// =====================================
// AJUSTES DE ESQUEMA DEL MÓDULO DE GASTOS
// sync() crea tablas nuevas pero no modifica las existentes. Estos ajustes
// cambian tablas ya creadas y se pueden ejecutar en cada arranque sin efecto
// repetido (cada uno revisa antes si hace falta).
// =====================================

const columnasDe = async (tabla: string) => {
  try {
    return await db.getQueryInterface().describeTable(tabla)
  } catch {
    return null // la tabla aún no existe
  }
}

// 2026-10-01 · La retención pasa del gasto a la factura real (gastos_facturas).
// El gasto ahora solo lleva el valor solicitado.
const retencionPasaALaFactura = async () => {
  const columnas = await columnasDe('gastos_solicitudes')
  if (!columnas) return

  // Las columnas viejas dejan de ser obligatorias (se conservan los datos)
  for (const columna of ['base_retencion', 'porcentaje_retencion', 'retencion_fuente', 'total_pagar']) {
    if (columnas[columna] && !columnas[columna].allowNull) {
      await db.query(`ALTER TABLE gastos_solicitudes ALTER COLUMN ${columna} DROP NOT NULL`)
    }
  }

  // Los gastos creados antes del cambio toman como valor solicitado su total a pagar
  if (columnas.total_pagar) {
    await db.query(`
      UPDATE gastos_solicitudes
      SET valor_solicitado_pago = total_pagar
      WHERE valor_solicitado_pago IS NULL AND total_pagar IS NOT NULL
    `)
  }

  if (columnas.valor_solicitado_pago?.allowNull) {
    await db.query(`
      UPDATE gastos_solicitudes SET valor_solicitado_pago = 0 WHERE valor_solicitado_pago IS NULL
    `)
    await db.query(`ALTER TABLE gastos_solicitudes ALTER COLUMN valor_solicitado_pago SET NOT NULL`)
  }
}

// 2026-10-02 · Los gastos NO reembolsables se contabilizan uno a uno (sin cuenta de cobro):
// el documento contable queda en el propio gasto.
const contabilizacionDeGastos = async () => {
  const columnas = await columnasDe('gastos_solicitudes')
  if (!columnas) return

  if (!columnas.documento_contable) {
    await db.query(`ALTER TABLE gastos_solicitudes ADD COLUMN documento_contable VARCHAR(50)`)
  }
  if (!columnas.fecha_contabilizacion) {
    await db.query(`ALTER TABLE gastos_solicitudes ADD COLUMN fecha_contabilizacion TIMESTAMP WITH TIME ZONE`)
  }
  if (!columnas.contabilizado_por) {
    await db.query(`ALTER TABLE gastos_solicitudes ADD COLUMN contabilizado_por INTEGER REFERENCES "Usuarios" (id)`)
  }
}

// 2026-10-02 · La retención vuelve al gasto, pero solo para inmuebles y con columnas
// nuevas (las viejas base_retencion, etc. conservan su historial sin tocarse).
const retencionAlCrearGasto = async () => {
  const columnas = await columnasDe('gastos_solicitudes')
  if (!columnas) return

  const nuevas: [string, string][] = [
    ['retencion_base', 'DECIMAL(15, 2)'],
    ['retencion_porcentaje', 'DECIMAL(10, 6)'],
    ['retencion_valor', 'DECIMAL(15, 2)'],
    ['retencion_total_pagar', 'DECIMAL(15, 2)'],
    // 2026-10-31 · Valor de la liquidación del inmueble (opcional)
    ['valor_liquidacion', 'DECIMAL(15, 2)']
  ]
  for (const [columna, tipo] of nuevas) {
    if (!columnas[columna]) await db.query(`ALTER TABLE gastos_solicitudes ADD COLUMN ${columna} ${tipo}`)
  }
}

// 2026-10-06 · Pago en tres pasos: Tesorería programa → Dirección de Negocio aprueba →
// Tesorería adjunta el soporte del banco y confirma. Los lotes que ya existían quedan PAGADO.
const pagoProgramado = async () => {
  const lotes = await columnasDe('gastos_lotes_pago')
  if (lotes) {
    const nuevas: [string, string][] = [
      ['estado', `VARCHAR(20) NOT NULL DEFAULT 'PAGADO'`],
      ['aprobado_por', 'INTEGER REFERENCES "Usuarios" (id)'],
      ['fecha_aprobacion', 'TIMESTAMP WITH TIME ZONE'],
      ['confirmado_por', 'INTEGER REFERENCES "Usuarios" (id)'],
      ['fecha_confirmacion', 'TIMESTAMP WITH TIME ZONE']
    ]
    for (const [columna, tipo] of nuevas) {
      if (!lotes[columna]) await db.query(`ALTER TABLE gastos_lotes_pago ADD COLUMN ${columna} ${tipo}`)
    }
  }

  const gastos = await columnasDe('gastos_solicitudes')
  if (gastos && !gastos.valor_programado) {
    await db.query(`ALTER TABLE gastos_solicitudes ADD COLUMN valor_programado DECIMAL(15, 2)`)
  }

  // Los estados nuevos van entre Solicitado y Pagado: se reordenan los existentes
  const orden: [string, number][] = [
    ['SOLICITADO', 1], ['PROGRAMADO', 2], ['APROBADO_PAGO', 3], ['PAGADO', 4], ['FACTURADO', 5],
    ['EN_CUENTA_COBRO', 6], ['LEGALIZADO', 7], ['CONTABILIZADO', 8]
  ]
  for (const [codigo, posicion] of orden) {
    await db.query(`UPDATE gastos_estados_gasto SET orden = :posicion WHERE codigo = :codigo AND orden <> :posicion`, { replacements: { codigo, posicion } })
  }
}

// 2026-10-07 · Anticipos de clientes del banco: bolsas de tipo ANTICIPOS con saldo por cliente.
// Las tablas nuevas (gastos_anticipos, gastos_clientes_empresariales, gastos_trazabilidad_anticipos)
// las crea sync(); aquí se agregan las columnas a las tablas que ya existían.
const anticiposDeClientes = async () => {
  const agregar = async (tabla: string, nuevas: [string, string][]) => {
    const columnas = await columnasDe(tabla)
    if (!columnas) return
    for (const [columna, tipo] of nuevas) {
      if (!columnas[columna]) await db.query(`ALTER TABLE ${tabla} ADD COLUMN ${columna} ${tipo}`)
    }
  }

  await agregar('gastos_bolsas', [['tipo', `VARCHAR(20) NOT NULL DEFAULT 'GENERAL'`]])
  // 2026-10-31 · ciudad: de la lista de municipios de Trámites (obligatoria en solicitudes de factura)
  await agregar('gastos_terceros', [['telefono', 'VARCHAR(30)'], ['direccion', 'VARCHAR(200)'], ['ciudad', 'VARCHAR(150)']])
  await agregar('gastos_solicitudes', [['anticipo_id', 'INTEGER REFERENCES gastos_anticipos (id) ON UPDATE CASCADE ON DELETE SET NULL']])
  await agregar('gastos_movimientos_bolsa', [
    ['cliente_id', 'INTEGER REFERENCES gastos_terceros (id) ON UPDATE CASCADE ON DELETE SET NULL'],
    ['anticipo_id', 'INTEGER REFERENCES gastos_anticipos (id) ON UPDATE CASCADE ON DELETE SET NULL']
  ])
  await agregar('gastos_documentos', [['anticipo_id', 'INTEGER REFERENCES gastos_anticipos (id) ON UPDATE CASCADE ON DELETE SET NULL']])

  // 2026-10-07 · El número de solicitud del anticipo es su código (ANT-…): se quita la columna
  // que se pedía aparte (solo existió en desarrollo, antes del primer despliegue)
  const anticipos = await columnasDe('gastos_anticipos')
  if (anticipos?.numero_solicitud) await db.query('ALTER TABLE gastos_anticipos DROP COLUMN numero_solicitud')

  // Saldo de cada cliente = suma de sus movimientos en la bolsa
  await db.query(`CREATE INDEX IF NOT EXISTS gastos_movimientos_bolsa_cliente ON gastos_movimientos_bolsa (bolsa_id, cliente_id) WHERE cliente_id IS NOT NULL`)
  await db.query(`CREATE INDEX IF NOT EXISTS gastos_solicitudes_anticipo ON gastos_solicitudes (anticipo_id) WHERE anticipo_id IS NOT NULL`)
}

// 2026-10-10 · Solicitudes de factura: misma tabla de anticipos con su clase y la factura que
// adjunta Contabilidad. Los anticipos que ya existen quedan como ANTICIPO por el DEFAULT
const solicitudesDeFactura = async () => {
  const columnas = await columnasDe('gastos_anticipos')
  if (!columnas) return
  const nuevas: [string, string][] = [
    ['clase', `VARCHAR(20) NOT NULL DEFAULT 'ANTICIPO'`],
    ['numero_factura', 'VARCHAR(50)'],
    ['fecha_facturacion', 'TIMESTAMP WITH TIME ZONE'],
    // 2026-10-31 · Referencia del pago: obligatoria cuando no hay soporte de la consignación
    ['referencia_pago', 'VARCHAR(100)'],
    // 2026-10-31 · IVA de las solicitudes de factura (tarifa y valor; la base es el valor consignado o recibido)
    ['iva_porcentaje', 'DECIMAL(10, 6)'],
    ['iva_valor', 'DECIMAL(15, 2)'],
    // 2026-11-09 · Base guardada y retención en la fuente (opcional) de las solicitudes de factura
    ['base_valor', 'DECIMAL(15, 2)'],
    ['retencion_porcentaje', 'DECIMAL(10, 6)'],
    ['retencion_valor', 'DECIMAL(15, 2)']
  ]
  for (const [columna, tipo] of nuevas) {
    if (!columnas[columna]) await db.query(`ALTER TABLE gastos_anticipos ADD COLUMN ${columna} ${tipo}`)
  }
  await db.query(`CREATE INDEX IF NOT EXISTS gastos_anticipos_clase_estado ON gastos_anticipos (clase, estado)`)

  // 2026-11-09 · Todo sale del valor consignado (antes, al facturar, del recibido) y con la retención
  // en la fuente si la tiene: base = consignado ÷ (1 + IVA − retención); IVA y retención sobre la
  // base. Las solicitudes con tarifa guardada se recalculan (también la base, que antes no se
  // guardaba). Se puede repetir: el resultado es siempre el mismo y solo toca las que no coinciden
  const [, corregidas] = await db.query(`
    UPDATE gastos_anticipos a
    SET base_valor = c.base, iva_valor = c.iva, retencion_valor = c.retencion
    FROM (
      SELECT id,
        ROUND(base_exacta, 2) AS base,
        ROUND(base_exacta * iva_porcentaje, 2) AS iva,
        CASE WHEN retencion_porcentaje IS NULL THEN NULL ELSE ROUND(base_exacta * retencion_porcentaje, 2) END AS retencion
      FROM (
        SELECT id, iva_porcentaje, retencion_porcentaje,
          valor_consignado / (1 + iva_porcentaje - COALESCE(retencion_porcentaje, 0)) AS base_exacta
        FROM gastos_anticipos
        WHERE clase = 'FACTURA' AND iva_porcentaje IS NOT NULL
      ) t
    ) c
    WHERE a.id = c.id
      AND (a.base_valor IS DISTINCT FROM c.base OR a.iva_valor IS DISTINCT FROM c.iva OR a.retencion_valor IS DISTINCT FROM c.retencion)
  `)
  const cantidad = (corregidas as { rowCount?: number })?.rowCount
  if (cantidad) console.log(`🧾 Base, IVA y retención sobre el valor consignado: recalculadas ${cantidad} solicitudes de factura`)
}

// 2026-10-10 · Caja menor: fondo y tope de alerta en las bolsas de caja menor, y el comprobante
// del reembolso en los documentos (las tablas nuevas las crea sync())
const cajaMenor = async () => {
  const bolsas = await columnasDe('gastos_bolsas')
  if (bolsas) {
    const nuevas: [string, string][] = [
      ['fondo_asignado', 'DECIMAL(15, 2)'],
      ['tope_alerta', 'DECIMAL(15, 2)'],
      ['alerta_tope_enviada', 'BOOLEAN NOT NULL DEFAULT false']
    ]
    for (const [columna, tipo] of nuevas) {
      if (!bolsas[columna]) await db.query(`ALTER TABLE gastos_bolsas ADD COLUMN ${columna} ${tipo}`)
    }
  }
  const documentos = await columnasDe('gastos_documentos')
  if (documentos && !documentos.reembolso_caja_id) {
    await db.query('ALTER TABLE gastos_documentos ADD COLUMN reembolso_caja_id INTEGER REFERENCES gastos_reembolsos_caja (id) ON UPDATE CASCADE ON DELETE SET NULL')
  }
}

export const ajustarEsquemaGastos = async () => {
  await retencionPasaALaFactura()
  await contabilizacionDeGastos()
  await retencionAlCrearGasto()
  await pagoProgramado()
  await anticiposDeClientes()
  await solicitudesDeFactura()
  await cajaMenor()
  await usosDeTiposDocumento()
  await bolsasSinSaldo()
  await parametrosConValoresGrandes()
  await tramitadorDesdeElTramite()
  await contabilizacionReembolsosCaja()
  await placaConVariasPlacas()
  await tipoCuentaCobro()
  await variasFacturasPorGasto()
  await variasFacturasEnCajaMenor()
  await reintegroDesdeElTramite()
  await cuentaBancariaDeLasBolsas()
  await egresoQueNoAplica()
  await giroDeDocumentosGasto()
  await bancoDeLasCuentasBancarias()
}

// Bancos con que arranca el catálogo (el Administrador agrega, renombra o desactiva los demás)
const BANCOS_INICIALES = [
  'Banco Agrario', 'Banco AV Villas', 'Banco Caja Social', 'Banco de Bogotá', 'Banco de Occidente',
  'Banco Falabella', 'Banco GNB Sudameris', 'Banco Pichincha', 'Banco Popular', 'Bancolombia',
  'BBVA', 'Davivienda', 'Itaú', 'Scotiabank Colpatria'
]

// 2026-12-02 · Catálogo de bancos (gastos_bancos, lo crea sync()): la cuenta bancaria guarda el banco
// elegido (banco_id). Solo agrega: la columna, la lista inicial si el catálogo está vacío y, en las
// cuentas que ya existen, el banco del catálogo con el mismo nombre
const bancoDeLasCuentasBancarias = async () => {
  const cuentas = await columnasDe('gastos_cuentas_bancarias')
  if (cuentas && !cuentas.banco_id) {
    await db.query(`
      ALTER TABLE gastos_cuentas_bancarias ADD COLUMN banco_id INTEGER
        REFERENCES gastos_bancos (id) ON UPDATE CASCADE ON DELETE SET NULL
    `)
  }
  if (!(await columnasDe('gastos_bancos'))) return
  const [[{ cantidad }]] = await db.query('SELECT COUNT(*)::int AS cantidad FROM gastos_bancos') as [{ cantidad: number }[], unknown]
  if (cantidad === 0) {
    await db.query(
      `INSERT INTO gastos_bancos (nombre, activo, created_at, updated_at) SELECT unnest(ARRAY[:nombres]::varchar[]), true, NOW(), NOW()`,
      { replacements: { nombres: BANCOS_INICIALES } }
    )
  }
  await db.query(`
    UPDATE gastos_cuentas_bancarias c SET banco_id = b.id
    FROM gastos_bancos b
    WHERE c.banco_id IS NULL AND lower(trim(c.banco)) = lower(b.nombre)
  `)
}

// 2026-12-02 · El visor de documentos de Nodex Gastos gira las imágenes y guarda el giro (como
// "DocumentosSolicitud".rotacion en Trámites). Solo agrega
const giroDeDocumentosGasto = async () => {
  const columnas = await columnasDe('gastos_documentos')
  if (columnas && !columnas.rotacion) {
    await db.query('ALTER TABLE gastos_documentos ADD COLUMN rotacion INTEGER NOT NULL DEFAULT 0')
  }
}

// 2026-12-02 · Cada bolsa puede pertenecer a una cuenta bancaria (gastos_cuentas_bancarias, la crea
// sync() antes de este ajuste) para comparar el saldo del banco con la suma de sus bolsas. Solo agrega
const cuentaBancariaDeLasBolsas = async () => {
  const bolsas = await columnasDe('gastos_bolsas')
  if (bolsas && !bolsas.cuenta_bancaria_id) {
    await db.query(`
      ALTER TABLE gastos_bolsas ADD COLUMN cuenta_bancaria_id INTEGER
        REFERENCES gastos_cuentas_bancarias (id) ON UPDATE CASCADE ON DELETE SET NULL
    `)
  }
}

// 2026-12-02 · Contabilidad marca los pagos viejos que nunca tendrán número de egreso ("No aplica",
// con motivo) para que salgan de "Sin número de egreso". Solo agrega columnas
const egresoQueNoAplica = async () => {
  const columnas = await columnasDe('gastos_lotes_pago')
  if (!columnas) return
  const nuevas: [string, string][] = [
    ['egreso_no_aplica_motivo', 'TEXT'],
    ['egreso_no_aplica_en', 'TIMESTAMP WITH TIME ZONE'],
    ['egreso_no_aplica_por', 'INTEGER REFERENCES "Usuarios" (id) ON UPDATE CASCADE ON DELETE SET NULL']
  ]
  for (const [columna, tipo] of nuevas) {
    if (!columnas[columna]) await db.query(`ALTER TABLE gastos_lotes_pago ADD COLUMN ${columna} ${tipo}`)
  }
}

// 2026-12-02 · Reintegro solicitado desde el trámite (models/gastos/reintegros.ts). Los que ya
// existen son diferencias con la factura (false)
const reintegroDesdeElTramite = async () => {
  const reintegros = await columnasDe('gastos_reintegros')
  if (reintegros && !reintegros.solicitado_en_tramite) {
    await db.query('ALTER TABLE gastos_reintegros ADD COLUMN solicitado_en_tramite BOOLEAN NOT NULL DEFAULT false')
  }
}

// 2026-12-02 · La legalización de caja menor acepta hasta 4 facturas: el detalle va en la tabla nueva
// gastos_legalizaciones_caja_facturas (la crea sync()) y el número de factura de la legalización
// guarda los números separados por coma (de 50 a 250). Ampliar un VARCHAR no reescribe la tabla
const variasFacturasEnCajaMenor = async () => {
  const [filas] = await db.query(`
    SELECT character_maximum_length AS largo FROM information_schema.columns
    WHERE table_name = 'gastos_legalizaciones_caja' AND column_name = 'numero_factura'
  `) as [{ largo: number | null }[], unknown]
  if (filas[0]?.largo && filas[0].largo < 250) {
    await db.query('ALTER TABLE gastos_legalizaciones_caja ALTER COLUMN numero_factura TYPE VARCHAR(250)')
  }
}

// 2026-11-18 · Un gasto se puede legalizar con hasta 4 facturas: el detalle va en la tabla nueva
// gastos_facturas_detalle (la crea sync()) y el número de factura del gasto y de su factura guarda
// los números separados por coma (de 50 a 250). Ampliar un VARCHAR no reescribe la tabla
const variasFacturasPorGasto = async () => {
  for (const tabla of ['gastos_facturas', 'gastos_solicitudes']) {
    const [filas] = await db.query(`
      SELECT character_maximum_length AS largo FROM information_schema.columns
      WHERE table_name = :tabla AND column_name = 'numero_factura'
    `, { replacements: { tabla } }) as [{ largo: number | null }[], unknown]
    if (filas[0]?.largo && filas[0].largo < 250) {
      await db.query(`ALTER TABLE ${tabla} ALTER COLUMN numero_factura TYPE VARCHAR(250)`)
    }
  }
}

// 2026-11-13 · Tipo de la cuenta de cobro (Por pago, Legalización sin pago, Anticipo). Las que ya
// existen quedan Por pago (lo que hacían hasta ahora: el dinero vuelve a la bolsa). Solo agrega
const tipoCuentaCobro = async () => {
  const columnas = await columnasDe('gastos_cuentas_cobro')
  if (columnas && !columnas.tipo) {
    await db.query(`ALTER TABLE gastos_cuentas_cobro ADD COLUMN tipo VARCHAR(30) NOT NULL DEFAULT 'POR_PAGO'`)
  }
}

// 2026-11-12 · El trámite puede tener hasta 10 placas ("ABC123, DEF456, …") y el gasto del trámite
// las copia: la placa del gasto pasa de 20 a 100 caracteres. Ampliar un VARCHAR no reescribe la
// tabla ni cambia lo guardado.
// 2026-11-23 · La legalización de caja menor copia la placa del gasto y seguía en 20: los gastos con
// varias placas no se podían legalizar ("Invalid value"). Se amplía igual
const placaConVariasPlacas = async () => {
  for (const tabla of ['gastos_solicitudes', 'gastos_legalizaciones_caja']) {
    const [filas] = await db.query(`
      SELECT character_maximum_length AS largo FROM information_schema.columns
      WHERE table_name = :tabla AND column_name = 'placa'
    `, { replacements: { tabla } }) as [{ largo: number | null }[], unknown]
    if (filas[0]?.largo && filas[0].largo < 100) {
      await db.query(`ALTER TABLE ${tabla} ALTER COLUMN placa TYPE VARCHAR(100)`)
    }
  }
}

// 2026-11-11 · Contabilidad marca el reembolso de caja menor como contabilizado en SIESA (con el
// documento contable); Tesorería lo ve en Caja menor. Solo agrega columnas
const contabilizacionReembolsosCaja = async () => {
  const columnas = await columnasDe('gastos_reembolsos_caja')
  if (!columnas) return
  const nuevas: [string, string][] = [
    ['contabilizado_en', 'TIMESTAMP WITH TIME ZONE'],
    ['documento_contable', 'VARCHAR(100)'],
    ['contabilizado_por', 'INTEGER REFERENCES "Usuarios" (id) ON UPDATE CASCADE ON DELETE SET NULL']
  ]
  for (const [columna, tipo] of nuevas) {
    if (!columnas[columna]) await db.query(`ALTER TABLE gastos_reembolsos_caja ADD COLUMN ${columna} ${tipo}`)
  }
}

// 2026-11-03 · Gastos creados cuando su trámite aún no tenía tramitador: se llenan con el que tiene
// hoy el trámite (desde ahora lo hace el hook del trámite). Solo los vacíos y sin los anulados;
// el que ya tiene tramitador no se toca. Idempotente: una vez lleno no vuelve a cambiar
const tramitadorDesdeElTramite = async () => {
  await db.query(`
    UPDATE gastos_solicitudes g SET tramitador_id = t."tramitadorId"
    FROM "SolicitudTramites" t
    WHERE t.id = g.solicitud_tramite_id AND g.tramitador_id IS NULL AND t."tramitadorId" IS NOT NULL
      AND g.estado_id NOT IN (SELECT id FROM gastos_estados_gasto WHERE codigo = 'ANULADO')
  `)
}

// 2026-10-27 · La UVT (52.374) no cabía en DECIMAL(10,6) (hasta 9.999,999999): se amplía a
// DECIMAL(16,6). No cambia ningún valor guardado. Va antes de seedGastos, que crea el parámetro UVT
const parametrosConValoresGrandes = async () => {
  const [filas] = await db.query(`
    SELECT numeric_precision FROM information_schema.columns
    WHERE table_name = 'gastos_parametros' AND column_name = 'valor'
  `) as [{ numeric_precision: number }[], unknown]
  if (filas[0] && filas[0].numeric_precision < 16) {
    await db.query('ALTER TABLE gastos_parametros ALTER COLUMN valor TYPE DECIMAL(16, 6)')
  }
}

// 2026-10-23 · Bolsas sin saldo: pagan gastos no reembolsables aunque no tengan dinero
// (decisión del usuario: llevar el total pagado en lugar de recargarlas)
const bolsasSinSaldo = async () => {
  const bolsas = await columnasDe('gastos_bolsas')
  if (bolsas && !bolsas.sin_saldo) {
    await db.query('ALTER TABLE gastos_bolsas ADD COLUMN sin_saldo BOOLEAN NOT NULL DEFAULT false')
  }
}

// 2026-10-19 · Cada tipo de documento dice para qué servicio se sube (pago, legalización,
// reintegro): los cargues muestran solo los que corresponden. Solo al crear las columnas se marcan
// los tipos que ya existían (Liquidación de pago la crea el seed ya marcada); el resto, en Catálogos.
const usosDeTiposDocumento = async () => {
  const columnas = await columnasDe('gastos_tipos_documento_gasto')
  if (!columnas || columnas.para_pago) return

  await db.transaction(async transaction => {
    for (const columna of ['para_pago', 'para_legalizacion', 'para_reintegro']) {
      await db.query(`ALTER TABLE gastos_tipos_documento_gasto ADD COLUMN ${columna} BOOLEAN NOT NULL DEFAULT false`, { transaction })
    }
    await db.query(`UPDATE gastos_tipos_documento_gasto SET para_pago = true WHERE codigo IN ('SOPORTE_PAGO', 'LIQUIDACION_PAGO')`, { transaction })
    await db.query(`UPDATE gastos_tipos_documento_gasto SET para_legalizacion = true WHERE codigo IN ('FACTURA', 'OTRO')`, { transaction })
    await db.query(`UPDATE gastos_tipos_documento_gasto SET para_reintegro = true WHERE codigo IN ('SOPORTE_REINTEGRO', 'OTRO')`, { transaction })
  })
}

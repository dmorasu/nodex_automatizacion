import { QueryTypes } from 'sequelize'
import { db } from '../../config/db'

// =====================================
// ESTADO DE LAS BOLSAS (pedido del usuario, 2026-12-02): en una sola vista, por bolsa y, al abrirla,
// por centro de costos (el de la operación de cada gasto): disponible, legalizado, por legalizar con
// y sin factura y reintegros pendientes. Desde cada fila se llega al detalle en "Pagado por
// tramitador" (mismos filtros de bolsa y centro de costos).
// Mismas cuentas que "Pagado por tramitador" (services/gastos/pagadoTramitador.ts), gasto por gasto:
// · pagado: lo pagado de los gastos ya pagados (sin anulados)
// · legalizado: la factura registrada, hasta lo pagado. En caja menor, lo entregado de los gastos
//   ya legalizados en la caja (la diferencia con el soporte se cuadra con la caja al legalizar)
// · por legalizar: pagado − legalizado − reintegrado − reintegro pendiente (sin bajar de 0); va
//   "con factura" si el gasto ya tiene una que Legalización aún no registra (la que subió el
//   tramitador sin rechazar, o un documento Factura o soporte de caja en el gasto), si no "sin factura"
// · reintegros pendientes: los que el tramitador aún no devuelve (diferencia con la factura o
//   solicitados desde el trámite)
// El disponible es el saldo de hoy de la bolsa (no depende de las fechas). Las bolsas de no
// reembolsables no tienen saldo: en su lugar se muestra el total pagado.
// =====================================

export type FiltrosEstadoBolsas = {
  desde?: string | null   // fecha de pago del gasto
  hasta?: string | null
}

const SIN_CENTRO = 'Sin centro de costos'

const POR_CENTRO = `
  WITH reintegros AS (
    SELECT r.solicitud_gasto_id,
      COALESCE(SUM(r.valor_reintegro) FILTER (WHERE er.codigo = 'REINTEGRADO'), 0) AS reintegrado,
      COALESCE(SUM(r.valor_reintegro) FILTER (WHERE er.codigo = 'PENDIENTE'), 0) AS pendiente
    FROM gastos_reintegros r
    JOIN gastos_estados_reintegro er ON er.id = r.estado_id
    GROUP BY r.solicitud_gasto_id
  ), con_factura AS (
    SELECT solicitud_gasto_id FROM tramitadores_soportes WHERE tipo = 'FACTURA' AND estado <> 'RECHAZADO'
    UNION
    SELECT d.solicitud_gasto_id
    FROM gastos_documentos d
    JOIN gastos_tipos_documento_gasto td ON td.id = d.tipo_documento_id AND td.codigo IN ('FACTURA', 'SOPORTE_CAJA_MENOR')
    WHERE d.solicitud_gasto_id IS NOT NULL
  ), gastos AS (
    SELECT
      g.bolsa_id,
      NULLIF(TRIM(o."centroDeCostos"), '') AS centro,
      g.valor_realmente_pagado AS pagado,
      CASE
        WHEN e.codigo IN ('PENDIENTE_REEMBOLSO', 'EN_REEMBOLSO', 'LEGALIZADO_CAJA') THEN g.valor_realmente_pagado
        WHEN e.codigo = 'PAGADO_CAJA' THEN 0
        ELSE LEAST(COALESCE(f.valor_factura, 0), g.valor_realmente_pagado)
      END AS legalizado,
      COALESCE(r.reintegrado, 0) AS reintegrado,
      COALESCE(r.pendiente, 0) AS pendiente,
      (f.id IS NULL AND EXISTS (SELECT 1 FROM con_factura cf WHERE cf.solicitud_gasto_id = g.id)) AS "tieneFactura"
    FROM gastos_solicitudes g
    JOIN gastos_estados_gasto e ON e.id = g.estado_id AND e.codigo NOT IN ('SOLICITADO', 'PROGRAMADO', 'APROBADO_PAGO', 'ANULADO')
    LEFT JOIN "Operaciones" o ON o.id = g.operacion_id
    LEFT JOIN gastos_facturas f ON f.solicitud_gasto_id = g.id
    LEFT JOIN reintegros r ON r.solicitud_gasto_id = g.id
    WHERE (CAST(:desde AS DATE) IS NULL OR g.fecha_pago >= CAST(:desde AS DATE))
      AND (CAST(:hasta AS DATE) IS NULL OR g.fecha_pago <= CAST(:hasta AS DATE))
  ), calculados AS (
    SELECT *, GREATEST(pagado - legalizado - reintegrado - pendiente, 0) AS "porLegalizar" FROM gastos
  )
  SELECT
    bolsa_id AS "bolsaId",
    centro,
    COUNT(*) AS gastos,
    SUM(pagado) AS pagado,
    SUM(legalizado) AS legalizado,
    SUM(CASE WHEN "tieneFactura" THEN "porLegalizar" ELSE 0 END) AS "porLegalizarConFactura",
    SUM(CASE WHEN "tieneFactura" THEN 0 ELSE "porLegalizar" END) AS "porLegalizarSinFactura",
    SUM(pendiente) AS "reintegrosPendientes"
  FROM calculados
  GROUP BY bolsa_id, centro
`

const VALORES = ['pagado', 'legalizado', 'porLegalizarConFactura', 'porLegalizarSinFactura', 'reintegrosPendientes'] as const
type Valores = Record<typeof VALORES[number], number> & { gastos: number }

const vacio = (): Valores => ({ gastos: 0, pagado: 0, legalizado: 0, porLegalizarConFactura: 0, porLegalizarSinFactura: 0, reintegrosPendientes: 0 })
const centavos = (valor: unknown) => Math.round(Number(valor ?? 0) * 100)
// Suma en centavos para no arrastrar errores de punto flotante
const acumular = (total: Valores, fila: Valores) => {
  total.gastos += fila.gastos
  for (const v of VALORES) total[v] = (centavos(total[v]) + centavos(fila[v])) / 100
}

export const obtenerEstadoBolsas = async (filtros: FiltrosEstadoBolsas) => {
  const [bolsas, filas] = await Promise.all([
    db.query<{ id: number, nombre: string, tipo: string, lineaNegocio: string | null, sinSaldo: boolean, activo: boolean, saldo: string }>(`
      SELECT id, nombre, tipo, linea_negocio AS "lineaNegocio", sin_saldo AS "sinSaldo", activo, saldo_actual AS saldo
      FROM gastos_bolsas
    `, { type: QueryTypes.SELECT }),
    db.query<Record<string, unknown>>(POR_CENTRO, {
      replacements: { desde: filtros.desde || null, hasta: filtros.hasta || null },
      type: QueryTypes.SELECT
    })
  ])

  const porBolsa = new Map<number, { centro: string, sinCentro: boolean, valores: Valores }[]>()
  for (const f of filas) {
    const valores: Valores = {
      gastos: Number(f.gastos),
      ...Object.fromEntries(VALORES.map(v => [v, centavos(f[v]) / 100])) as Record<typeof VALORES[number], number>
    }
    const centro = (f.centro as string | null) ?? null
    const lista = porBolsa.get(Number(f.bolsaId)) ?? []
    lista.push({ centro: centro ?? SIN_CENTRO, sinCentro: centro === null, valores })
    porBolsa.set(Number(f.bolsaId), lista)
  }

  const totales = { ...vacio(), disponible: 0 }
  const resultado = bolsas
    // Las inactivas solo si tienen gastos pagados
    .filter(b => b.activo || porBolsa.has(b.id))
    .map(b => {
      const centros = (porBolsa.get(b.id) ?? [])
        // "Sin centro de costos" al final
        .sort((x, y) => Number(x.sinCentro) - Number(y.sinCentro) || x.centro.localeCompare(y.centro, 'es', { numeric: true }))
        .map(c => ({ centroCostos: c.sinCentro ? null : c.centro, nombre: c.centro, ...c.valores }))
      const suma = vacio()
      for (const c of centros) acumular(suma, c)
      acumular(totales, suma)
      const disponible = b.sinSaldo ? null : centavos(b.saldo) / 100
      if (disponible !== null) totales.disponible = (centavos(totales.disponible) + centavos(disponible)) / 100
      return {
        id: b.id,
        nombre: b.nombre,
        tipo: b.tipo,
        lineaNegocio: b.lineaNegocio,
        sinSaldo: b.sinSaldo,
        activo: b.activo,
        disponible,
        ...suma,
        centros
      }
    })
    // Generales primero, luego las cajas menores; por nombre
    .sort((a, b) => Number(a.tipo === 'CAJA_MENOR') - Number(b.tipo === 'CAJA_MENOR') || a.nombre.localeCompare(b.nombre, 'es', { numeric: true }))

  return { totales, bolsas: resultado }
}

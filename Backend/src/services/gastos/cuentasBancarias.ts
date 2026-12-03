import { Op } from 'sequelize'
import { db } from '../../config/db'
import Bolsas from '../../models/gastos/bolsas'
import Bancos from '../../models/gastos/bancos'
import CuentasBancarias from '../../models/gastos/cuentasBancarias'
import SaldosCuentaBancaria from '../../models/gastos/saldosCuentaBancaria'
import Usuarios from '../../models/usuarios'
import { ErrorGastos } from './errores'

// =====================================
// CUENTAS BANCARIAS DE LAS BOLSAS (2026-12-02)
// Varias bolsas comparten una cuenta del banco. Tesorería registra el saldo que ve en el banco
// cuando quiere y se compara con la suma de los saldos de las bolsas de esa cuenta. Cada registro
// guarda la foto de las bolsas para saber en qué fecha apareció o creció la diferencia.
// Todo en centavos para no arrastrar decimales de punto flotante.
// =====================================

export const TIPOS_CUENTA_BANCARIA = ['AHORROS', 'CORRIENTE'] as const

const centavos = (valor: string | number | null | undefined) => Math.round(Number(valor ?? 0) * 100)
const pesos = (c: number) => (c / 100).toFixed(2)

export type DatosCuentaBancaria = {
  bancoId: number
  numero: string
  tipoCuenta: string
  nombre?: string | null
  activo?: boolean
  bolsaIds?: number[]
}

// Las bolsas se asignan desde la cuenta: las elegidas quedan en ella (si estaban en otra, se
// mueven) y las que se quitan quedan sin cuenta
const asignarBolsas = async (cuentaId: number, bolsaIds: number[], transaction: import('sequelize').Transaction) => {
  const ids = [...new Set(bolsaIds)]
  if (ids.length) {
    const existentes = await Bolsas.count({ where: { id: ids }, transaction })
    if (existentes !== ids.length) throw new ErrorGastos('Alguna de las bolsas no existe', 404)
  }
  await Bolsas.update({ cuentaBancariaId: null }, {
    where: { cuentaBancariaId: cuentaId, ...(ids.length && { id: { [Op.notIn]: ids } }) },
    transaction
  })
  if (ids.length) await Bolsas.update({ cuentaBancariaId: cuentaId }, { where: { id: ids }, transaction })
}

// El banco sale del catálogo: debe existir y estar activo; se guarda también su nombre
const bancoDelCatalogo = async (bancoId: number) => {
  const banco = await Bancos.findByPk(bancoId, { attributes: ['id', 'nombre', 'activo'] })
  if (!banco || !banco.activo) throw new ErrorGastos('Elija un banco de la lista')
  return banco
}

const verificarNumero = async (numero: string, id?: number) => {
  const otra = await CuentasBancarias.findOne({ where: { numero, ...(id && { id: { [Op.ne]: id } }) } })
  if (otra) throw new ErrorGastos(`Ya existe la cuenta bancaria ${numero}`, 409)
}

export const crearCuentaBancaria = async (datos: DatosCuentaBancaria) => {
  await verificarNumero(datos.numero)
  const banco = await bancoDelCatalogo(datos.bancoId)
  return db.transaction(async transaction => {
    const cuenta = await CuentasBancarias.create({
      bancoId: banco.id,
      banco: banco.nombre,
      numero: datos.numero,
      tipoCuenta: datos.tipoCuenta,
      nombre: datos.nombre || null
    }, { transaction })
    await asignarBolsas(cuenta.id, datos.bolsaIds ?? [], transaction)
    return cuenta
  })
}

export const actualizarCuentaBancaria = async (id: number, datos: Partial<DatosCuentaBancaria>) => {
  const cuenta = await CuentasBancarias.findByPk(id)
  if (!cuenta) throw new ErrorGastos('La cuenta bancaria no existe', 404)
  if (datos.numero && datos.numero !== cuenta.numero) await verificarNumero(datos.numero, id)
  // Solo se valida si cambia (una cuenta con un banco que después se desactivó se puede seguir editando)
  const banco = datos.bancoId !== undefined && datos.bancoId !== cuenta.bancoId ? await bancoDelCatalogo(datos.bancoId) : null

  return db.transaction(async transaction => {
    await cuenta.update({
      ...(banco && { bancoId: banco.id, banco: banco.nombre }),
      ...(datos.numero !== undefined && { numero: datos.numero }),
      ...(datos.tipoCuenta !== undefined && { tipoCuenta: datos.tipoCuenta }),
      ...(datos.nombre !== undefined && { nombre: datos.nombre || null }),
      ...(datos.activo !== undefined && { activo: datos.activo })
    }, { transaction })
    if (datos.bolsaIds) await asignarBolsas(cuenta.id, datos.bolsaIds, transaction)
    return cuenta
  })
}

const ATRIBUTOS_SALDO = ['id', 'saldoBanco', 'saldoBolsas', 'diferencia', 'detalleBolsas', 'observacion', 'createdAt']

// Cada cuenta con sus bolsas (saldo de hoy), la suma, el último saldo del banco registrado y la
// diferencia de ese registro; además la diferencia "de hoy" (el último saldo del banco contra las
// bolsas como están ahora), útil cuando las bolsas se movieron después del registro
export const listarCuentasBancarias = async () => {
  const cuentas = await CuentasBancarias.findAll({
    include: [
      { model: Bolsas, attributes: ['id', 'nombre', 'tipo', 'saldoActual', 'activo', 'sinSaldo'] },
      { model: Bancos, attributes: ['id', 'nombre'] }
    ],
    order: [['activo', 'DESC'], ['banco', 'ASC'], ['numero', 'ASC'], [{ model: Bolsas, as: 'bolsas' }, 'nombre', 'ASC']]
  })
  const ultimos = cuentas.length
    ? await SaldosCuentaBancaria.findAll({
      where: {
        id: {
          [Op.in]: db.literal(`(SELECT DISTINCT ON (cuenta_bancaria_id) id FROM gastos_saldos_cuentas_bancarias
            ORDER BY cuenta_bancaria_id, created_at DESC, id DESC)`)
        }
      },
      attributes: [...ATRIBUTOS_SALDO, 'cuentaBancariaId'],
      include: [{ model: Usuarios, as: 'registrador', attributes: ['id', 'nombreUsuario'] }]
    })
    : []
  const ultimoDe = new Map(ultimos.map(s => [s.cuentaBancariaId, s]))

  return cuentas.map(cuenta => {
    const { bolsas, bancoCatalogo, ...datos } = cuenta.toJSON() as CuentasBancarias & { bolsas: Bolsas[] }
    const saldoBolsas = bolsas.reduce((suma, b) => suma + centavos(b.saldoActual), 0)
    const ultimo = ultimoDe.get(cuenta.id)
    return {
      ...datos,
      // El nombre vigente del catálogo (si lo renombraron) o el escrito
      banco: bancoCatalogo?.nombre ?? datos.banco,
      bolsas,
      saldoBolsas: pesos(saldoBolsas),
      ultimoSaldo: ultimo ? ultimo.toJSON() : null,
      diferenciaHoy: ultimo ? pesos(centavos(ultimo.saldoBanco) - saldoBolsas) : null
    }
  })
}

// Registra el saldo del banco con la foto de las bolsas de la cuenta en este momento. Se lee el
// saldo de las bolsas en la misma transacción para que la foto sea coherente
export const registrarSaldoBanco = (cuentaId: number, saldoBanco: number, observacion: string | null, usuarioId: number) =>
  db.transaction(async transaction => {
    const cuenta = await CuentasBancarias.findByPk(cuentaId, { transaction })
    if (!cuenta) throw new ErrorGastos('La cuenta bancaria no existe', 404)
    if (!cuenta.activo) throw new ErrorGastos('La cuenta bancaria está inactiva')

    const bolsas = await Bolsas.findAll({
      where: { cuentaBancariaId: cuentaId },
      attributes: ['id', 'nombre', 'saldoActual'],
      order: [['nombre', 'ASC']],
      transaction
    })
    if (!bolsas.length) throw new ErrorGastos('Asigne al menos una bolsa a la cuenta antes de registrar su saldo')

    const suma = bolsas.reduce((total, b) => total + centavos(b.saldoActual), 0)
    const banco = centavos(saldoBanco)
    return SaldosCuentaBancaria.create({
      cuentaBancariaId: cuentaId,
      saldoBanco: pesos(banco),
      saldoBolsas: pesos(suma),
      diferencia: pesos(banco - suma),
      detalleBolsas: bolsas.map(b => ({ id: b.id, nombre: b.nombre, saldo: b.saldoActual })),
      observacion,
      registradoPor: usuarioId
    }, { transaction })
  })

// Historial de saldos de una cuenta (más recientes primero), con el cambio de la diferencia frente
// al registro anterior: el salto grande dice en qué fecha se descuadró
export const historialCuentaBancaria = async (cuentaId: number, desde: string | null, hasta: string | null) => {
  const encontrada = await CuentasBancarias.findByPk(cuentaId, {
    attributes: ['id', 'banco', 'numero', 'tipoCuenta', 'nombre', 'activo'],
    include: [{ model: Bancos, attributes: ['nombre'] }]
  })
  if (!encontrada) throw new ErrorGastos('La cuenta bancaria no existe', 404)
  const { bancoCatalogo, ...datosCuenta } = encontrada.toJSON() as CuentasBancarias
  const cuenta = { ...datosCuenta, banco: bancoCatalogo?.nombre ?? datosCuenta.banco }

  // Fechas en hora de Colombia (UTC−5)
  const condiciones = [
    { cuentaBancariaId: cuentaId },
    ...(desde ? [{ createdAt: { [Op.gte]: new Date(`${desde}T00:00:00-05:00`) } }] : []),
    ...(hasta ? [{ createdAt: { [Op.lt]: new Date(new Date(`${hasta}T00:00:00-05:00`).getTime() + 86_400_000) } }] : [])
  ]
  const saldos = await SaldosCuentaBancaria.findAll({
    where: { [Op.and]: condiciones },
    attributes: ATRIBUTOS_SALDO,
    include: [{ model: Usuarios, as: 'registrador', attributes: ['id', 'nombreUsuario'] }],
    order: [['createdAt', 'DESC'], ['id', 'DESC']],
    limit: 1000
  })

  // El anterior del más viejo de la página (fuera del rango) para calcular su cambio
  const masViejo = saldos[saldos.length - 1]
  const previo = masViejo
    ? await SaldosCuentaBancaria.findOne({
      where: { cuentaBancariaId: cuentaId, [Op.or]: [{ createdAt: { [Op.lt]: masViejo.createdAt } }, { createdAt: masViejo.createdAt, id: { [Op.lt]: masViejo.id } }] },
      attributes: ['diferencia'],
      order: [['createdAt', 'DESC'], ['id', 'DESC']]
    })
    : null

  return {
    cuenta,
    registros: saldos.map((s, i) => {
      const anterior = saldos[i + 1] ?? previo
      return { ...s.toJSON(), cambio: anterior ? pesos(centavos(s.diferencia) - centavos(anterior.diferencia)) : null }
    })
  }
}

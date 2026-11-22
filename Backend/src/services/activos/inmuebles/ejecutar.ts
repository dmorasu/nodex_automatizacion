import type { Transaction } from 'sequelize'
import { db } from '../../../config/db'
import { ErrorGastos } from '../../gastos/errores'
import { ErrorGestion } from './lib/dominio/motor'
import type { Caso } from './lib/dominio/tipos'
import { aplicar, type Mundo, type Op } from './reductor'
import { lineaInmuebles } from './actividades'
import { usuariosInmuebles } from './usuarios'
import { cargaPorAnalista, cargarCasos, cargarTabla, guardarCaso, guardarTabla, siguienteCodigo } from './persistencia'
import { validarOperacion } from './validaciones'
import { sincronizarInmuebles } from './configuracion'
import { registrarCorreosNuevos } from './envios'

// =====================================
// EJECUTAR UNA ACCIÓN SOBRE LOS CASOS DE INMUEBLES
// Cada acción es una transacción: candado de Inmuebles → leer el caso, sus hermanos de contrato, la
// tabla de reparto, los usuarios y la carga → aplicar la regla (reductor del prototipo) → guardar lo
// que cambió. Si la regla rechaza la acción, no se guarda nada.
// El candado (pg_advisory_xact_lock) pone en fila las acciones de Inmuebles: así dos personas no
// reparten el mismo turno, no crean el mismo código ni pisan el mismo caso. Una acción tarda
// milisegundos; con el equipo de Finalizaciones no hay espera apreciable.
// Los correos que arman las reglas quedan dentro de la gestión (notificacion, avisoBanco) y, desde la
// etapa 3, también en activos_notificaciones para salir por la cola (envios.ts).
// =====================================

export const LLAVE_CANDADO = 726_001 // número fijo de Inmuebles para pg_advisory_xact_lock

// Operaciones que tocan casos (las de usuarios, equipos y configuración van por otro camino)
export type OpCaso = Extract<Op, { t: 'crear' | 'gestion' | 'datos' | 'reasignar' | 'doc' | 'revisar' | 'portal-solicitud' | 'portal-avisos' | 'cita-firma' | 'revision-fechas' | 'sistema' }>
// Al crear, el código lo pone el servidor
export type OpEntrada = OpCaso extends infer O ? (O extends { t: 'crear' } ? Omit<O, 'codigo'> & { codigo?: string } : O) : never

const codigosDe = (op: OpCaso): string[] => {
  if (op.t === 'cita-firma') return op.codigos
  if (op.t === 'revision-fechas') return op.lotes.map(l => l.codigo)
  return [op.codigo]
}

export type Resultado = { codigos: string[], casos: Caso[] }

// Paso opcional dentro de la transacción, con el caso ya leído y antes de validar: la API lo usa para
// revisar el permiso sobre ese caso y para armar en el servidor el correo de la gestión. Con la
// transacción, para crear en ella lo que va junto con la gestión (trámites y gastos desde el caso)
export type Antes = (op: OpCaso, casos: Caso[], mundo: Mundo, transaction: Transaction) => void | Promise<void>

export const ejecutar = async (entrada: OpEntrada, transaccion?: Transaction, antesDeAplicar?: Antes): Promise<Resultado> => {
  const correr = async (transaction: Transaction): Promise<Resultado> => {
    await db.query('SELECT pg_advisory_xact_lock(:llave)', { replacements: { llave: LLAVE_CANDADO }, transaction })
    // Configuración y catálogos que otro proceso cambió después de arrancar este
    await sincronizarInmuebles(transaction)
    const linea = await lineaInmuebles(transaction)

    const op = { ...entrada } as OpCaso
    if (op.t === 'crear' && !op.codigo) op.codigo = await siguienteCodigo(linea.id, transaction)

    const codigos = codigosDe(op)
    const contratos = op.t === 'crear' ? op.datos.contratos : []
    const casos = await cargarCasos(linea.id, codigos, contratos, transaction)
    if (op.t !== 'crear') {
      const faltan = codigos.filter(c => !casos.some(x => x.codigo === c))
      if (faltan.length) throw new ErrorGastos(`No existe el caso ${faltan.join(', ')}`, 404)
    } else if (casos.some(c => c.codigo === op.codigo)) {
      throw new ErrorGastos(`Ya existe el caso ${op.codigo}`, 409)
    }

    const tabla = await cargarTabla(transaction)
    const mundo: Mundo = {
      casos,
      tabla,
      usuarios: await usuariosInmuebles(transaction),
      carga: await cargaPorAnalista(linea.id, transaction)
    }
    if (antesDeAplicar) await antesDeAplicar(op, casos, mundo, transaction)

    // Lo que la pantalla del prototipo valida antes de llamar al store, aquí lo valida el servidor
    await validarOperacion(op, casos, transaction)
    // Copia de cómo estaba cada caso: guardar compara contra esto para escribir solo lo que cambió
    const antes = new Map(casos.map(c => [c.codigo, structuredClone(c)]))

    let despues: Mundo
    try {
      despues = aplicar(mundo, op)
    } catch (error) {
      // La regla no permite la acción (ej: actividad que no sigue, fecha antes de la última gestión)
      if (error instanceof ErrorGestion) throw new ErrorGastos(error.message)
      throw error
    }

    const cambiados: Caso[] = []
    for (const c of despues.casos) {
      const previo = antes.get(c.codigo) ?? null
      if (previo && JSON.stringify(previo) === JSON.stringify(c)) continue
      await guardarCaso(linea.id, c, previo, transaction)
      cambiados.push(c)
    }
    await guardarTabla(tabla, despues.tabla, transaction)
    // Correos de las gestiones nuevas: se guardan aquí y salen a la cola al confirmar (etapa 3)
    await registrarCorreosNuevos(linea.id, antes, cambiados, transaction)
    return { codigos: cambiados.map(c => c.codigo), casos: cambiados }
  }
  return transaccion ? correr(transaccion) : db.transaction(correr)
}

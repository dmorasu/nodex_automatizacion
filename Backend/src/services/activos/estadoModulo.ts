import colors from 'colors'
import type { Request, Response, NextFunction } from 'express'
import { moduloActivosEncendido } from './constantes'
import { prepararModuloActivos } from '../../seeds/ajustesEsquemaActivos'
import { lineaInmuebles } from './inmuebles/actividades'
import { precalentarIndice } from './inmuebles/indice'

// APAGADO: MODULO_ACTIVOS no es «si» · PREPARANDO: aún no termina el arranque (o falló un paso
// anterior de connectDB) · LISTO · FALLO: falló su propia preparación (el motivo queda en `detalle`)
type Estado = 'APAGADO' | 'PREPARANDO' | 'LISTO' | 'FALLO'

let estado: Estado = moduloActivosEncendido() ? 'PREPARANDO' : 'APAGADO'
let detalle: string | null = null

export const estadoModuloActivos = () => ({ estado, detalle })

// Se llama al final de connectDB. Nunca lanza: si falla, el resto de Nodex sigue igual y solo
// Gestión de Activos queda fuera, con el motivo en el log (no el "Fallo la Conexion" genérico)
export const iniciarModuloActivos = async () => {
  if (!moduloActivosEncendido()) return
  try {
    await prepararModuloActivos()
    estado = 'LISTO'
    console.log(colors.magenta.bold('🏢 Gestión de Activos: módulo listo'))
    // Índice de casos de Inmuebles en segundo plano: la primera persona que entra no espera a que se arme
    lineaInmuebles().then(l => precalentarIndice(l.id)).catch(() => { /* el índice se arma en la primera consulta */ })
  } catch (error) {
    estado = 'FALLO'
    detalle = error instanceof Error ? error.message : String(error)
    console.log(colors.red.bold(`❌ ${detalle}`))
    console.log(colors.red.bold('❌ Gestión de Activos queda APAGADO hasta corregirlo y reiniciar (Trámites y Gastos siguen normales)'))
    console.error(error)
  }
}

// Las rutas del módulo responden 503 mientras no esté listo, en vez de fallar a mitad de camino
export const requiereModuloListo = (_req: Request, res: Response, next: NextFunction) => {
  if (estado === 'LISTO') return next()
  res.status(503).json({
    error: estado === 'FALLO'
      ? 'Gestión de Activos no está disponible: falló su preparación al arrancar'
      : 'Gestión de Activos todavía se está preparando'
  })
}

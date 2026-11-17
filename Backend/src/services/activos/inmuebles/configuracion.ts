import type { Transaction } from 'sequelize'
import Notarias from '../../../models/activos/notarias'
import ActivosComerciales from '../../../models/activos/comerciales'
import ActivosCambiosConfig from '../../../models/activos/cambiosConfig'
import { COM, COMERCIALES, NOTARIAS, type Notaria } from './lib/datos/catalogos'
import { aplicarCambio, type CambioConfig } from './lib/datos/configuracion'
import { ACT } from './lib/dominio/actividades'
import { lineaInmuebles, sincronizarActividadesInmuebles } from './actividades'

// =====================================
// CATÁLOGOS Y CONFIGURACIÓN DE INMUEBLES EN EL SERVIDOR
// Las reglas y el reductor leen objetos en memoria (NOTARIAS, COMERCIALES, COM, ACT, plantillas,
// parámetros…), como en el prototipo. Aquí se llenan desde la base, sin editar las copias:
//   · notarías y comerciales: de nucleo_notarias y activos_comerciales (sus ids son los mismos del
//     prototipo: código de la Superintendencia y com-N);
//   · lo demás: la definición de las reglas más los cambios de activos_cambios_config, en orden.
// Corre al preparar el módulo. Ojo: es estado del proceso; el worker que use las reglas (etapa 3)
// también debe llamarlo, y un cambio de configuración debe volver a aplicarse en cada proceso.
// =====================================

const notariaDeFila = (n: Notarias): Notaria => ({
  id: n.codigo,
  nombre: n.nombre,
  municipio: n.municipioNombre ?? '',
  departamento: n.departamento ?? '',
  telefonos: n.telefonos ?? '',
  correo: n.correo ?? '',
  regional: n.regional ?? '',
  direccion: n.direccion ?? undefined,
  horario: n.horario ?? undefined,
  notario: n.notario ?? undefined
})

// Reemplaza el contenido (no la referencia): las reglas importaron estos mismos arreglos y objetos
export const hidratarCatalogosInmuebles = async (transaction?: Transaction) => {
  const [notarias, comerciales] = await Promise.all([
    Notarias.findAll({ where: { activo: true }, order: [['codigo', 'ASC']], transaction }),
    ActivosComerciales.findAll({ where: { activo: true }, order: [['id', 'ASC']], transaction })
  ])
  NOTARIAS.splice(0, NOTARIAS.length, ...notarias.map(notariaDeFila))
  COMERCIALES.splice(0, COMERCIALES.length, ...comerciales.map(c => ({ id: c.codigo, nombre: c.nombre, correo: c.correo ?? '' })))
  for (const k of Object.keys(COM)) delete COM[k]
  for (const c of COMERCIALES) COM[c.id] = c
  return { notarias: NOTARIAS.length, comerciales: COMERCIALES.length }
}

// Aplica en orden los cambios guardados, igual que el prototipo al abrir (operaciones 'config' y
// 'actividad-config'). Se llama una sola vez por proceso, sobre la definición de las reglas
let configuracionAplicada = false
export const reaplicarConfiguracionInmuebles = async (transaction?: Transaction) => {
  if (configuracionAplicada) return 0
  const linea = await lineaInmuebles(transaction)
  const cambios = await ActivosCambiosConfig.findAll({ where: { lineaId: linea.id }, order: [['id', 'ASC']], transaction })
  for (const c of cambios) {
    if (c.tipo === 'config') aplicarCambio(c.cambio as unknown as CambioConfig)
    else if (c.tipo === 'actividad-config') {
      const { id, patch } = c.cambio as { id: string, patch: Record<string, unknown> }
      if (ACT[id]) Object.assign(ACT[id], patch)
    }
  }
  configuracionAplicada = true
  return cambios.length
}

// Todo lo que necesitan las reglas antes de atender la primera petición
export const prepararInmuebles = async () => {
  const catalogos = await hidratarCatalogosInmuebles()
  const cambios = await reaplicarConfiguracionInmuebles()
  const actividades = await sincronizarActividadesInmuebles()
  return { ...catalogos, cambios, actividades }
}

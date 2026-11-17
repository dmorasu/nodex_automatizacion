import { Op, QueryTypes, type Transaction } from 'sequelize'
import { db } from '../../../config/db'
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
// Corre al preparar el módulo y, por incrementos, antes de cada acción (sincronizarInmuebles): es
// estado del proceso y cada proceso debe ver lo que guardaron los demás.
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
// 'actividad-config'). Lleva la cuenta del último aplicado: así cada proceso (la API, el worker de
// correos y recordatorios, o varios procesos de la API) aplica también los que guardó OTRO proceso
// después de arrancar, sin repetir los que ya tiene (aplicar dos veces «actividad-nueva» fallaría).
let ultimoCambioAplicado = 0
let huellaCatalogos = ''
const aplicarFila = (c: ActivosCambiosConfig) => {
  if (c.tipo === 'config') aplicarCambio(c.cambio as unknown as CambioConfig)
  else if (c.tipo === 'actividad-config') {
    const { id, patch } = c.cambio as { id: string, patch: Record<string, unknown> }
    if (ACT[id]) Object.assign(ACT[id], patch)
  }
}

export const reaplicarConfiguracionInmuebles = async (transaction?: Transaction) => {
  const linea = await lineaInmuebles(transaction)
  const cambios = await ActivosCambiosConfig.findAll({
    where: { lineaId: linea.id, tipo: ['config', 'actividad-config'], id: { [Op.gt]: ultimoCambioAplicado } },
    order: [['id', 'ASC']], transaction
  })
  for (const c of cambios) {
    aplicarFila(c)
    ultimoCambioAplicado = c.id
  }
  return cambios.length
}

// El cambio que este mismo proceso acaba de guardar y aplicar no se vuelve a aplicar
export const marcarCambioAplicado = (id: number) => { if (id > ultimoCambioAplicado) ultimoCambioAplicado = id }

// Antes de cada acción y de cada tarea del worker: cambios de configuración nuevos y catálogos que
// cambiaron en otro proceso (un comercial nuevo creado desde la API, una notaría editada)
export const sincronizarInmuebles = async (transaction?: Transaction) => {
  await reaplicarConfiguracionInmuebles(transaction)
  const [h] = await db.query<{ huella: string }>(`
    SELECT (SELECT count(*) || '|' || COALESCE(max(updated_at)::text, '') FROM nucleo_notarias) || '#' ||
           (SELECT count(*) || '|' || COALESCE(max(updated_at)::text, '') FROM activos_comerciales) AS huella`,
  { type: QueryTypes.SELECT, transaction })
  if (h && h.huella !== huellaCatalogos) {
    await hidratarCatalogosInmuebles(transaction)
    huellaCatalogos = h.huella
  }
}

// Todo lo que necesitan las reglas antes de atender la primera petición
export const prepararInmuebles = async () => {
  const catalogos = await hidratarCatalogosInmuebles()
  const cambios = await reaplicarConfiguracionInmuebles()
  await sincronizarInmuebles()
  const actividades = await sincronizarActividadesInmuebles()
  return { ...catalogos, cambios, actividades }
}

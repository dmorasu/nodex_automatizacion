import { QueryTypes, type Transaction } from 'sequelize'
import { db } from '../../../config/db'
import { ErrorGastos } from '../../gastos/errores'
import { validarGestion, validarNuevoCaso } from './lib/dominio/motor'
import { opcionesManuales } from './lib/dominio/clasificacion'
import { ACT } from './lib/dominio/actividades'
import { TIPO_DOC } from './lib/dominio/documentos'
import { hoy } from './lib/dominio/calendario'
import type { Caso } from './lib/dominio/tipos'
import type { OpCaso } from './ejecutar'

// =====================================
// VALIDACIONES EN EL SERVIDOR
// En el prototipo las hace la pantalla antes de llamar al store: el reductor no valida (probado: un
// salto de «Contacto inicial» a «Mutación finalizada» pasaba y cerraba el caso). Aquí se repiten con
// las mismas funciones de las reglas, para que la API no permita lo que la pantalla no ofrece.
// =====================================

export const validarOperacion = async (op: OpCaso, casos: Caso[], transaction: Transaction) => {
  const caso = 'codigo' in op ? casos.find(c => c.codigo === op.codigo) : undefined

  if (op.t === 'gestion' && caso) {
    const error = validarGestion(caso, op.e, op.hoyIso || hoy())
    if (error) throw new ErrorGastos(error)
    const nueva = op.e.nuevaActividadId
    if (nueva && nueva !== caso.actividadId) {
      if (!ACT[nueva]) throw new ErrorGastos(`La actividad ${nueva} no existe`)
      // Las mismas opciones que ofrece la ficha: sugeridas, otras permitidas y la anterior si la
      // plataforma movió el caso sola
      const { sugeridas, otras, anterior } = opcionesManuales(caso)
      if (![...sugeridas, ...otras, anterior].includes(nueva)) {
        throw new ErrorGastos(`Desde «${ACT[caso.actividadId]?.nombre ?? caso.actividadId}» no se puede pasar a «${ACT[nueva].nombre}»`)
      }
    }
  }

  if (op.t === 'crear') {
    // Los errores de contacto se permiten: el caso se crea escalado al banco (creación excepcional)
    const { contactos: _contactos, ...errores } = validarNuevoCaso(op.datos, casos, hoy())
    // El PRG no se puede repetir en ningún caso (no solo en los hermanos cargados)
    const prg = op.datos.prg?.trim().toUpperCase()
    if (prg && !errores.prg) {
      const [repetido] = await db.query(`SELECT 1 FROM activos_inm_prg WHERE upper(prg) = :prg LIMIT 1`, { replacements: { prg }, type: QueryTypes.SELECT, transaction })
      if (repetido) errores.prg = 'Este PRG ya está registrado en otro caso.'
    }
    const lista = Object.entries(errores)
    if (lista.length) throw new ErrorGastos(lista.map(([campo, msg]) => `${campo}: ${msg}`).join(' · '))
  }

  if (op.t === 'doc' && !TIPO_DOC[op.doc.tipo]) throw new ErrorGastos(`Tipo de documento no válido: ${op.doc.tipo}`)

  if (op.t === 'revisar' && caso && !caso.documentos.some(d => d.id === op.docId)) {
    throw new ErrorGastos('El documento no existe en el caso', 404)
  }
}

import type { Transaction } from 'sequelize'
import ActivosCasos from '../../../models/activos/casos'
import ActivosNotificaciones, { type AdjuntoNotificacion } from '../../../models/activos/notificaciones'
import { colaCorreosActivos } from '../../../queues/activosQueues'
import { ESTADOS_NOTIFICACION } from '../constantes'
import { correoHtml, tieneHtml } from './lib/datos/correo-html'
import { TIPO_DOC, ultimoDoc } from './lib/dominio/documentos'
import type { Caso, Documento, Gestion } from './lib/dominio/tipos'
import { archivoDeDocumento } from './rutaArchivo'
import { ErrorGastos } from '../../gastos/errores'
import { leerCasosPorId } from './persistencia'
import { esBanco, exigirAcceso, type Contexto } from './acceso'

// =====================================
// ENVÍO REAL DE LOS CORREOS DE INMUEBLES (etapa 3)
// Las reglas arman cada correo completo y lo dejan en la gestión (`notificacion` al locatario, a la
// notaría o al banco; `avisoBanco` para datos de contacto y escalamientos). El manual técnico pide
// conectar el envío justo ahí, sin cambiar el texto oficial. Por cada gestión NUEVA con correo:
//   · se guarda una fila en activos_notificaciones dentro de la misma transacción del caso (si la
//     acción se deshace, el correo tampoco queda);
//   · se encola al confirmarse la transacción (antes, el worker podría no encontrar la fila);
//   · el HTML es el de la plantilla oficial (correo-html) cuando existe; si no, el texto de las reglas.
// Los adjuntos: los formatos del banco (P1, P2) se generan al enviar con los datos del caso; los
// anexos que eligió la persona (minuta y documentos a la notaría) son los archivos del caso en Azure.
// =====================================

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Texto de las reglas en HTML simple, respetando los saltos de línea
export const textoAHtml = (texto: string) =>
  `<div style="font-family:Arial,sans-serif;font-size:11pt;color:#222;white-space:normal">${esc(texto).replace(/\n/g, '<br>')}</div>`

// Formatos fijos que las reglas ponen como adjunto (los genera formatos.ts con los datos del caso)
const FORMATOS = ['DOCUMENTOS A ENTREGAR', 'DOCUMENTOS REQUERIDOS', 'FORMATO DE INFORMACIÓN BASICA', 'FORMATO DE INFORMACIÓN BÁSICA', 'FORMATO TRANSFERENCIA A TERCERO', 'INSTRUCCIÓN IRREVOCABLE']
const esFormato = (nombre: string) => FORMATOS.some(f => nombre.toUpperCase().startsWith(f))

// Nombre corto del documento, como lo pone la pantalla en la lista de anexos
const nombreCorto = (tipo: string) => (TIPO_DOC[tipo]?.nombre ?? tipo).split(' (')[0]

// Anexo elegido en la pantalla («Minuta V2», «Copia de cédulas de…») → archivo del caso.
// null = el documento no tiene archivo (ej. venía de la base sin archivo): el correo no sale
const anexoDelCaso = (caso: Caso, nombre: string): AdjuntoNotificacion | null => {
  let doc: Documento | undefined
  const minuta = /^Minuta V(\d+)$/i.exec(nombre.trim())
  if (minuta) {
    const versiones = caso.documentos.filter(d => d.tipo === 'minuta')
    doc = versiones[Number(minuta[1]) - 1] ?? versiones.at(-1)
  } else {
    const tipo = Object.keys(TIPO_DOC).find(t => nombreCorto(t) === nombre.trim())
    doc = tipo ? ultimoDoc(caso, tipo) : undefined
  }
  const archivo = doc ? archivoDeDocumento(doc) : null
  return archivo ? { rutaDirectorio: archivo.rutaDirectorio, nombreArchivo: archivo.nombreAzure, nombre: doc!.nombreArchivo, tipo: archivo.tipoMime, almacen: archivo.almacen } : null
}

type Correo = { para: string[], cc: string[], asunto: string, cuerpo: string, plantilla: string | null, adjuntos: AdjuntoNotificacion[], faltan: string[] }

const correoDeGestion = (caso: Caso, g: Gestion): Correo[] => {
  const correos: Correo[] = []
  const n = g.notificacion
  if (n?.para?.length) {
    const adjuntos: AdjuntoNotificacion[] = []
    const faltan: string[] = []
    for (const nombre of n.adjuntos ?? []) {
      if (esFormato(nombre)) { adjuntos.push({ formato: nombre }); continue }
      const anexo = anexoDelCaso(caso, nombre)
      if (anexo) adjuntos.push(anexo)
      else faltan.push(nombre)
    }
    const html = tieneHtml(n.plantilla) && n.valores ? correoHtml(n.plantilla, n.valores) : null
    correos.push({ para: n.para, cc: n.cc ?? [], asunto: n.asunto, cuerpo: html ?? textoAHtml(n.cuerpo ?? ''), plantilla: n.plantilla, adjuntos, faltan })
  }
  const a = g.avisoBanco
  if (a?.para?.length) correos.push({ para: a.para, cc: [], asunto: a.asunto, cuerpo: textoAHtml(a.cuerpo), plantilla: null, adjuntos: [], faltan: [] })
  return correos
}

// Dentro de la transacción de ejecutar(): correos de las gestiones nuevas de los casos que cambiaron
export const registrarCorreosNuevos = async (lineaId: number, antes: Map<string, Caso>, cambiados: Caso[], transaction: Transaction) => {
  const ids: number[] = []
  for (const caso of cambiados) {
    const previas = new Set((antes.get(caso.codigo)?.gestiones ?? []).map(g => g.id))
    const nuevas = caso.gestiones.filter(g => !previas.has(g.id) && (g.notificacion || g.avisoBanco))
    if (!nuevas.length) continue
    const fila = await ActivosCasos.findOne({ where: { lineaId, codigo: caso.codigo }, attributes: ['id'], transaction })
    for (const g of nuevas) {
      for (const c of correoDeGestion(caso, g)) {
        // Un anexo sin archivo deja el correo en ERROR con el motivo (se ve en la ficha): salir sin la
        // minuta o sin los documentos que la persona eligió sería peor que no salir
        const sinArchivo = c.faltan.length ? `Sin archivo en la plataforma: ${c.faltan.join(', ')}` : null
        const n = await ActivosNotificaciones.create({
          lineaId, casoId: fila?.id ?? null, gestionClave: g.id, plantilla: c.plantilla,
          para: [...new Set(c.para.map(x => x.trim()).filter(Boolean))],
          cc: [...new Set(c.cc.map(x => x.trim()).filter(Boolean))],
          asunto: c.asunto.slice(0, 300), cuerpo: c.cuerpo, adjuntos: c.adjuntos,
          estado: sinArchivo ? ESTADOS_NOTIFICACION.ERROR : ESTADOS_NOTIFICACION.EN_COLA, error: sinArchivo,
          creadoPor: g.usuarioId && /^\d+$/.test(g.usuarioId) ? Number(g.usuarioId) : null
        }, { transaction })
        if (!sinArchivo) ids.push(n.id)
      }
    }
  }
  if (ids.length) transaction.afterCommit(() => { void encolar(ids) })
  return ids
}

// A Redis solo va el id. Si Redis falla, el correo queda EN_COLA en la base y la tarea programada lo
// vuelve a encolar (reencolarPendientes); jobId fijo: encolarlo dos veces no lo duplica
const encolar = async (ids: number[]) => {
  try {
    await colaCorreosActivos().addBulk(ids.map(id => ({ name: 'correo', data: { notificacionId: id }, opts: { jobId: `correo-${id}` } })))
  } catch (error) {
    console.error('❌ Gestión de Activos: no se pudieron encolar los correos', ids, error)
  }
}

// Correos EN_COLA que nunca llegaron a Redis (caída entre el commit y el encolado)
export const reencolarPendientes = async () => {
  const pendientes = await ActivosNotificaciones.findAll({
    where: { estado: ESTADOS_NOTIFICACION.EN_COLA, intentos: 0 },
    attributes: ['id', 'createdAt'], order: [['id', 'ASC']], limit: 2000
  })
  const viejos = pendientes.filter(n => Date.now() - new Date(n.createdAt).getTime() > 10 * 60_000).map(n => n.id)
  if (viejos.length) await encolar(viejos)
  return viejos.length
}

// Estado de los correos del caso, por gestión (pestaña «Notificaciones» de la ficha). El banco no la
// ve (la ficha en modo banco no tiene esa pestaña)
export const estadoCorreosCaso = async (ctx: Contexto, codigo: string) => {
  if (esBanco(ctx)) throw new ErrorGastos('Sin permiso', 403)
  const fila = await ActivosCasos.findOne({ where: { lineaId: ctx.lineaId, codigo }, attributes: ['id'] })
  if (!fila) throw new ErrorGastos('No existe el caso', 404)
  const [caso] = await leerCasosPorId([fila.id])
  exigirAcceso(ctx, caso, 'consulta')
  const filas = await ActivosNotificaciones.findAll({
    where: { casoId: fila.id }, order: [['id', 'ASC']],
    attributes: ['id', 'gestionClave', 'plantilla', 'para', 'estado', 'error', 'intentos', 'enviadoEn', 'createdAt']
  })
  return filas.map(n => ({ id: n.id, gestionClave: n.gestionClave, plantilla: n.plantilla, para: n.para, estado: n.estado, error: n.error, intentos: n.intentos, enviadoEn: n.enviadoEn, creado: n.createdAt }))
}

import type { Request } from 'express'
import { Op as Sq } from 'sequelize'
import ActivosAusencias from '../../../models/activos/ausencias'
import { esCoordinadorGeneral } from '../../../middleware/activos/permisos'
import { ErrorGastos } from '../../gastos/errores'
import { ACT } from './lib/dominio/actividades'
import { esElegible } from './lib/dominio/asignacion'
import { esJuridico } from './lib/dominio/motor'
import { puedeCargar, puedeRevisar, TIPO_DOC } from './lib/dominio/documentos'
import { hoy } from './lib/dominio/calendario'
import type { Caso, Usuario } from './lib/dominio/tipos'
import { lineaInmuebles } from './actividades'
import { usuariosInmuebles } from './usuarios'

// =====================================
// QUIÉN PUEDE QUÉ EN CADA CASO DE INMUEBLES
// En el prototipo lo decide la pantalla (store.tsx: acceso, cubiertosPor, esContingencia); aquí el
// servidor, en cada llamada. Un caso al que no se tiene acceso responde 404 (no se confirma que exista).
// =====================================

export type Contexto = {
  lineaId: number
  // La persona como la ven las reglas (null si solo tiene un perfil general, sin perfil en la línea)
  usuario: Usuario | null
  // Administrador o Coordinador Gestión Activos: ven y gestionan todo, como la coordinación
  general: boolean
  usuarios: Usuario[]
  // Personas ausentes a las que cubre hoy (sus casos le aparecen sin cambiar el analista asignado)
  cubiertos: string[]
}

export const contextoDe = async (req: Request): Promise<Contexto> => {
  const linea = await lineaInmuebles()
  const usuarios = await usuariosInmuebles()
  const id = String(req.usuario.id)
  const hoyIso = hoy()
  const ausencias = await ActivosAusencias.findAll({
    where: { lineaId: linea.id, reemplazoId: req.usuario.id, desde: { [Sq.lte]: hoyIso }, hasta: { [Sq.gte]: hoyIso }, terminadaEl: null },
    attributes: ['usuarioId']
  })
  return {
    lineaId: linea.id,
    usuario: usuarios.find(u => u.id === id) ?? null,
    general: esCoordinadorGeneral(req),
    usuarios,
    cubiertos: ausencias.map(a => String(a.usuarioId))
  }
}

export const coordina = (ctx: Contexto) => ctx.general || ctx.usuario?.rol === 'COORDINADOR'
export const esBanco = (ctx: Contexto) => !ctx.general && ctx.usuario?.rol === 'BANCO'
// Crear casos, subir documentos, gestionar: la operativa (no el banco)
export const esOperativa = (ctx: Contexto) => ctx.general || (!!ctx.usuario && ctx.usuario.rol !== 'BANCO')

// Contingencia (decisión 28-oct del prototipo): en contacto, una analista puede gestionar los casos de
// su compañera de esta etapa sin que cambie la asignación
const esContingencia = (ctx: Contexto, c: Pick<Caso, 'analistaId' | 'estado' | 'actividadId'>) => {
  const u = ctx.usuario
  return !!u && u.grupo === 'CONTACTO' && u.rol === 'ANALISTA' && c.analistaId !== u.id && esElegible(c.estado, c.actividadId) &&
    ACT[c.actividadId]?.etapa === 'CONTACTO CON EL LOCATARIO' && ctx.usuarios.some(x => x.id === c.analistaId && x.grupo === 'CONTACTO')
}

// acceso del prototipo. `participo`: si ya hizo una gestión en el caso (en la lista se calcula en SQL)
export const acceso = (ctx: Contexto, c: Caso, participo?: boolean): 'gestion' | 'consulta' | null => {
  if (coordina(ctx)) return 'gestion'
  const u = ctx.usuario
  if (!u) return null
  if (u.rol === 'BANCO') return 'consulta'
  if (c.analistaId === u.id || ctx.cubiertos.includes(c.analistaId ?? '') || esContingencia(ctx, c)) return 'gestion'
  if (c.solicitudPortal?.tipo === 'JURIDICA' && esJuridico(u)) return 'gestion'
  const hizoGestion = participo ?? (c.gestiones ?? []).some(g => g.usuarioId === u.id)
  if (u.rol === 'ABOGADO' || c.historial.some(t => t.analistaId === u.id) || hizoGestion) return 'consulta'
  return null
}

export const exigirAcceso = (ctx: Contexto, c: Caso, nivel: 'gestion' | 'consulta') => {
  const a = acceso(ctx, c)
  if (!a) throw new ErrorGastos('No existe el caso', 404)
  if (nivel === 'gestion' && a !== 'gestion') throw new ErrorGastos('Este caso es solo de consulta para usted', 403)
  return a
}

export const exigirCoordinacion = (ctx: Contexto) => {
  if (!coordina(ctx)) throw new ErrorGastos('Solo la coordinación puede hacerlo', 403)
}

export const exigirOperativa = (ctx: Contexto) => {
  if (!esOperativa(ctx)) throw new ErrorGastos('No tiene permisos para realizar esta acción', 403)
}

// Las reglas de quién carga y quién revisa cada tipo de documento (lib/dominio/documentos.ts).
// Los perfiles generales trabajan como la coordinación
const comoRegla = (ctx: Contexto): Pick<Usuario, 'rol' | 'grupo'> | null => (ctx.general ? { rol: 'COORDINADOR' } : ctx.usuario)
export const exigirCargarDocumento = (ctx: Contexto, tipo: string) => {
  const t = TIPO_DOC[tipo]
  if (!t || !puedeCargar(t, comoRegla(ctx))) throw new ErrorGastos('Su equipo no carga este tipo de documento', 403)
}
export const exigirRevisarDocumento = (ctx: Contexto, tipo: string) => {
  const t = TIPO_DOC[tipo]
  if (!t || !puedeRevisar(t, comoRegla(ctx))) throw new ErrorGastos('Su equipo no revisa este tipo de documento', 403)
}

// El banco no recibe notas internas (criterio de aceptación del manual): se quitan en el servidor
export const paraQuienPide = (ctx: Contexto, c: Caso): Caso => {
  if (!esBanco(ctx)) return c
  return { ...c, gestiones: (c.gestiones ?? []).filter(g => !g.interno) }
}

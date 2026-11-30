import type { Request, Response } from 'express'
import { responderError } from '../gastos/utilidades'
import { ErrorGastos } from '../../services/gastos/errores'
import { contextoDe, exigirOperativa, type Contexto } from '../../services/activos/inmuebles/acceso'
import { ErrorUbicacion, googleDisponible } from '../../services/mensajeria/ubicacion'
import { detalleLugar, lugarDesdeEnlace, sugerirLugares } from '../../services/mensajeria/lugares'
import * as S from '../../services/activos/inmuebles/servicio'
import * as Cargue from '../../services/activos/inmuebles/cargue'
import * as Completos from '../../services/activos/inmuebles/completos'
import * as Coordinacion from '../../services/activos/inmuebles/coordinacion'
import * as Archivos from '../../services/activos/inmuebles/archivos'
import * as Notificaciones from '../../services/activos/inmuebles/envios'
import * as Novedades from '../../services/activos/inmuebles/novedades'
import * as Vinculos from '../../services/activos/inmuebles/vinculos'
import * as DocumentosTramites from '../../services/activos/inmuebles/documentosTramites'

// =====================================
// API DE FINALIZACIONES LEASING INMUEBLES (/api/activos/inmuebles)
// Toda respuesta pasa por el contexto de la persona (perfil en la línea o perfil general). Quién,
// cuándo y desde dónde los pone el servidor: nada de eso se toma de la petición.
// =====================================

type Accion = (ctx: Contexto, req: Request) => Promise<unknown> | unknown

// Archivo que sale por la API (no hay enlaces públicos a Azure); el servicio registra quién lo descargó
const enviarArchivo = async (req: Request, res: Response, leer: (ctx: Contexto) => Promise<{ contenido: Buffer, nombre: string, tipo: string }>) => {
  try {
    const ctx = await contextoDe(req)
    if (!ctx.general && !ctx.usuario) throw new ErrorGastos('No tiene perfil en Finalizaciones Leasing Inmuebles', 403)
    const a = await leer(ctx)
    const modo = req.query.descargar ? 'attachment' : 'inline'
    res.setHeader('Content-Type', a.tipo)
    res.setHeader('Content-Disposition', `${modo}; filename*=UTF-8''${encodeURIComponent(a.nombre)}`)
    res.setHeader('Cache-Control', 'private, no-store')
    res.send(a.contenido)
  } catch (error) {
    responderError(res, error)
  }
}

// Dirección del trámite con Google (2026-11-23): los mismos servicios de /api/direcciones de Trámites, pero
// con el permiso de la línea (quien crea trámites desde el caso no necesita perfil en Trámites)
const sesionGoogle = (valor: unknown) => (/^[A-Za-z0-9-]{8,64}$/.test(String(valor ?? '')) ? String(valor) : undefined)
const conUbicacion = (accion: Accion): Accion => async (ctx, req) => {
  exigirOperativa(ctx)
  try {
    return await accion(ctx, req)
  } catch (error) {
    if (error instanceof ErrorUbicacion) throw new ErrorGastos(error.message, error.status)
    throw error
  }
}

const atender = (accion: Accion, estado = 200) => async (req: Request, res: Response) => {
  try {
    const ctx = await contextoDe(req)
    if (!ctx.general && !ctx.usuario) throw new ErrorGastos('No tiene perfil en Finalizaciones Leasing Inmuebles', 403)
    res.status(estado).json(await accion(ctx, req))
  } catch (error) {
    responderError(res, error)
  }
}

const usuarioId = (req: Request) => String(req.usuario.id)
const codigo = (req: Request) => String(req.params.codigo).toUpperCase().slice(0, 30)
// El Excel del cargue inicial (multer en memoria). Multer lee el nombre en latin1
const excel = (req: Request) => {
  if (!req.file?.buffer?.length) throw new ErrorGastos('Adjunte el Excel de la base')
  return { datos: req.file.buffer, archivo: Buffer.from(req.file.originalname, 'latin1').toString('utf8').slice(0, 255) }
}
const cuerpo = (req: Request) => (req.body && typeof req.body === 'object' ? req.body as Record<string, unknown> : {})

export const InmueblesController = {
  sesion: atender(ctx => S.sesionInmuebles(ctx)),
  casos: atender((ctx, req) => S.listarCasos(ctx, req.query as S.FiltrosCasos)),
  ficha: atender((ctx, req) => S.fichaCaso(ctx, codigo(req))),
  // Trámites, gastos y anticipos creados desde el caso (etapa 4)
  vinculos: atender((ctx, req) => Vinculos.vinculosCaso(ctx, codigo(req))),
  opcionesVinculos: atender((ctx, req) => Vinculos.opcionesCaso(ctx, codigo(req))),
  beneficiarios: atender((ctx, req) => Vinculos.buscarBeneficiarios(ctx, req.query.busqueda)),
  direccionDisponible: atender(conUbicacion(() => ({ disponible: googleDisponible() }))),
  direccionSugerencias: atender(conUbicacion((_ctx, req) => {
    const texto = String(req.query.q ?? '').trim()
    return texto.length < 3 ? [] : sugerirLugares(texto.slice(0, 150), sesionGoogle(req.query.sesion))
  })),
  direccionLugar: atender(conUbicacion((_ctx, req) => detalleLugar(String(req.params.placeId).slice(0, 300), sesionGoogle(req.query.sesion)))),
  direccionEnlace: atender(conUbicacion((_ctx, req) => {
    const url = String(cuerpo(req).url ?? '')
    if (!url || url.length > 2000) throw new ErrorGastos('Pegue un enlace de Google Maps')
    return lugarDesdeEnlace(url)
  })),
  crearTramite: atender((ctx, req) => Vinculos.crearTramite(ctx, usuarioId(req), codigo(req), cuerpo(req)), 201),
  crearGastos: atender((ctx, req) => Vinculos.crearGastos(ctx, usuarioId(req), codigo(req), cuerpo(req)), 201),
  crearAnticipo: atender((ctx, req) => Vinculos.crearAnticipoCaso(ctx, usuarioId(req), codigo(req), cuerpo(req)), 201),
  // Pantallas (store por API): casos completos visibles (o unos códigos y sus hermanos) y referencias
  completos: async (req: Request, res: Response) => {
    // Con códigos (ficha, refresco después de una acción): los casos completos. Sin códigos: la lista,
    // que para coordinación y banco ya viene armada en texto
    if (typeof req.query.codigos === 'string') return atender((ctx, r) => Completos.casosCompletos(ctx, String(r.query.codigos).split(',')))(req, res)
    try {
      const ctx = await contextoDe(req)
      if (!ctx.general && !ctx.usuario) throw new ErrorGastos('No tiene perfil en Finalizaciones Leasing Inmuebles', 403)
      res.type('application/json').send(await Completos.casosCompletosJson(ctx))
    } catch (error) {
      responderError(res, error)
    }
  },
  referencias: atender(ctx => Completos.referencias(ctx)),
  crear: atender((ctx, req) => S.crearCaso(ctx, usuarioId(req), cuerpo(req)), 201),
  crearVarios: atender((ctx, req) => S.crearVarios(ctx, usuarioId(req), cuerpo(req).casos), 201),
  gestionar: atender((ctx, req) => S.gestionar(ctx, usuarioId(req), [codigo(req)], req.body), 201),
  gestionMasiva: atender((ctx, req) => {
    const c = cuerpo(req)
    const codigos = Array.isArray(c.codigos) ? (c.codigos as unknown[]).filter((x): x is string => typeof x === 'string').map(x => x.toUpperCase()) : []
    return S.gestionar(ctx, usuarioId(req), codigos, c.gestion)
  }, 201),
  datos: atender((ctx, req) => S.actualizarDatos(ctx, usuarioId(req), codigo(req), req.body)),
  mercurio: atender((ctx, req) => S.revisarMercurio(ctx, usuarioId(req), codigo(req), cuerpo(req))),
  prg: atender((ctx, req) => S.agregarPrg(ctx, usuarioId(req), codigo(req), cuerpo(req).prg)),
  reasignar: atender((ctx, req) => S.reasignar(ctx, usuarioId(req), codigo(req), cuerpo(req))),
  documento: atender((ctx, req) => Archivos.subirDocumentoCaso(ctx, usuarioId(req), codigo(req), cuerpo(req).tipo,
    req.file ? { buffer: req.file.buffer, nombre: Buffer.from(req.file.originalname, 'latin1').toString('utf8') } : undefined), 201),
  // El archivo sale por la API (no hay enlaces públicos a Azure) y queda registrado quién lo descargó
  archivoDocumento: (req: Request, res: Response) => enviarArchivo(req, res, ctx =>
    Archivos.descargarDocumentoCaso(ctx, req.usuario.id, codigo(req), String(req.params.docId).slice(0, 120), req.ip ?? null)),
  // Documento de un trámite del caso: se lee del trámite (no hay copia en el caso)
  archivoDocumentoTramite: (req: Request, res: Response) => enviarArchivo(req, res, ctx =>
    DocumentosTramites.descargarDocumentoTramite(ctx, req.usuario.id, codigo(req), Number(req.params.tramiteId), Number(req.params.docId), req.ip ?? null)),
  notificaciones: atender((ctx, req) => Notificaciones.estadoCorreosCaso(ctx, codigo(req))),
  // Campana: correos con problema y hasta cuándo vio la persona las novedades
  novedades: atender((ctx, req) => Novedades.novedades(ctx, req.usuario.id)),
  marcarNovedadesVistas: atender((ctx, req) => Novedades.marcarVistas(ctx, req.usuario.id)),
  revisarDocumento: atender((ctx, req) => S.revisarDocumento(ctx, usuarioId(req), codigo(req), String(req.params.docId).slice(0, 120), cuerpo(req))),
  ausencias: atender(ctx => S.listarAusencias(ctx)),
  registrarAusencia: atender((ctx, req) => S.registrarAusencia(ctx, req.usuario.id, cuerpo(req)), 201),
  terminarAusencia: atender((ctx, req) => S.terminarAusencia(ctx, Number(req.params.id))),
  horario: atender((ctx, req) => S.fijarHorario(ctx, Number(req.params.usuarioId), req.body)),
  configuracion: atender(ctx => S.listarConfiguracion(ctx)),
  cambiarConfiguracion: atender((ctx, req) => S.guardarCambioConfig(ctx, req.usuario.id, cuerpo(req)), 201),
  crearComercial: atender((ctx, req) => S.crearComercial(ctx, cuerpo(req)), 201),
  // Cargue inicial desde la base Excel (coordinación)
  revisarCargue: atender((ctx, req) => { const x = excel(req); return Cargue.revisarCargue(ctx, x.datos, x.archivo, cuerpo(req).flujo) }),
  cargar: atender((ctx, req) => { const x = excel(req); const c = cuerpo(req); return Cargue.ejecutarCargue(ctx, req.usuario.id, x.datos, x.archivo, c.flujo, c.sha256) }, 201),
  cargues: atender(ctx => Cargue.listarCargues(ctx)),
  cargue: atender((ctx, req) => Cargue.resumenCargue(ctx, Number(req.params.id) || 0)),
  deshacerCargue: atender((ctx, req) => Cargue.deshacerCargue(ctx, req.usuario.id, Number(req.params.id) || 0)),
  dudasFechas: atender((ctx, req) => Cargue.listarDudasFechas(ctx, req.query as { pendientes?: string })),
  decidirFechas: atender((ctx, req) => Cargue.decidirFechas(ctx, usuarioId(req), cuerpo(req))),
  // Coordinación: metas del mes, corte de facturas y equipos
  meta: atender((ctx, req) => Coordinacion.fijarMeta(ctx, req.usuario.id, cuerpo(req)), 201),
  corteFactura: atender((ctx, req) => Coordinacion.fijarCorteFactura(ctx, req.usuario.id, cuerpo(req)), 201),
  equipo: atender((ctx, req) => Coordinacion.moverEquipo(ctx, req.usuario.id, cuerpo(req)), 201)
}

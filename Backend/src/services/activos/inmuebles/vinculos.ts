import { Op, QueryTypes, type Transaction } from 'sequelize'
import { db } from '../../../config/db'
import ActivosCasos from '../../../models/activos/casos'
import ActivosVinculos from '../../../models/activos/vinculos'
import Clientes from '../../../models/clientes'
import Entidad from '../../../models/entidad'
import Bolsas from '../../../models/gastos/bolsas'
import SolicitudesGasto from '../../../models/gastos/solicitudesGasto'
import EstadosGasto from '../../../models/gastos/estadosGasto'
import TiposGasto from '../../../models/gastos/tiposGasto'
import Anticipos from '../../../models/gastos/anticipos'
import Terceros from '../../../models/gastos/terceros'
import { ErrorGastos } from '../../gastos/errores'
import { TIPOS_ANTICIPO, TIPOS_BOLSA, TIPOS_GASTO } from '../../gastos/constantes'
import { crearGastoEnTransaccion, type DatosGasto } from '../../gastos/solicitudesGasto'
import { crearAnticipo } from '../../gastos/anticipos'
import { notificarGastosCreados } from '../../gastos/notificacionesGastos'
import { catalogosCargue, crearCargue, type FilaCargue, type GastoDeFila } from '../../cargueMasivoTramites'
import { ahora } from './lib/dominio/calendario'
import type { Caso } from './lib/dominio/tipos'
import { exigirAcceso, exigirOperativa, esBanco, type Contexto } from './acceso'
import { ejecutar } from './ejecutar'
import { lineaInmuebles } from './actividades'
import { leerCasosPorId } from './persistencia'
import { documentosDeTramites } from './documentosTramites'

// =====================================
// TRÁMITES, GASTOS Y ANTICIPOS DESDE EL CASO (etapa 4, sección 6 del diseño)
// La analista elige y confirma; los datos del caso llegan precargados. Se usan los servicios de Trámites
// y Gastos (crearCargue, crearGastoEnTransaccion, crearAnticipo): el módulo no escribe en sus tablas.
// Todo va en la transacción de ejecutar(): lo creado, el vínculo en activos_vinculos y la gestión del
// sistema en la bitácora del caso quedan juntos o no queda nada.
// Decidido (2026-11-22): crea quien gestiona el caso (su analista, quien la cubre o la coordinación) sin
// pedir perfil en Gastos: el permiso lo da el perfil en la línea. El banco y el abogado no crean.
// =====================================

export const TIPOS_VINCULO = { TRAMITE: 'TRAMITE', GASTO: 'GASTO', ANTICIPO: 'ANTICIPO' } as const
const MAXIMO_GASTOS = 20
const NO_INMUEBLE: string[] = [TIPOS_GASTO.VEHICULO, TIPOS_GASTO.RUNT]
// Los anticipos guardan el código del estado; en pantalla va el nombre (como el informe de anticipos)
const ESTADO_ANTICIPO: Record<string, string> = { POR_CONFIRMAR: 'Por confirmar', NOVEDAD: 'Con novedad', CONFIRMADO: 'Confirmado', FACTURADO: 'Facturado', ANULADO: 'Anulado' }

const texto = (v: unknown) => String(v ?? '').trim()
const numero = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v))
const entero = (v: unknown) => {
  const n = numero(v)
  return n !== null && Number.isInteger(n) && n > 0 ? n : null
}
const ubicacionDe = (cuerpo: Record<string, unknown>) => {
  const latitud = Number(cuerpo.latitud), longitud = Number(cuerpo.longitud)
  return cuerpo.latitud != null && cuerpo.longitud != null && Math.abs(latitud) <= 90 && Math.abs(longitud) <= 180 ? { latitud, longitud } : null
}
const comoObjeto = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {})

// Caso con su fila de la base (id, municipio y cliente de Nodex), revisando que se pueda gestionar
const casoParaCrear = async (ctx: Contexto, codigo: string, transaction?: Transaction) => {
  const fila = await ActivosCasos.findOne({ where: { lineaId: ctx.lineaId, codigo }, attributes: ['id', 'municipioId', 'clienteId', 'matricula'], transaction })
  if (!fila) throw new ErrorGastos('No existe el caso', 404)
  const [caso] = await leerCasosPorId([fila.id], transaction)
  return { fila, caso }
}

const nombreDe = (ctx: Contexto, usuarioId: string) => ctx.usuarios.find(u => u.id === usuarioId)?.nombre ?? 'La plataforma'

// Lo que la línea pone en todo lo que se crea: operación y cliente empresarial (Administración)
const datosDeLinea = async () => {
  const linea = await lineaInmuebles()
  return { operacionId: linea.operacionId ?? null, clienteEmpresarialId: linea.clienteEmpresarialId ?? null }
}
const exigirOperacion = (operacionId: number | null) => {
  if (!operacionId) throw new ErrorGastos('La línea no tiene operación: el Administrador debe elegirla en Administración')
  return operacionId
}

const contratoDe = (caso: Caso) => caso.contratos.join(', ').slice(0, 100) || null
const contactoLocatario = (caso: Caso) => caso.contactos.find(c => !c.rol || c.rol === 'LOCATARIO') ?? caso.contactos[0]

// ── Locatario en Clientes ──
// Decidido (2026-11-16): el locatario entra a Clientes al crear el primer trámite desde el caso. Se busca
// por identificación (sin puntos ni guiones); si no está, se crea con los datos del caso. El caso queda
// enlazado en activos_casos.cliente_id. Va en su propia transacción: si luego el trámite no pasa la
// validación, el cliente queda (es el locatario real) y la siguiente vez se reutiliza.
const asegurarCliente = async (casoId: number, caso: Caso) => {
  const identificacion = caso.documento.replace(/[^0-9A-Za-z]/g, '').slice(0, 20)
  if (!identificacion) throw new ErrorGastos('El caso no tiene el documento del locatario')
  return db.transaction(async transaction => {
    const fila = await ActivosCasos.findByPk(casoId, { attributes: ['id', 'clienteId'], transaction, lock: transaction.LOCK.UPDATE })
    if (fila?.clienteId) return fila.clienteId
    let cliente = await Clientes.findOne({ where: { identificacionCliente: identificacion }, order: [['id', 'ASC']], transaction })
    if (!cliente) {
      const contacto = contactoLocatario(caso)
      cliente = await Clientes.create({
        nombreCliente: caso.locatario.trim().slice(0, 255),
        identificacionCliente: identificacion,
        tipoIdentificacion: caso.tipoDocumento,
        telefono: (contacto?.telefonoFijo || contacto?.telefono || '').slice(0, 100),
        telefonoMovil: (contacto?.telefono || '').slice(0, 100),
        correo: contacto?.correo?.trim().toLowerCase().slice(0, 255) || null
      }, { transaction })
    }
    await ActivosCasos.update({ clienteId: cliente.id }, { where: { id: casoId }, transaction })
    return cliente.id
  })
}

// ── Lo que necesita la pantalla ──

// Catálogos (los del cargue de Trámites, con gastos) y los datos del caso para precargar
export const opcionesCaso = async (ctx: Contexto, codigo: string) => {
  exigirOperativa(ctx)
  const { fila, caso } = await casoParaCrear(ctx, codigo)
  exigirAcceso(ctx, caso, 'gestion')
  const [catalogos, bolsasAnticipo, notaria, linea] = await Promise.all([
    catalogosCargue(true),
    Bolsas.findAll({ where: { activo: true, tipo: TIPOS_BOLSA.ANTICIPOS }, attributes: ['id', 'nombre'], order: [['nombre', 'ASC']] }),
    Entidad.findOne({ where: { nombreEntidad: { [Op.iLike]: 'notar%a' } }, attributes: ['id'] }),
    datosDeLinea()
  ])
  const contacto = contactoLocatario(caso)
  return {
    catalogos: {
      ...catalogos,
      // En un inmueble no aplican los tipos de vehículo (piden placa y tránsito)
      gastos: catalogos.gastos ? { ...catalogos.gastos, tiposGasto: catalogos.gastos.tiposGasto.filter(t => !NO_INMUEBLE.includes(t.codigo)) } : null,
      bolsasAnticipo: bolsasAnticipo.map(b => ({ id: b.id, nombre: b.nombre }))
    },
    caso: {
      codigo: caso.codigo,
      locatario: caso.locatario,
      tipoDocumento: caso.tipoDocumento,
      documento: caso.documento,
      telefono: contacto?.telefono ?? '',
      correo: contacto?.correo ?? '',
      matricula: caso.matricula,
      contrato: contratoDe(caso),
      municipioId: fila.municipioId,
      municipio: caso.municipio,
      entidadId: notaria?.id ?? null,
      notaria: caso.escritura.notariaNombre ?? null,
      corresponsal: caso.escritura.corresponsal ?? null,
      descripcionInmueble: caso.descripcionInmueble ?? ''
    },
    linea
  }
}

// Beneficiarios del pago (terceros de Gastos) por identificación o nombre, como el buscador de Gastos.
// Sin datos de la cuenta: en el caso solo se elige a quién se le paga
export const buscarBeneficiarios = async (ctx: Contexto, busqueda: unknown) => {
  exigirOperativa(ctx)
  const t = texto(busqueda).slice(0, 60)
  if (t.length < 3) return []
  const terceros = await Terceros.findAll({
    where: { activo: true, [Op.or]: [{ identificacion: { [Op.iLike]: `${t}%` } }, { nombre: { [Op.iLike]: `%${t}%` } }] },
    attributes: ['id', 'tipoIdentificacion', 'identificacion', 'nombre', 'banco'],
    order: [['nombre', 'ASC']],
    limit: 20
  })
  return terceros.map(x => ({ id: x.id, tipoIdentificacion: x.tipoIdentificacion, identificacion: x.identificacion, nombre: x.nombre, banco: x.banco }))
}

// Lo creado desde el caso, con su estado de hoy leído de Trámites y de Gastos
export const vinculosCaso = async (ctx: Contexto, codigo: string) => {
  if (esBanco(ctx)) throw new ErrorGastos('No existe el caso', 404)
  const { fila, caso } = await casoParaCrear(ctx, codigo)
  exigirAcceso(ctx, caso, 'consulta')
  const vinculos = await ActivosVinculos.findAll({ where: { casoId: fila.id }, order: [['createdAt', 'DESC']] })
  const ids = (tipo: string) => vinculos.filter(v => v.tipo === tipo).map(v => v.registroId)

  const [tramites, gastos, anticipos, docsTramites] = await Promise.all([
    ids(TIPOS_VINCULO.TRAMITE).length
      ? db.query<{ id: number, tipo: string | null, estado: string | null }>(`
          SELECT t.id, tr."nombreTramite" AS tipo, e."nombreEstado" AS estado
          FROM "SolicitudTramites" t
          LEFT JOIN "Tramites" tr ON tr.id = t."tramiteId"
          LEFT JOIN "Estados" e ON e.id = t."estadoActualTramite"
          WHERE t.id IN (:ids)`, { replacements: { ids: ids(TIPOS_VINCULO.TRAMITE) }, type: QueryTypes.SELECT })
      : [],
    ids(TIPOS_VINCULO.GASTO).length
      ? SolicitudesGasto.findAll({
        where: { id: ids(TIPOS_VINCULO.GASTO) },
        attributes: ['id', 'codigo', 'conceptoPago', 'valorSolicitadoPago', 'solicitudTramiteId'],
        include: [{ model: EstadosGasto, attributes: ['nombre'] }, { model: TiposGasto, attributes: ['nombre'] }]
      })
      : [],
    ids(TIPOS_VINCULO.ANTICIPO).length
      ? Anticipos.findAll({ where: { id: ids(TIPOS_VINCULO.ANTICIPO) }, attributes: ['id', 'codigo', 'concepto', 'valorConsignado', 'estado'] })
      : [],
    // Los documentos del trámite se leen del trámite, no se copian al caso (documentosTramites.ts)
    documentosDeTramites(ids(TIPOS_VINCULO.TRAMITE))
  ])

  return vinculos.map(v => {
    const base = { tipo: v.tipo, id: v.registroId, creado: v.createdAt, creadoPor: v.creadoPor }
    if (v.tipo === TIPOS_VINCULO.TRAMITE) {
      const t = tramites.find(x => Number(x.id) === v.registroId)
      return { ...base, numero: `#${v.registroId}`, descripcion: t?.tipo ?? '', estado: t?.estado ?? 'Solicitado', valor: null, documentos: docsTramites.get(v.registroId) ?? [] }
    }
    if (v.tipo === TIPOS_VINCULO.GASTO) {
      const g = gastos.find(x => x.id === v.registroId)
      return {
        ...base, numero: g?.codigo ?? `#${v.registroId}`, descripcion: [g?.tipoGasto?.nombre, g?.conceptoPago].filter(Boolean).join(' · '),
        estado: g?.estado?.nombre ?? '', valor: g ? Number(g.valorSolicitadoPago) : null, tramiteId: g?.solicitudTramiteId ?? null
      }
    }
    const a = anticipos.find(x => x.id === v.registroId)
    return { ...base, numero: a?.codigo ?? `#${v.registroId}`, descripcion: a?.concepto ?? '', estado: a ? ESTADO_ANTICIPO[a.estado] ?? a.estado : '', valor: a ? Number(a.valorConsignado) : null }
  })
}

// ── Crear ──

// Corre la gestión del sistema en el caso y, dentro de su transacción, crea lo pedido y sus vínculos.
// `crear` devuelve el texto de la bitácora y lo creado
const conGestion = async <T>(ctx: Contexto, codigo: string, crear: (transaction: Transaction, casoId: number) => Promise<{ comentario: string, resultado: T }>) => {
  let resultado: T | undefined
  await ejecutar({ t: 'sistema', codigo, comentario: '', fechaHora: ahora() }, undefined, async (op, casos, _mundo, transaction) => {
    const actual = casos.find(c => c.codigo === codigo)
    if (!actual) throw new ErrorGastos('No existe el caso', 404)
    // Se revisa otra vez con el caso leído dentro del candado
    exigirAcceso(ctx, actual, 'gestion')
    const fila = await ActivosCasos.findOne({ where: { lineaId: ctx.lineaId, codigo }, attributes: ['id'], transaction })
    const hecho = await crear(transaction, fila!.id)
    resultado = hecho.resultado
    if (op.t === 'sistema') op.comentario = hecho.comentario
  })
  return resultado as T
}

const vincular = (casoId: number, tipo: string, registroId: number, usuarioId: string, transaction: Transaction) =>
  ActivosVinculos.create({ casoId, tipo, registroId, creadoPor: Number(usuarioId) || null }, { transaction })

// Gasto de la pantalla del caso → formato de Gastos, con lo del caso puesto por el servidor
const leerGasto = (g: Record<string, unknown>, caso: Caso, operacionId: number, solicitudTramiteId: number | null): DatosGasto => {
  const beneficiario = comoObjeto(g.beneficiario)
  return {
    operacionId,
    bolsaId: Number(g.bolsaId),
    solicitudTramiteId,
    tipoGastoId: Number(g.tipoGastoId),
    formaPagoId: Number(g.formaPagoId),
    conceptoPago: texto(g.conceptoPago).slice(0, 500),
    valorSolicitado: Number(String(g.valorSolicitado ?? '').replace(/[^\d.]/g, '')),
    reembolsable: g.reembolsable === false ? false : true,
    observacion: texto(g.observacion).slice(0, 1000) || null,
    numeroFactura: texto(g.numeroFactura).slice(0, 60) || null,
    matriculaInmobiliaria: caso.matricula || null,
    contrato: contratoDe(caso),
    nombreClienteBanco: caso.locatario.slice(0, 255) || null,
    identificacionClienteBanco: caso.documento.slice(0, 30) || null,
    beneficiarioId: entero(g.beneficiarioId),
    beneficiario: entero(g.beneficiarioId) ? null : {
      tipoIdentificacion: texto(beneficiario.tipoIdentificacion) || 'NIT',
      identificacion: texto(beneficiario.identificacion),
      nombre: texto(beneficiario.nombre)
    }
  } as DatosGasto
}

// El trámite al que se asocia un gasto debe ser uno creado desde este mismo caso
const tramiteDelCaso = async (casoId: number, tramiteId: number | null, transaction: Transaction) => {
  if (!tramiteId) return null
  const v = await ActivosVinculos.findOne({ where: { casoId, tipo: TIPOS_VINCULO.TRAMITE, registroId: tramiteId }, transaction })
  if (!v) throw new ErrorGastos(`El trámite #${tramiteId} no se creó desde este caso`)
  return tramiteId
}

// Crear trámite: la analista elige el tipo de trámite y la entidad; lo demás llega del caso. Puede llevar
// un gasto (como en el cargue de Trámites)
export const crearTramite = async (ctx: Contexto, usuarioId: string, codigo: string, cuerpo: Record<string, unknown>) => {
  exigirOperativa(ctx)
  const { fila, caso } = await casoParaCrear(ctx, codigo)
  exigirAcceso(ctx, caso, 'gestion')
  const operacionId = exigirOperacion((await datosDeLinea()).operacionId)
  const clienteId = await asegurarCliente(fila.id, caso)
  const conGasto = cuerpo.gasto && typeof cuerpo.gasto === 'object'
  const filaCargue: FilaCargue = {
    clienteId,
    municipioId: entero(cuerpo.municipioId) ?? fila.municipioId,
    operacionId,
    entidadId: entero(cuerpo.entidadId),
    tramiteId: entero(cuerpo.tramiteId),
    detalle: texto(cuerpo.detalle),
    direccion: texto(cuerpo.direccion),
    matricula: caso.matricula,
    fechaEntregaResultado: texto(cuerpo.fechaEntregaResultado),
    documentosAportados: cuerpo.documentosAportados === true || /^s[ií]$/i.test(texto(cuerpo.documentosAportados)) ? 'Si' : 'No',
    gasto: conGasto ? comoObjeto(cuerpo.gasto) as GastoDeFila : null,
    // Lugar elegido en Google al escribir la dirección: se guarda ese punto (como el formulario de Trámites)
    ubicacion: ubicacionDe(cuerpo)
  }

  const creado = await conGestion(ctx, codigo, async (transaction, casoId) => {
    const r = await crearCargue([filaCargue], Number(usuarioId), transaction)
    if (!r.ok) throw new ErrorGastos(r.validacion.filas[0]?.errores.join('. ') || 'Revise los datos del trámite')
    const c = r.creados[0]
    await vincular(casoId, TIPOS_VINCULO.TRAMITE, c.tramiteId, usuarioId, transaction)
    if (c.gastoId) await vincular(casoId, TIPOS_VINCULO.GASTO, c.gastoId, usuarioId, transaction)
    const tipo = (await db.query<{ n: string }>(`SELECT "nombreTramite" n FROM "Tramites" WHERE id = :id`, { replacements: { id: filaCargue.tramiteId }, type: QueryTypes.SELECT, transaction }))[0]?.n
    return {
      comentario: `${nombreDe(ctx, usuarioId)} creó el trámite #${c.tramiteId}${tipo ? ` (${tipo})` : ''}${c.gastoCodigo ? ` con el gasto ${c.gastoCodigo}` : ''}.`,
      resultado: { tramiteId: c.tramiteId, gastoId: c.gastoId, gastoCodigo: c.gastoCodigo }
    }
  })
  // Fuera de la transacción: el aviso a Tesorería, como en el cargue de Trámites
  if (creado.gastoId) void notificarGastosCreados([creado.gastoId])
  return creado
}

// Crear gastos: varias filas a la vez, cada una con su tipo de gasto. Todas o ninguna
export const crearGastos = async (ctx: Contexto, usuarioId: string, codigo: string, cuerpo: Record<string, unknown>) => {
  exigirOperativa(ctx)
  const filas = Array.isArray(cuerpo.gastos) ? (cuerpo.gastos as unknown[]).map(comoObjeto) : []
  if (!filas.length) throw new ErrorGastos('Agregue al menos un gasto')
  if (filas.length > MAXIMO_GASTOS) throw new ErrorGastos(`Máximo ${MAXIMO_GASTOS} gastos a la vez`)
  const { caso } = await casoParaCrear(ctx, codigo)
  exigirAcceso(ctx, caso, 'gestion')
  const operacionId = exigirOperacion((await datosDeLinea()).operacionId)
  const tramiteId = entero(cuerpo.tramiteId)

  const creados = await conGestion(ctx, codigo, async (transaction, casoId) => {
    const asociado = await tramiteDelCaso(casoId, tramiteId, transaction)
    const lista: { id: number, codigo: string }[] = []
    for (const [i, g] of filas.entries()) {
      if (!g.bolsaId || !g.tipoGastoId || !g.formaPagoId) throw new ErrorGastos(`Gasto ${i + 1}: falta la bolsa, el tipo de gasto o la forma de pago`)
      try {
        const gasto = await crearGastoEnTransaccion(leerGasto(g, caso, operacionId, asociado), Number(usuarioId), transaction)
        await vincular(casoId, TIPOS_VINCULO.GASTO, gasto.id, usuarioId, transaction)
        lista.push({ id: gasto.id, codigo: gasto.codigo })
      } catch (error) {
        if (error instanceof ErrorGastos && filas.length > 1) throw new ErrorGastos(`Gasto ${i + 1}: ${error.message}`, error.status)
        throw error
      }
    }
    const codigos = lista.map(g => g.codigo).join(', ')
    return {
      comentario: `${nombreDe(ctx, usuarioId)} creó ${lista.length === 1 ? 'el gasto' : `${lista.length} gastos:`} ${codigos}${asociado ? ` del trámite #${asociado}` : ''}.`,
      resultado: lista
    }
  })
  void notificarGastosCreados(creados.map(g => g.id))
  return { creados }
}

// Solicitar anticipo: valor, concepto, fecha y referencia de la consignación; el locatario es quien
// consigna. Necesita el cliente empresarial de la línea
export const crearAnticipoCaso = async (ctx: Contexto, usuarioId: string, codigo: string, cuerpo: Record<string, unknown>) => {
  exigirOperativa(ctx)
  const { caso } = await casoParaCrear(ctx, codigo)
  exigirAcceso(ctx, caso, 'gestion')
  const linea = await datosDeLinea()
  const operacionId = exigirOperacion(linea.operacionId)
  if (!linea.clienteEmpresarialId) throw new ErrorGastos('La línea no tiene cliente empresarial: el Administrador debe elegirlo en Administración')
  const contacto = contactoLocatario(caso)

  return conGestion(ctx, codigo, async (transaction, casoId) => {
    const anticipo = await crearAnticipo({
      tipo: TIPOS_ANTICIPO.INMUEBLE,
      cliente: {
        tipoIdentificacion: caso.tipoDocumento,
        identificacion: caso.documento.replace(/[^0-9A-Za-z]/g, ''),
        nombre: caso.locatario,
        telefono: texto(cuerpo.telefono) || contacto?.telefono || '',
        direccion: texto(cuerpo.direccion),
        correo: contacto?.correo || null
      },
      clienteEmpresarialId: linea.clienteEmpresarialId!,
      operacionId,
      bolsaId: Number(cuerpo.bolsaId),
      concepto: texto(cuerpo.concepto).slice(0, 500),
      matriculaInmobiliaria: caso.matricula || null,
      valorConsignado: Number(String(cuerpo.valorConsignado ?? '').replace(/[^\d.]/g, '')),
      fechaConsignacion: texto(cuerpo.fechaConsignacion),
      referenciaPago: texto(cuerpo.referenciaPago).slice(0, 100) || null,
      observacion: texto(cuerpo.observacion).slice(0, 1000) || null
    }, [], Number(usuarioId), transaction)
    await vincular(casoId, TIPOS_VINCULO.ANTICIPO, anticipo.id, usuarioId, transaction)
    return { comentario: `${nombreDe(ctx, usuarioId)} solicitó el anticipo ${anticipo.codigo}.`, resultado: { id: anticipo.id, codigo: anticipo.codigo } }
  })
}

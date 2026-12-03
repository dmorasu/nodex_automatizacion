import { Op, type Transaction } from 'sequelize'
import { db } from '../../config/db'
import Usuarios from '../../models/usuarios'
import Roles from '../../models/gastos/roles'
import UsuarioRoles from '../../models/gastos/usuarioRoles'
import Operaciones from '../../models/operaciones'
import ClientesEmpresariales from '../../models/gastos/clientesEmpresariales'
import ActivosLineas from '../../models/activos/lineas'
import ActivosPerfilesLinea from '../../models/activos/perfilesLinea'
import ActivosMovimientosEquipo from '../../models/activos/movimientosEquipo'
import ActivosAuditoria from '../../models/activos/auditoria'
import { ErrorGastos } from '../gastos/errores'
import { correoIgual, hashcontrasena } from '../../utils/auth'
import { desbloquearCuenta, minutosBloqueoCuenta } from '../../utils/intentosLogin'
import { ROLES, ROLES_GESTION_ACTIVOS, ROLES_TRAMITES } from '../gastos/constantes'
import { EQUIPOS_POR_LINEA, ESTADOS_LINEA, LISTA_PERFILES_LINEA } from './constantes'
import { hoyEnColombia } from './fechas'

// =====================================
// ADMINISTRACIÓN DE GESTIÓN DE ACTIVOS: líneas, perfiles por línea y perfiles generales
// =====================================

type Quien = { usuarioId: number, ip?: string | null }

const auditar = (quien: Quien, accion: string, entidad: string, entidadId: string | number | null, detalle: Record<string, unknown>, transaction?: Transaction) =>
  ActivosAuditoria.create({ usuarioId: quien.usuarioId, accion, entidad, entidadId: entidadId === null ? null : String(entidadId), detalle, ip: quien.ip ?? null }, { transaction })

// ── Sesión ──

// Lo que necesita la app al entrar: perfiles generales, líneas que ve (con su perfil en cada una)
// y a qué otras apps de Nodex puede saltar
export const datosDeSesion = async (usuario: Usuarios, rolesAsignados: string[], perfiles: ActivosPerfilesLinea[], esGeneral: boolean) => {
  const lineas = await ActivosLineas.findAll({
    where: { estado: { [Op.ne]: ESTADOS_LINEA.INACTIVA } },
    attributes: ['id', 'codigo', 'nombre', 'icono', 'color', 'flujo', 'estado', 'orden'],
    order: [['orden', 'ASC'], ['nombre', 'ASC']]
  })
  const perfilesPorLinea = new Map<number, string[]>()
  for (const p of perfiles) perfilesPorLinea.set(p.lineaId, [...(perfilesPorLinea.get(p.lineaId) ?? []), p.perfil])

  return {
    id: usuario.id,
    nombreUsuario: usuario.nombreUsuario,
    correoUsuario: usuario.correoUsuario,
    roles: rolesAsignados.filter(r => ROLES_GESTION_ACTIVOS.includes(r)),
    lineas: lineas
      // Los perfiles generales ven todas las líneas; los demás, solo las suyas
      .filter(l => esGeneral || perfilesPorLinea.has(l.id))
      .map(l => ({ ...l.toJSON(), perfiles: perfilesPorLinea.get(l.id) ?? [] })),
    // Nodex Gastos abre para cualquier usuario con sesión (Mis gastos); Trámites exige un perfil suyo
    accesos: {
      tramites: rolesAsignados.some(r => ROLES_TRAMITES.includes(r)),
      gastos: true
    }
  }
}

// ── Líneas ──

export const listarLineas = async () => {
  const lineas = await ActivosLineas.findAll({
    include: [
      { model: Operaciones, attributes: ['id', 'nombreOperacion'] },
      { model: ClientesEmpresariales, attributes: ['id', 'nombre'] }
    ],
    order: [['orden', 'ASC'], ['nombre', 'ASC']]
  })
  const conteos = await ActivosPerfilesLinea.findAll({
    where: { activo: true },
    attributes: ['lineaId', [db.fn('COUNT', db.col('id')), 'total']],
    group: ['lineaId'],
    raw: true
  }) as unknown as { lineaId: number, total: string }[]
  const totalDe = new Map(conteos.map(c => [c.lineaId, Number(c.total)]))
  return lineas.map(l => ({ ...l.toJSON(), totalPerfiles: totalDe.get(l.id) ?? 0 }))
}

export type DatosLinea = {
  codigo?: string, nombre?: string, icono?: string | null, color?: string | null, flujo?: string | null, estado?: string,
  orden?: number, operacionId?: number | null, clienteEmpresarialId?: number | null
}

const validarReferencias = async (datos: DatosLinea) => {
  if (datos.operacionId && !(await Operaciones.findByPk(datos.operacionId))) throw new ErrorGastos('La operación no existe')
  if (datos.clienteEmpresarialId && !(await ClientesEmpresariales.findByPk(datos.clienteEmpresarialId))) throw new ErrorGastos('El cliente empresarial no existe')
}

// Solo el Administrador (lo revisa la ruta)
export const crearLinea = async (datos: DatosLinea, quien: Quien) => {
  const codigo = String(datos.codigo).trim().toUpperCase()
  if (await ActivosLineas.findOne({ where: { codigo } })) throw new ErrorGastos(`Ya existe una línea con el código ${codigo}`, 409)
  await validarReferencias(datos)
  return db.transaction(async transaction => {
    const linea = await ActivosLineas.create({ ...datos, codigo, estado: datos.estado ?? ESTADOS_LINEA.PROXIMAMENTE }, { transaction })
    await auditar(quien, 'crear', 'linea', linea.id, { ...datos, codigo }, transaction)
    return linea
  })
}

// El código no cambia (las reglas de cada línea dependen de él). El estado solo lo cambia el Administrador
export const actualizarLinea = async (id: number, datos: DatosLinea, quien: Quien, puedeCambiarEstado: boolean) => {
  const linea = await ActivosLineas.findByPk(id)
  if (!linea) throw new ErrorGastos('La línea no existe', 404)
  const { codigo: _codigo, ...cambios } = datos
  if (cambios.estado !== undefined && cambios.estado !== linea.estado && !puedeCambiarEstado) {
    throw new ErrorGastos('Solo el Administrador Gestión Activos puede activar o desactivar líneas', 403)
  }
  await validarReferencias(cambios)
  const antes = linea.toJSON()
  return db.transaction(async transaction => {
    await linea.update(cambios, { transaction })
    const cambiados = Object.fromEntries(Object.entries(cambios).filter(([k, v]) => (antes as Record<string, unknown>)[k] !== v).map(([k, v]) => [k, { antes: (antes as Record<string, unknown>)[k], despues: v }]))
    if (Object.keys(cambiados).length) await auditar(quien, 'editar', 'linea', linea.id, cambiados, transaction)
    return linea
  })
}

// ── Perfiles por línea ──

export const perfilesDeLinea = async (lineaId: number) => {
  const linea = await ActivosLineas.findByPk(lineaId, { attributes: ['id', 'codigo', 'nombre', 'estado'] })
  if (!linea) throw new ErrorGastos('La línea no existe', 404)
  const perfiles = await ActivosPerfilesLinea.findAll({
    where: { lineaId, activo: true },
    attributes: ['id', 'usuarioId', 'perfil', 'equipo', 'cargo', 'ordenReparto', 'updatedAt'],
    include: [{ model: Usuarios, as: 'usuario', attributes: ['id', 'nombreUsuario', 'correoUsuario'] }],
    order: [['perfil', 'ASC'], [{ model: Usuarios, as: 'usuario' }, 'nombreUsuario', 'ASC']]
  })
  // Equipos fijos de la línea (null = texto libre)
  return { linea, perfiles, equipos: EQUIPOS_POR_LINEA[linea.codigo] ?? null }
}

export type PerfilEnviado = { usuarioId: number, perfil: string, equipo?: string | null, cargo?: string | null, ordenReparto?: number | null }

// Reemplaza los perfiles de la línea: lo que no viene se desactiva (no se borra: queda quién y
// cuándo). Cada cambio de equipo queda en activos_movimientos_equipo
export const guardarPerfilesDeLinea = async (lineaId: number, enviados: PerfilEnviado[], quien: Quien) => {
  const linea = await ActivosLineas.findByPk(lineaId)
  if (!linea) throw new ErrorGastos('La línea no existe', 404)

  const limpios = enviados.map(p => ({
    usuarioId: Number(p.usuarioId),
    perfil: String(p.perfil),
    equipo: p.equipo?.trim() || null,
    cargo: p.cargo?.trim() || null,
    ordenReparto: p.ordenReparto === null || p.ordenReparto === undefined || String(p.ordenReparto) === '' ? null : Number(p.ordenReparto)
  }))
  if (limpios.some(p => !LISTA_PERFILES_LINEA.includes(p.perfil))) throw new ErrorGastos('Perfil no válido')
  const equiposFijos = EQUIPOS_POR_LINEA[linea.codigo]
  if (equiposFijos && limpios.some(p => p.equipo && !equiposFijos[p.equipo])) {
    throw new ErrorGastos(`Equipo no válido. En esta línea: ${Object.values(equiposFijos).join(', ')}`)
  }
  const claves = limpios.map(p => `${p.usuarioId}|${p.perfil}`)
  if (new Set(claves).size !== claves.length) throw new ErrorGastos('Un usuario aparece dos veces con el mismo perfil')
  const idsUsuarios = [...new Set(limpios.map(p => p.usuarioId))]
  const existentesUsuarios = await Usuarios.count({ where: { id: { [Op.in]: idsUsuarios } } })
  if (existentesUsuarios !== idsUsuarios.length) throw new ErrorGastos('Uno o más usuarios no existen')

  return db.transaction(async transaction => {
    const actuales = await ActivosPerfilesLinea.findAll({ where: { lineaId }, transaction, lock: transaction.LOCK.UPDATE })
    const equipoAntes = equiposPorUsuario(actuales.filter(p => p.activo))
    const agregados: string[] = [], quitados: string[] = [], cambiados: string[] = []

    for (const p of limpios) {
      const fila = actuales.find(a => a.usuarioId === p.usuarioId && a.perfil === p.perfil)
      if (!fila) {
        await ActivosPerfilesLinea.create({ lineaId, ...p, activo: true, asignadoPor: quien.usuarioId }, { transaction })
        agregados.push(`${p.usuarioId}:${p.perfil}`)
      } else if (!fila.activo || fila.equipo !== p.equipo || fila.cargo !== p.cargo || fila.ordenReparto !== p.ordenReparto) {
        ;(fila.activo ? cambiados : agregados).push(`${p.usuarioId}:${p.perfil}`)
        await fila.update({ activo: true, equipo: p.equipo, cargo: p.cargo, ordenReparto: p.ordenReparto, asignadoPor: quien.usuarioId }, { transaction })
      }
    }
    for (const fila of actuales.filter(a => a.activo && !claves.includes(`${a.usuarioId}|${a.perfil}`))) {
      await fila.update({ activo: false, asignadoPor: quien.usuarioId }, { transaction })
      quitados.push(`${fila.usuarioId}:${fila.perfil}`)
    }

    // Movimientos de equipo: quien sale de un equipo (RETIRAR) y quien entra (AGREGAR)
    const equipoDespues = equiposPorUsuario(limpios)
    const fecha = hoyEnColombia()
    const movimientos: Record<string, unknown>[] = []
    for (const usuarioId of new Set([...equipoAntes.keys(), ...equipoDespues.keys()])) {
      const antes = equipoAntes.get(usuarioId) ?? new Set<string>()
      const despues = equipoDespues.get(usuarioId) ?? new Set<string>()
      for (const equipo of antes) if (!despues.has(equipo)) movimientos.push({ lineaId, usuarioId, equipo, accion: 'RETIRAR', fecha, porId: quien.usuarioId })
      for (const equipo of despues) if (!antes.has(equipo)) movimientos.push({ lineaId, usuarioId, equipo, accion: 'AGREGAR', fecha, porId: quien.usuarioId })
    }
    if (movimientos.length) await ActivosMovimientosEquipo.bulkCreate(movimientos, { transaction })

    if (agregados.length || quitados.length || cambiados.length) {
      await auditar(quien, 'configurar', 'perfiles_linea', lineaId, { agregados, quitados, cambiados }, transaction)
    }
    return { agregados: agregados.length, quitados: quitados.length, cambiados: cambiados.length }
  })
}

const equiposPorUsuario = (filas: { usuarioId: number, equipo: string | null }[]) => {
  const mapa = new Map<number, Set<string>>()
  for (const f of filas) if (f.equipo) mapa.set(f.usuarioId, new Set([...(mapa.get(f.usuarioId) ?? []), f.equipo]))
  return mapa
}

// ── Usuarios y perfiles generales ──

// Para elegir a quién dar perfiles: primero los que tienen Gestión de activos en Trámites
export const listarUsuarios = async () => {
  const usuarios = await Usuarios.findAll({
    attributes: ['id', 'nombreUsuario', 'correoUsuario', 'area'],
    include: [{ model: Roles, attributes: ['codigo'], where: { activo: true }, required: false, through: { attributes: [] } }],
    order: [['nombreUsuario', 'ASC']]
  })
  return usuarios
    .map(u => {
      const codigos = (u.roles ?? []).map(r => r.codigo)
      return {
        id: u.id,
        nombreUsuario: u.nombreUsuario,
        correoUsuario: u.correoUsuario,
        area: u.area ?? null,
        gestionActivosTramites: codigos.includes(ROLES.GESTION_ACTIVOS),
        perfilesGenerales: codigos.filter(c => ROLES_GESTION_ACTIVOS.includes(c))
      }
    })
    .sort((a, b) => Number(b.gestionActivosTramites) - Number(a.gestionActivosTramites) || a.nombreUsuario.localeCompare(b.nombreUsuario, 'es'))
}

// Reemplaza solo los perfiles generales de Gestión de Activos del usuario (los de Trámites y Gastos no se tocan)
export const guardarPerfilesGenerales = async (usuarioId: number, codigos: string[], quien: Quien) => {
  const pedidos = [...new Set(codigos)]
  if (pedidos.some(c => !ROLES_GESTION_ACTIVOS.includes(c))) throw new ErrorGastos('Solo puede enviar perfiles de Gestión de Activos')
  const usuario = await Usuarios.findByPk(usuarioId, { attributes: ['id'] })
  if (!usuario) throw new ErrorGastos('Usuario no encontrado', 404)

  const roles = await Roles.findAll({ where: { codigo: { [Op.in]: ROLES_GESTION_ACTIVOS } }, attributes: ['id', 'codigo', 'activo'] })
  const idsDelModulo = roles.map(r => r.id)
  const antes = (await UsuarioRoles.findAll({ where: { usuarioId, rolId: { [Op.in]: idsDelModulo } } }))
    .map(ur => roles.find(r => r.id === ur.rolId)!.codigo)

  // Evita quedarse sin acceso a la administración por error
  if (usuarioId === quien.usuarioId && antes.includes(ROLES.ADMIN_GESTION_ACTIVOS) && !pedidos.includes(ROLES.ADMIN_GESTION_ACTIVOS)) {
    throw new ErrorGastos('No puede quitarse su propio perfil de administrador')
  }
  const nuevos = roles.filter(r => r.activo && pedidos.includes(r.codigo))
  if (nuevos.length !== pedidos.length) throw new ErrorGastos('Uno o más perfiles no existen')

  await db.transaction(async transaction => {
    await UsuarioRoles.destroy({ where: { usuarioId, rolId: { [Op.in]: idsDelModulo } }, transaction })
    if (nuevos.length) await UsuarioRoles.bulkCreate(nuevos.map(r => ({ usuarioId, rolId: r.id })), { transaction })
    await auditar(quien, 'configurar', 'perfiles_generales', usuarioId, { antes, despues: pedidos }, transaction)
  })
}

export const catalogosAdministracion = async () => {
  const [operaciones, clientesEmpresariales] = await Promise.all([
    Operaciones.findAll({ attributes: ['id', 'nombreOperacion'], order: [['nombreOperacion', 'ASC']] }),
    ClientesEmpresariales.findAll({ where: { activo: true }, attributes: ['id', 'nombre'], order: [['nombre', 'ASC']] })
  ])
  return { operaciones, clientesEmpresariales, perfiles: LISTA_PERFILES_LINEA, estados: Object.values(ESTADOS_LINEA) }
}

// ── Usuarios del módulo (pedido del usuario, 2026-12-03) ──
// Gestión de Activos crea sus propios usuarios (p. ej. los del banco) sin pasar por Trámites o Gastos.
// Solo edita y cambia la contraseña de quien no tiene perfiles en Trámites ni en Gastos: si los tiene,
// se modifica allá (así nadie entra a otra app con la cuenta de otro). A los Administradores y
// Coordinadores Gestión Activos solo los modifica el Administrador.

type DatosUsuario = { nombreUsuario: string, correoUsuario: string }

// Usuarios con un perfil activo en alguna línea o un perfil general, con sus perfiles y si se pueden editar aquí
export const listarUsuariosModulo = async () => {
  const perfiles = await ActivosPerfilesLinea.findAll({
    where: { activo: true },
    attributes: ['usuarioId', 'perfil', 'equipo'],
    include: [{ model: ActivosLineas, attributes: ['id', 'nombre', 'estado'] }]
  })
  const rolesGenerales = await Roles.findAll({ where: { codigo: { [Op.in]: ROLES_GESTION_ACTIVOS } }, attributes: ['id'] })
  const conGenerales = await UsuarioRoles.findAll({ where: { rolId: { [Op.in]: rolesGenerales.map(r => r.id) } }, attributes: ['usuarioId'] })
  const ids = [...new Set([...perfiles.map(p => p.usuarioId), ...conGenerales.map(u => u.usuarioId)])]
  if (!ids.length) return []
  const usuarios = await Usuarios.findAll({
    where: { id: { [Op.in]: ids } },
    attributes: ['id', 'nombreUsuario', 'correoUsuario'],
    include: [{ model: Roles, attributes: ['codigo'], where: { activo: true }, required: false, through: { attributes: [] } }],
    order: [['nombreUsuario', 'ASC']]
  })
  return usuarios.map(u => {
    const codigos = (u.roles ?? []).map(r => r.codigo)
    return {
      id: u.id,
      nombreUsuario: u.nombreUsuario,
      correoUsuario: u.correoUsuario,
      perfilesGenerales: codigos.filter(c => ROLES_GESTION_ACTIVOS.includes(c)),
      // Tiene perfiles de Trámites o Gastos: sus datos y su contraseña se cambian allá
      otrasApps: codigos.some(c => !ROLES_GESTION_ACTIVOS.includes(c)),
      lineas: perfiles.filter(p => p.usuarioId === u.id).map(p => ({ lineaId: p.linea.id, linea: p.linea.nombre, inactiva: p.linea.estado === ESTADOS_LINEA.INACTIVA, perfil: p.perfil, equipo: p.equipo })),
      minutosBloqueo: minutosBloqueoCuenta(u.correoUsuario)
    }
  })
}

const verificarPuedeModificar = async (usuarioId: number, esAdmin: boolean) => {
  const usuario = await Usuarios.findByPk(usuarioId, {
    include: [{ model: Roles, attributes: ['codigo'], where: { activo: true }, required: false, through: { attributes: [] } }]
  })
  if (!usuario) throw new ErrorGastos('Usuario no encontrado', 404)
  const codigos = (usuario.roles ?? []).map(r => r.codigo)
  if (codigos.some(c => !ROLES_GESTION_ACTIVOS.includes(c))) {
    throw new ErrorGastos('Este usuario tiene perfiles en Trámites o Gastos: sus datos y su contraseña se cambian en esas apps', 403)
  }
  if (!esAdmin && codigos.length) throw new ErrorGastos('Solo el Administrador Gestión Activos puede modificar a este usuario', 403)
  return usuario
}

// Crea el usuario con su primer perfil en una línea (sin perfil no podría entrar a la app)
export const crearUsuarioActivos = async (datos: DatosUsuario & { contrasena: string, lineaId: number, perfil: string, equipo?: string | null }, quien: Quien) => {
  const correo = datos.correoUsuario.trim().toLowerCase()
  if (await Usuarios.findOne({ where: correoIgual(correo) })) {
    throw new ErrorGastos(`Ya existe un usuario con el correo ${correo}. Si ya está en Nodex, asígnele el perfil en «Perfiles por línea»`, 409)
  }
  const linea = await ActivosLineas.findByPk(datos.lineaId)
  if (!linea) throw new ErrorGastos('La línea no existe', 404)
  if (!LISTA_PERFILES_LINEA.includes(datos.perfil)) throw new ErrorGastos('Perfil no válido')
  const equipo = datos.equipo?.trim() || null
  const equiposFijos = EQUIPOS_POR_LINEA[linea.codigo]
  if (equipo && equiposFijos && !equiposFijos[equipo]) throw new ErrorGastos(`Equipo no válido. En esta línea: ${Object.values(equiposFijos).join(', ')}`)

  return db.transaction(async transaction => {
    const nuevo = await Usuarios.create({
      nombreUsuario: datos.nombreUsuario.trim(),
      correoUsuario: correo,
      contrasena: await hashcontrasena(datos.contrasena)
    }, { transaction })
    await ActivosPerfilesLinea.create({ lineaId: linea.id, usuarioId: nuevo.id, perfil: datos.perfil, equipo, activo: true, asignadoPor: quien.usuarioId }, { transaction })
    if (equipo) await ActivosMovimientosEquipo.create({ lineaId: linea.id, usuarioId: nuevo.id, equipo, accion: 'AGREGAR', fecha: hoyEnColombia(), porId: quien.usuarioId }, { transaction })
    await auditar(quien, 'crear', 'usuario', nuevo.id, { correo, linea: linea.codigo, perfil: datos.perfil, equipo }, transaction)
    return { id: nuevo.id }
  })
}

export const actualizarUsuarioActivos = async (usuarioId: number, datos: DatosUsuario, quien: Quien, esAdmin: boolean) => {
  const usuario = await verificarPuedeModificar(usuarioId, esAdmin)
  const correo = datos.correoUsuario.trim().toLowerCase()
  const repetido = await Usuarios.findOne({ where: { [Op.and]: [correoIgual(correo), { id: { [Op.ne]: usuarioId } }] } })
  if (repetido) throw new ErrorGastos(`Ya existe otro usuario con el correo ${correo}`, 409)
  const antes = { nombre: usuario.nombreUsuario, correo: usuario.correoUsuario }
  await usuario.update({ nombreUsuario: datos.nombreUsuario.trim(), correoUsuario: correo })
  await auditar(quien, 'editar', 'usuario', usuarioId, { antes, despues: { nombre: datos.nombreUsuario.trim(), correo } })
}

// Contraseña nueva: cierra sus sesiones abiertas y quita el bloqueo por intentos fallidos
export const restablecerContrasenaActivos = async (usuarioId: number, contrasena: string, quien: Quien, esAdmin: boolean) => {
  const usuario = await verificarPuedeModificar(usuarioId, esAdmin)
  await usuario.update({ contrasena: await hashcontrasena(contrasena), versionSesion: usuario.versionSesion + 1 })
  desbloquearCuenta(usuario.correoUsuario)
  await auditar(quien, 'restablecer_contrasena', 'usuario', usuarioId, {})
  return usuario.nombreUsuario
}

// Quitar el bloqueo no cambia nada del usuario: se permite con cualquiera del módulo
export const desbloquearUsuarioActivos = async (usuarioId: number) => {
  const usuario = await Usuarios.findByPk(usuarioId, { attributes: ['id', 'nombreUsuario', 'correoUsuario'] })
  if (!usuario) throw new ErrorGastos('Usuario no encontrado', 404)
  desbloquearCuenta(usuario.correoUsuario)
  return usuario.nombreUsuario
}

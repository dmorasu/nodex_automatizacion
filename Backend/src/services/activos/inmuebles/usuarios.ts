import type { Transaction } from 'sequelize'
import Usuarios from '../../../models/usuarios'
import ActivosPerfilesLinea from '../../../models/activos/perfilesLinea'
import type { Grupo, Horario, Rol, Usuario } from './lib/dominio/tipos'
import { lineaInmuebles } from './actividades'

// =====================================
// USUARIOS DE LAS REGLAS DE INMUEBLES
// Las reglas (reparto, firmas de los correos, carga, pronóstico) reciben una lista de personas con un
// rol, un equipo, un cargo y su orden en el reparto. En Nodex eso sale de activos_perfiles_linea.
// El id de las reglas es el id de Usuarios como texto ('15'); 'sistema' y 'portal' son de las reglas.
// =====================================

// Una persona puede tener dos perfiles en la línea (ej: Analista y Abogado); las reglas manejan uno.
// Gana el de más alcance; el equipo y el cargo salen de su perfil de trabajo (no del de Coordinador)
const PRECEDENCIA: Rol[] = ['COORDINADOR', 'ABOGADO', 'ANALISTA', 'BANCO']

export const idDeRegla = (usuarioId: number | null | undefined) => (usuarioId ? String(usuarioId) : null)
// '15' → 15; 'sistema', 'portal' o vacío → null
export const idDeNodex = (id: string | null | undefined) => (id && /^\d+$/.test(id) ? Number(id) : null)

export const usuariosInmuebles = async (transaction?: Transaction): Promise<Usuario[]> => {
  const linea = await lineaInmuebles(transaction)
  const perfiles = await ActivosPerfilesLinea.findAll({
    where: { lineaId: linea.id, activo: true },
    include: [{ model: Usuarios, as: 'usuario', attributes: ['id', 'nombreUsuario', 'correoUsuario'] }],
    transaction
  })

  const porUsuario = new Map<number, ActivosPerfilesLinea[]>()
  for (const p of perfiles) porUsuario.set(p.usuarioId, [...(porUsuario.get(p.usuarioId) ?? []), p])

  return [...porUsuario.values()].map(suyos => {
    const ordenados = [...suyos].sort((a, b) => PRECEDENCIA.indexOf(a.perfil as Rol) - PRECEDENCIA.indexOf(b.perfil as Rol))
    const rol = ordenados[0].perfil as Rol
    // Perfil de trabajo: el primero que no sea Coordinador (si solo coordina, el mismo)
    const trabajo = ordenados.find(p => p.perfil !== 'COORDINADOR') ?? ordenados[0]
    const usuario = trabajo.usuario
    return {
      id: String(usuario.id),
      nombre: usuario.nombreUsuario,
      correo: usuario.correoUsuario,
      rol,
      grupo: (trabajo.equipo as Grupo) ?? undefined,
      cargo: trabajo.cargo ?? '',
      activo: true,
      ordenReparto: trabajo.ordenReparto ?? undefined,
      horario: (trabajo.horario as unknown as Horario) ?? undefined
    }
  })
}

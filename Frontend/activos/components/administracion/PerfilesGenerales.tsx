"use client"

import { useState, useTransition } from "react"
import { toast } from "react-toastify"
import { Plus, X } from "lucide-react"
import { guardarPerfilesGenerales } from "@/actions/administracion"
import { ADMIN, COORDINADOR_GENERAL, NOMBRES_PERFIL_GENERAL } from "@/src/auth/permisos"
import type { Usuario } from "@/src/schemas"
import SelectBuscable from "@/components/ui/SelectBuscable"
import { claseBotonSecundario, claseInput, claseLabel } from "@/components/ui/estilos"

const PERFILES = [ADMIN, COORDINADOR_GENERAL]

// Administrador y Coordinador Gestión Activos. Solo los da el Administrador (lo revisa el servidor)
export default function PerfilesGenerales({ usuarios, usuarioActualId }: { usuarios: Usuario[], usuarioActualId: number }) {
  const [nuevoUsuario, setNuevoUsuario] = useState("")
  const [nuevoPerfil, setNuevoPerfil] = useState(COORDINADOR_GENERAL)
  const [guardando, iniciar] = useTransition()

  const conPerfil = usuarios
    .filter(u => u.perfilesGenerales.length > 0)
    .sort((a, b) => a.nombreUsuario.localeCompare(b.nombreUsuario, "es"))

  const guardar = (usuario: Usuario, roles: string[], mensaje: string) => iniciar(async () => {
    const resultado = await guardarPerfilesGenerales(usuario.id, roles)
    if (!resultado.ok) return resultado.errores.forEach(e => toast.error(e))
    toast.success(mensaje)
    setNuevoUsuario("")
  })

  const agregar = () => {
    const usuario = usuarios.find(u => String(u.id) === nuevoUsuario)
    if (!usuario) return toast.error("Elija un usuario")
    if (usuario.perfilesGenerales.includes(nuevoPerfil)) return toast.error(`${usuario.nombreUsuario} ya tiene ese perfil`)
    guardar(usuario, [...usuario.perfilesGenerales, nuevoPerfil], "Perfil asignado")
  }

  return (
    <div className="space-y-5">

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="min-w-[16rem] flex-1">
          <label htmlFor="usuarioGeneral" className={claseLabel}>Usuario</label>
          <SelectBuscable id="usuarioGeneral" value={nuevoUsuario} onChange={e => setNuevoUsuario(e.target.value)} className={claseInput}>
            <option value="">Buscar usuario</option>
            {usuarios.map(u => <option key={u.id} value={u.id}>{u.nombreUsuario} · {u.correoUsuario}</option>)}
          </SelectBuscable>
        </div>
        <div className="w-64">
          <label htmlFor="perfilGeneral" className={claseLabel}>Perfil</label>
          <select id="perfilGeneral" value={nuevoPerfil} onChange={e => setNuevoPerfil(e.target.value)} className={claseInput}>
            {PERFILES.map(p => <option key={p} value={p}>{NOMBRES_PERFIL_GENERAL[p]}</option>)}
          </select>
        </div>
        <button type="button" onClick={agregar} disabled={guardando} className={claseBotonSecundario}>
          <Plus size={15} />
          Asignar
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Usuario</th>
              <th className="px-4 py-3">Perfiles generales</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {conPerfil.map(usuario => (
              <tr key={usuario.id}>
                <td className="px-4 py-3">
                  <p className="font-semibold text-slate-700">{usuario.nombreUsuario}</p>
                  <p className="text-[10px] text-slate-400">{usuario.correoUsuario}</p>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1.5">
                    {usuario.perfilesGenerales.map(perfil => {
                      // Nadie se quita a sí mismo el perfil de Administrador (el servidor también lo impide)
                      const fijo = usuario.id === usuarioActualId && perfil === ADMIN
                      return (
                        <span key={perfil} className="inline-flex items-center gap-1 rounded-full border border-rose-100 bg-rose-50 py-0.5 pl-2 pr-1 text-[10px] font-semibold text-rose-700">
                          {NOMBRES_PERFIL_GENERAL[perfil] ?? perfil}
                          {!fijo && (
                            <button
                              type="button"
                              disabled={guardando}
                              onClick={() => guardar(usuario, usuario.perfilesGenerales.filter(p => p !== perfil), "Perfil quitado")}
                              className="rounded-full p-0.5 text-rose-400 hover:bg-rose-100 hover:text-rose-700"
                              aria-label={`Quitar ${NOMBRES_PERFIL_GENERAL[perfil]} a ${usuario.nombreUsuario}`}
                            >
                              <X size={11} />
                            </button>
                          )}
                        </span>
                      )
                    })}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

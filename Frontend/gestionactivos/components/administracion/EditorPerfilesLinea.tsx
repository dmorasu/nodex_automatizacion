"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "react-toastify"
import { Plus, Save, Trash2 } from "lucide-react"
import { guardarPerfilesLinea } from "@/actions/administracion"
import { NOMBRES_ESTADO_LINEA, NOMBRES_PERFIL_LINEA } from "@/src/auth/permisos"
import { PERFILES_LINEA, type Linea, type PerfilLinea, type PerfilesLinea, type Usuario } from "@/src/schemas"
import SelectBuscable from "@/components/ui/SelectBuscable"
import { claseBotonPrimario, claseBotonSecundario, claseInput, claseLabel } from "@/components/ui/estilos"

type Fila = { usuarioId: number, nombre: string, correo: string, perfil: PerfilLinea, equipo: string, cargo: string, ordenReparto: string }

const filaDe = (p: PerfilesLinea["perfiles"][number]): Fila => ({
  usuarioId: p.usuarioId,
  nombre: p.usuario.nombreUsuario,
  correo: p.usuario.correoUsuario,
  perfil: p.perfil,
  equipo: p.equipo ?? "",
  cargo: p.cargo ?? "",
  ordenReparto: p.ordenReparto === null ? "" : String(p.ordenReparto)
})

const clave = (f: Pick<Fila, "usuarioId" | "perfil">) => `${f.usuarioId}|${f.perfil}`
const ordenar = (filas: Fila[]) => [...filas].sort((a, b) =>
  PERFILES_LINEA.indexOf(a.perfil) - PERFILES_LINEA.indexOf(b.perfil) || a.nombre.localeCompare(b.nombre, "es"))
const huella = (filas: Fila[]) => JSON.stringify(ordenar(filas).map(f => [f.usuarioId, f.perfil, f.equipo.trim(), f.cargo.trim(), f.ordenReparto]))

type Props = { lineas: Linea[], datos: PerfilesLinea, usuarios: Usuario[] }

// Usuario × perfil en la línea, con equipo y orden en el reparto. Se edita en pantalla y se guarda
// todo junto: lo que se quita queda desactivado en el servidor (con quién y cuándo)
export default function EditorPerfilesLinea({ lineas, datos, usuarios }: Props) {
  const router = useRouter()
  const [guardadas, setGuardadas] = useState(() => datos.perfiles.map(filaDe))
  const [filas, setFilas] = useState(guardadas)
  const [nuevoUsuario, setNuevoUsuario] = useState("")
  const [nuevoPerfil, setNuevoPerfil] = useState<PerfilLinea>("ANALISTA")
  const [guardando, iniciar] = useTransition()

  const cambios = huella(filas) !== huella(guardadas)
  const equipos = useMemo(() => [...new Set(filas.map(f => f.equipo.trim()).filter(Boolean))].sort(), [filas])
  // Primero los que tienen Gestión de activos en Trámites (el backend ya los manda así)
  const conGestion = usuarios.filter(u => u.gestionActivosTramites)
  const otros = usuarios.filter(u => !u.gestionActivosTramites)

  const agregar = () => {
    const usuario = usuarios.find(u => String(u.id) === nuevoUsuario)
    if (!usuario) return toast.error("Elija un usuario")
    if (filas.some(f => clave(f) === clave({ usuarioId: usuario.id, perfil: nuevoPerfil }))) {
      return toast.error(`${usuario.nombreUsuario} ya tiene ese perfil en la línea`)
    }
    setFilas(ordenar([...filas, { usuarioId: usuario.id, nombre: usuario.nombreUsuario, correo: usuario.correoUsuario, perfil: nuevoPerfil, equipo: "", cargo: "", ordenReparto: "" }]))
    setNuevoUsuario("")
  }

  const cambiar = (fila: Fila, campo: "equipo" | "cargo" | "ordenReparto", valor: string) =>
    setFilas(filas.map(f => (clave(f) === clave(fila) ? { ...f, [campo]: valor } : f)))

  const guardar = () => iniciar(async () => {
    const resultado = await guardarPerfilesLinea(datos.linea.id, filas.map(f => ({
      usuarioId: f.usuarioId,
      perfil: f.perfil,
      equipo: f.equipo.trim() || null,
      cargo: f.cargo.trim() || null,
      ordenReparto: f.ordenReparto ? Number(f.ordenReparto) : null
    })))
    if (!resultado.ok) return resultado.errores.forEach(e => toast.error(e))
    setGuardadas(filas)
    toast.success("Perfiles guardados")
  })

  return (
    <div className="space-y-5">

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-80">
          <label htmlFor="linea" className={claseLabel}>Línea</label>
          <select
            id="linea"
            value={datos.linea.id}
            onChange={e => {
              if (cambios && !window.confirm("Hay cambios sin guardar. ¿Cambiar de línea y descartarlos?")) return
              router.push(`/administracion?pestana=perfiles&linea=${e.target.value}`)
            }}
            className={claseInput}
          >
            {lineas.map(l => (
              <option key={l.id} value={l.id}>
                {l.nombre}{l.estado !== "ACTIVA" ? ` (${NOMBRES_ESTADO_LINEA[l.estado]})` : ""}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* AGREGAR */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="min-w-[16rem] flex-1">
          <label htmlFor="nuevoUsuario" className={claseLabel}>Usuario</label>
          <SelectBuscable id="nuevoUsuario" value={nuevoUsuario} onChange={e => setNuevoUsuario(e.target.value)} className={claseInput}>
            <option value="">Buscar usuario</option>
            {conGestion.length > 0 && (
              <optgroup label="Gestión de activos en Trámites">
                {conGestion.map(u => <option key={u.id} value={u.id}>{u.nombreUsuario} · {u.correoUsuario}</option>)}
              </optgroup>
            )}
            <optgroup label="Otros usuarios">
              {otros.map(u => <option key={u.id} value={u.id}>{u.nombreUsuario} · {u.correoUsuario}</option>)}
            </optgroup>
          </SelectBuscable>
        </div>
        <div className="w-44">
          <label htmlFor="nuevoPerfil" className={claseLabel}>Perfil</label>
          <select id="nuevoPerfil" value={nuevoPerfil} onChange={e => setNuevoPerfil(e.target.value as PerfilLinea)} className={claseInput}>
            {PERFILES_LINEA.map(p => <option key={p} value={p}>{NOMBRES_PERFIL_LINEA[p]}</option>)}
          </select>
        </div>
        <button type="button" onClick={agregar} className={claseBotonSecundario}>
          <Plus size={15} />
          Agregar
        </button>
      </div>

      {/* PERFILES DE LA LÍNEA */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Usuario</th>
              <th className="px-4 py-3">Perfil</th>
              <th className="px-4 py-3">Equipo</th>
              <th className="px-4 py-3">Cargo</th>
              <th className="px-4 py-3 w-36">Orden en el reparto</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filas.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400">Sin perfiles en esta línea</td></tr>
            )}
            {filas.map(fila => (
              <tr key={clave(fila)} className="hover:bg-slate-50/60">
                <td className="px-4 py-2.5">
                  <p className="font-semibold text-slate-700">{fila.nombre}</p>
                  <p className="text-[10px] text-slate-400">{fila.correo}</p>
                </td>
                <td className="px-4 py-2.5">
                  <span className="rounded-full border border-cyan-100 bg-cyan-50 px-2 py-0.5 text-[10px] font-semibold text-cyan-700">
                    {NOMBRES_PERFIL_LINEA[fila.perfil]}
                  </span>
                </td>
                <td className="px-4 py-2.5">
                  {/* Inmuebles tiene equipos fijos (las reglas dependen de ellos); otras líneas, texto libre */}
                  {datos.equipos ? (
                    <select
                      value={fila.equipo}
                      onChange={e => cambiar(fila, "equipo", e.target.value)}
                      aria-label={`Equipo de ${fila.nombre}`}
                      className={`${claseInput} h-9`}
                    >
                      <option value="">Sin equipo</option>
                      {Object.entries(datos.equipos).map(([codigo, nombre]) => <option key={codigo} value={codigo}>{nombre}</option>)}
                    </select>
                  ) : (
                    <input
                      value={fila.equipo}
                      onChange={e => cambiar(fila, "equipo", e.target.value)}
                      list="equipos-linea"
                      maxLength={50}
                      aria-label={`Equipo de ${fila.nombre}`}
                      className={`${claseInput} h-9`}
                    />
                  )}
                </td>
                <td className="px-4 py-2.5">
                  <input
                    value={fila.cargo}
                    onChange={e => cambiar(fila, "cargo", e.target.value)}
                    maxLength={100}
                    aria-label={`Cargo de ${fila.nombre}`}
                    className={`${claseInput} h-9`}
                  />
                </td>
                <td className="px-4 py-2.5">
                  <input
                    value={fila.ordenReparto}
                    onChange={e => cambiar(fila, "ordenReparto", e.target.value.replace(/\D/g, "").slice(0, 3))}
                    inputMode="numeric"
                    aria-label={`Orden en el reparto de ${fila.nombre}`}
                    className={`${claseInput} h-9`}
                  />
                </td>
                <td className="px-4 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => setFilas(filas.filter(f => clave(f) !== clave(fila)))}
                    className="rounded-md p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    aria-label={`Quitar ${fila.nombre} como ${NOMBRES_PERFIL_LINEA[fila.perfil]}`}
                  >
                    <Trash2 size={15} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <datalist id="equipos-linea">
          {equipos.map(e => <option key={e} value={e} />)}
        </datalist>
      </div>

      <div className="flex justify-end gap-2">
        {cambios && (
          <button type="button" onClick={() => setFilas(guardadas)} disabled={guardando} className={claseBotonSecundario}>
            Descartar cambios
          </button>
        )}
        <button type="button" onClick={guardar} disabled={!cambios || guardando} className={claseBotonPrimario}>
          <Save size={15} />
          {guardando ? "Guardando..." : "Guardar cambios"}
        </button>
      </div>
    </div>
  )
}

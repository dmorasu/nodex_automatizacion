"use client"

import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react"
import { useFormStatus } from "react-dom"
import { toast } from "react-toastify"
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react"
import { KeyRound, LockOpen, Pencil, Plus, Search, X } from "lucide-react"
import { cambiarContrasenaUsuario, desbloquearUsuario, guardarUsuario } from "@/actions/administracion"
import { conservarCampos } from "@/src/lib/formularios"
import { NOMBRES_PERFIL_GENERAL, NOMBRES_PERFIL_LINEA } from "@/src/auth/permisos"
import { PERFILES_LINEA, type Linea, type PerfilLinea, type Resultado, type UsuarioModulo } from "@/src/schemas"
import { claseBotonPrimario, claseBotonSecundario, claseInput, claseLabel } from "@/components/ui/estilos"

type Props = {
  usuarios: UsuarioModulo[]
  lineas: Linea[]
  equiposPorLinea: Record<string, Record<string, string>>
  esAdministrador: boolean
}

type Abierto = { tipo: "nuevo" } | { tipo: "editar", usuario: UsuarioModulo } | { tipo: "contrasena", usuario: UsuarioModulo } | null

// Usuarios de Gestión de Activos (pedido del usuario, 2026-12-03): se crean aquí con su perfil en una línea
// (p. ej. los del banco). Los perfiles se cambian en «Perfiles por línea». Quien tiene perfiles en Trámites o
// Gastos se modifica en esas apps, y a los perfiles generales solo los modifica el Administrador (lo revisa el servidor)
export default function UsuariosModulo({ usuarios, lineas, equiposPorLinea, esAdministrador }: Props) {
  const [abierto, setAbierto] = useState<Abierto>(null)
  const [buscar, setBuscar] = useState("")
  const [perfil, setPerfil] = useState("")
  const [desbloqueando, iniciar] = useTransition()

  const lista = useMemo(() => {
    const q = buscar.trim().toLowerCase()
    return usuarios.filter(u =>
      (!q || u.nombreUsuario.toLowerCase().includes(q) || u.correoUsuario.toLowerCase().includes(q)) &&
      (!perfil || u.lineas.some(l => l.perfil === perfil) || (perfil === "GENERAL" && u.perfilesGenerales.length > 0)))
  }, [usuarios, buscar, perfil])

  const editable = (u: UsuarioModulo) => !u.otrasApps && (esAdministrador || u.perfilesGenerales.length === 0)

  const desbloquear = (u: UsuarioModulo) => iniciar(async () => {
    const r = await desbloquearUsuario(u.id)
    if (!r.ok) return r.errores.forEach(e => toast.error(e))
    toast.success(`${u.nombreUsuario} desbloqueado`)
  })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-72 max-w-full">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={buscar} onChange={e => setBuscar(e.target.value)} placeholder="Buscar por nombre o correo" className={`${claseInput} pl-8`} aria-label="Buscar usuario" />
        </div>
        <select value={perfil} onChange={e => setPerfil(e.target.value)} className={`${claseInput} w-52`} aria-label="Perfil">
          <option value="">Todos los perfiles</option>
          {PERFILES_LINEA.map(p => <option key={p} value={p}>{NOMBRES_PERFIL_LINEA[p]}</option>)}
          <option value="GENERAL">Perfiles generales</option>
        </select>
        <span className="text-xs text-slate-400">{lista.length} de {usuarios.length}</span>
        <button type="button" onClick={() => setAbierto({ tipo: "nuevo" })} className={`${claseBotonPrimario} ml-auto`}>
          <Plus size={15} />
          Nuevo usuario
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Usuario</th>
              <th className="px-4 py-3">Perfiles</th>
              <th className="px-4 py-3 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lista.map(u => (
              <tr key={u.id} className="align-top">
                <td className="px-4 py-3">
                  <p className="font-semibold text-slate-700">{u.nombreUsuario}</p>
                  <p className="text-[10px] text-slate-400">{u.correoUsuario}</p>
                  {u.minutosBloqueo > 0 && <p className="mt-1 text-[10px] font-semibold text-red-600">Bloqueado {u.minutosBloqueo} min por intentos fallidos</p>}
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1.5">
                    {u.perfilesGenerales.map(p => (
                      <span key={p} className="rounded-full border border-cyan-100 bg-cyan-50 px-2 py-0.5 text-[10px] font-semibold text-cyan-700">{NOMBRES_PERFIL_GENERAL[p] ?? p}</span>
                    ))}
                    {u.lineas.map(l => (
                      <span key={`${l.lineaId}-${l.perfil}`} className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${l.perfil === "BANCO" ? "border-amber-100 bg-amber-50 text-amber-800" : "border-slate-200 bg-slate-50 text-slate-600"} ${l.inactiva ? "opacity-50" : ""}`}>
                        {NOMBRES_PERFIL_LINEA[l.perfil]} · {l.linea}{l.equipo ? ` · ${equiposPorLinea[lineas.find(x => x.id === l.lineaId)?.codigo ?? ""]?.[l.equipo] ?? l.equipo}` : ""}
                      </span>
                    ))}
                    {u.otrasApps && <span className="rounded-full border border-slate-200 px-2 py-0.5 text-[10px] text-slate-400">También en Trámites o Gastos</span>}
                  </div>
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  {u.minutosBloqueo > 0 && (
                    <button type="button" disabled={desbloqueando} onClick={() => desbloquear(u)} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 font-semibold text-red-600 hover:bg-red-50">
                      <LockOpen size={13} />
                      Desbloquear
                    </button>
                  )}
                  {editable(u) ? (
                    <>
                      <button type="button" onClick={() => setAbierto({ tipo: "editar", usuario: u })} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 font-semibold text-cyan-600 hover:bg-cyan-50">
                        <Pencil size={13} />
                        Editar
                      </button>
                      <button type="button" onClick={() => setAbierto({ tipo: "contrasena", usuario: u })} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 font-semibold text-cyan-600 hover:bg-cyan-50">
                        <KeyRound size={13} />
                        Contraseña
                      </button>
                    </>
                  ) : (
                    <span className="px-2 text-[10px] text-slate-400">{u.otrasApps ? "Se modifica en Trámites o Gastos" : "Solo el Administrador"}</span>
                  )}
                </td>
              </tr>
            ))}
            {!lista.length && <tr><td colSpan={3} className="px-4 py-8 text-center text-slate-400">Sin usuarios con este filtro</td></tr>}
          </tbody>
        </table>
      </div>

      <Dialog open={abierto !== null} onClose={() => setAbierto(null)} className="relative z-50">
        <div className="fixed inset-0 bg-slate-900/30" aria-hidden="true" />
        <div className="fixed inset-0 flex items-center justify-center p-4">
          <DialogPanel className="w-full max-w-lg rounded-2xl bg-white shadow-xl">
            {abierto?.tipo === "nuevo" && <FormularioUsuario usuario={null} lineas={lineas} equiposPorLinea={equiposPorLinea} alTerminar={() => setAbierto(null)} />}
            {abierto?.tipo === "editar" && <FormularioUsuario key={abierto.usuario.id} usuario={abierto.usuario} lineas={lineas} equiposPorLinea={equiposPorLinea} alTerminar={() => setAbierto(null)} />}
            {abierto?.tipo === "contrasena" && <FormularioContrasena key={abierto.usuario.id} usuario={abierto.usuario} alTerminar={() => setAbierto(null)} />}
          </DialogPanel>
        </div>
      </Dialog>
    </div>
  )
}

function BotonGuardar() {
  const { pending } = useFormStatus()
  return <button type="submit" disabled={pending} className={claseBotonPrimario}>{pending ? "Guardando..." : "Guardar"}</button>
}

// Avisa cada resultado una sola vez y cierra el modal si salió bien
const useAviso = (resultado: Resultado | null, mensaje: string, alTerminar: () => void) => {
  const avisado = useRef<Resultado | null>(null)
  useEffect(() => {
    if (!resultado || avisado.current === resultado) return
    avisado.current = resultado
    if (resultado.ok) {
      toast.success(mensaje)
      alTerminar()
    } else {
      resultado.errores.forEach(e => toast.error(e))
    }
  }, [resultado, mensaje, alTerminar])
}

function Encabezado({ titulo, alTerminar }: { titulo: string, alTerminar: () => void }) {
  return (
    <div className="mb-5 flex items-center justify-between">
      <DialogTitle className="text-sm font-semibold text-slate-800">{titulo}</DialogTitle>
      <button type="button" onClick={alTerminar} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Cerrar"><X size={16} /></button>
    </div>
  )
}

function CamposContrasena() {
  return (
    <>
      <div>
        <label htmlFor="contrasena" className={claseLabel}>Contraseña</label>
        <input id="contrasena" name="contrasena" type="password" required autoComplete="new-password" className={claseInput} />
      </div>
      <div>
        <label htmlFor="confirmacion" className={claseLabel}>Repetir contraseña</label>
        <input id="confirmacion" name="confirmacion" type="password" required autoComplete="new-password" className={claseInput} />
      </div>
    </>
  )
}

type PropsFormulario = { usuario: UsuarioModulo | null, lineas: Linea[], equiposPorLinea: Record<string, Record<string, string>>, alTerminar: () => void }

function FormularioUsuario({ usuario, lineas, equiposPorLinea, alTerminar }: PropsFormulario) {
  const [resultado, accion] = useActionState(guardarUsuario.bind(null, usuario?.id ?? null), null)
  useAviso(resultado, usuario ? "Usuario actualizado" : "Usuario creado", alTerminar)
  const activas = lineas.filter(l => l.estado !== "INACTIVA")
  const [lineaId, setLineaId] = useState(String(activas[0]?.id ?? ""))
  const [perfil, setPerfil] = useState<PerfilLinea>("BANCO")
  const equipos = equiposPorLinea[activas.find(l => String(l.id) === lineaId)?.codigo ?? ""]

  return (
    <form action={accion} onReset={conservarCampos} className="p-6">
      <Encabezado titulo={usuario ? `Editar ${usuario.nombreUsuario}` : "Nuevo usuario"} alTerminar={alTerminar} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="nombreUsuario" className={claseLabel}>Nombre</label>
          <input id="nombreUsuario" name="nombreUsuario" required maxLength={100} defaultValue={usuario?.nombreUsuario ?? ""} className={claseInput} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="correoUsuario" className={claseLabel}>Correo</label>
          <input id="correoUsuario" name="correoUsuario" type="email" required maxLength={100} defaultValue={usuario?.correoUsuario ?? ""} className={claseInput} />
        </div>
        {!usuario && (
          <>
            <CamposContrasena />
            <div>
              <label htmlFor="lineaId" className={claseLabel}>Línea</label>
              <select id="lineaId" name="lineaId" required value={lineaId} onChange={e => setLineaId(e.target.value)} className={claseInput}>
                {activas.map(l => <option key={l.id} value={l.id}>{l.nombre}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="perfil" className={claseLabel}>Perfil</label>
              <select id="perfil" name="perfil" required value={perfil} onChange={e => setPerfil(e.target.value as PerfilLinea)} className={claseInput}>
                {PERFILES_LINEA.map(p => <option key={p} value={p}>{NOMBRES_PERFIL_LINEA[p]}</option>)}
              </select>
            </div>
            {perfil !== "BANCO" && equipos && (
              <div className="sm:col-span-2">
                <label htmlFor="equipo" className={claseLabel}>Equipo</label>
                <select id="equipo" name="equipo" defaultValue="" className={claseInput}>
                  <option value="">Sin equipo</option>
                  {Object.entries(equipos).map(([codigo, nombre]) => <option key={codigo} value={codigo}>{nombre}</option>)}
                </select>
              </div>
            )}
          </>
        )}
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" onClick={alTerminar} className={claseBotonSecundario}>Cancelar</button>
        <BotonGuardar />
      </div>
    </form>
  )
}

function FormularioContrasena({ usuario, alTerminar }: { usuario: UsuarioModulo, alTerminar: () => void }) {
  const [resultado, accion] = useActionState(cambiarContrasenaUsuario.bind(null, usuario.id), null)
  useAviso(resultado, `Contraseña de ${usuario.nombreUsuario} cambiada`, alTerminar)
  return (
    <form action={accion} onReset={conservarCampos} className="p-6">
      <Encabezado titulo={`Contraseña de ${usuario.nombreUsuario}`} alTerminar={alTerminar} />
      <div className="grid gap-4 sm:grid-cols-2"><CamposContrasena /></div>
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" onClick={alTerminar} className={claseBotonSecundario}>Cancelar</button>
        <BotonGuardar />
      </div>
    </form>
  )
}

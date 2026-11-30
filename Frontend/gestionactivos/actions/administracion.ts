"use server"

import { revalidatePath } from "next/cache"
import { fetchApi, leerErrores } from "@/src/lib/api"
import type { Resultado } from "@/src/schemas"

const refrescar = () => {
  revalidatePath("/administracion")
  revalidatePath("/inicio")
}

const enviar = async (ruta: string, metodo: "POST" | "PUT", cuerpo: unknown): Promise<Resultado> => {
  const req = await fetchApi(ruta, { method: metodo, body: JSON.stringify(cuerpo) })
  if (!req.ok) return { ok: false, errores: await leerErrores(req) }
  refrescar()
  return { ok: true }
}

const texto = (formData: FormData, campo: string) => String(formData.get(campo) ?? "").trim()
const idONulo = (formData: FormData, campo: string) => (texto(formData, campo) ? Number(texto(formData, campo)) : null)

// Campos del formulario de la línea. El estado solo va si el campo está en el formulario
// (el Coordinador no lo ve: solo el Administrador activa o desactiva líneas)
const datosLinea = (formData: FormData) => ({
  nombre: texto(formData, "nombre"),
  icono: texto(formData, "icono") || null,
  flujo: texto(formData, "flujo") || "INMUEBLES",
  orden: Number(texto(formData, "orden") || 0),
  operacionId: idONulo(formData, "operacionId"),
  clienteEmpresarialId: idONulo(formData, "clienteEmpresarialId"),
  ...(formData.has("estado") && { estado: texto(formData, "estado") })
})

// Firma (estado anterior, formData) para useActionState. Sin id crea; con id edita
export async function guardarLinea(lineaId: number | null, _anterior: Resultado | null, formData: FormData): Promise<Resultado> {
  if (!texto(formData, "nombre")) return { ok: false, errores: ["El nombre es obligatorio"] }
  if (lineaId) return enviar(`/activos/lineas/${lineaId}`, "PUT", datosLinea(formData))
  return enviar("/activos/lineas", "POST", { ...datosLinea(formData), codigo: texto(formData, "codigo") })
}

export type PerfilParaGuardar = { usuarioId: number, perfil: string, equipo: string | null, cargo: string | null, ordenReparto: number | null }

export async function guardarPerfilesLinea(lineaId: number, perfiles: PerfilParaGuardar[]): Promise<Resultado> {
  return enviar(`/activos/lineas/${lineaId}/perfiles`, "PUT", { perfiles })
}

export async function guardarPerfilesGenerales(usuarioId: number, roles: string[]): Promise<Resultado> {
  return enviar(`/activos/usuarios/${usuarioId}/perfiles-generales`, "PUT", { roles })
}

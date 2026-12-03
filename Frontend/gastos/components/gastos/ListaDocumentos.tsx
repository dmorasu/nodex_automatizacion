"use client"

import { useState, useTransition } from "react"
import { toast } from "react-toastify"
import { Eye, FileText, Trash2 } from "lucide-react"
import { girarDocumento } from "@/actions/gastos/gastos"
import { formatoFechaHora, formatoTamano } from "@/src/lib/formato"
import type { GastoDetalle } from "@/src/schemas/gastos"
import VisorDocumentos from "../ui/VisorDocumentos"

type Documento = GastoDetalle["documentos"][number]
type Resultado = { ok: true } | { ok: false, errores: string[] }

// Lista de documentos: cada uno se abre en el visor (girar, descargar, pasar al siguiente) y se puede eliminar
export default function ListaDocumentos({
  documentos,
  puedeEliminar,
  onEliminar,
  vacio = "No hay documentos."
}: {
  documentos: Documento[]
  puedeEliminar?: (documento: Documento) => boolean
  onEliminar?: (documentoId: number) => Promise<Resultado>
  vacio?: string
}) {
  const [eliminando, startEliminar] = useTransition()
  const [viendo, setViendo] = useState<number | null>(null)
  // El giro guardado se conserva al volver a abrir el visor sin recargar la página
  const [giros, setGiros] = useState<Record<number, number>>({})

  const eliminar = (documento: Documento) => {
    if (!onEliminar || !confirm(`¿Eliminar el documento "${documento.nombreOriginal}"?`)) return

    startEliminar(async () => {
      const resultado = await onEliminar(documento.id)
      if (resultado.ok) toast.success("Documento eliminado")
      else resultado.errores.forEach(error => toast.error(error))
    })
  }

  if (documentos.length === 0) {
    return <p className="py-6 text-center text-xs text-slate-400">{vacio}</p>
  }

  return (
    <>
    <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
      {documentos.map(documento => (
        <li key={documento.id} className="flex items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <FileText size={18} className="shrink-0 text-slate-400" />
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => setViendo(documentos.indexOf(documento))}
                className="inline-flex max-w-full items-center gap-1 truncate text-left text-xs font-medium text-emerald-700 hover:underline"
              >
                {documento.nombreOriginal}
                <Eye size={12} className="shrink-0" />
              </button>
              <p className="text-[11px] text-slate-400">
                {documento.tipoDocumento.nombre} · {formatoTamano(documento.tamano)} · {documento.usuario?.nombreUsuario} · {formatoFechaHora(documento.createdAt)}
              </p>
            </div>
          </div>

          {onEliminar && puedeEliminar?.(documento) && (
            <button
              type="button"
              onClick={() => eliminar(documento)}
              disabled={eliminando}
              className="shrink-0 text-slate-300 hover:text-red-500 disabled:opacity-40"
              aria-label={`Eliminar ${documento.nombreOriginal}`}
            >
              <Trash2 size={16} />
            </button>
          )}
        </li>
      ))}
    </ul>
      {viendo !== null && (
        <VisorDocumentos
          documentos={documentos.map(d => ({
            id: d.id,
            nombre: d.nombreOriginal,
            tipo: d.tipoArchivo,
            url: `/documentos/${d.id}`,
            rotacion: giros[d.id] ?? d.rotacion,
            detalle: d.tipoDocumento.nombre
          }))}
          inicial={viendo}
          onGirar={async (id, rotacion) => {
            const resultado = await girarDocumento(id, rotacion)
            if (resultado.ok) setGiros(g => ({ ...g, [id]: rotacion }))
            return resultado
          }}
          onCerrar={() => setViendo(null)}
        />
      )}
    </>
  )
}

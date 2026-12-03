"use client"

import { useState } from "react"
import clsx from "clsx"
import { FileText } from "lucide-react"
import VisorDocumentos from "../ui/VisorDocumentos"

// Tipo por la extensión cuando el listado no lo trae
const tipoPorNombre = (nombre: string) =>
  /\.pdf$/i.test(nombre) ? "application/pdf" : /\.(jpe?g|png|webp|gif|heic)$/i.test(nombre) ? "image/jpeg" : "application/octet-stream"

// Archivos que subió el tramitador: se abren en el visor (girar sin guardar, descargar, siguiente)
export default function ArchivosSoporte({ archivos, ancho = "max-w-[220px]", enFila = false }: {
  archivos: { id: number, nombreOriginal: string, tipoArchivo?: string }[]
  ancho?: string
  enFila?: boolean
}) {
  const [viendo, setViendo] = useState<number | null>(null)
  return (
    <>
      <ul className={enFila ? "flex flex-wrap gap-x-4 gap-y-1" : "space-y-1"}>
        {archivos.map((a, i) => (
          <li key={a.id}>
            <button type="button" onClick={() => setViendo(i)} className="inline-flex items-center gap-1 text-left text-emerald-700 hover:underline">
              <FileText size={13} />
              <span className={clsx("truncate", ancho)}>{a.nombreOriginal}</span>
            </button>
          </li>
        ))}
      </ul>
      {viendo !== null && (
        <VisorDocumentos
          documentos={archivos.map(a => ({ id: a.id, nombre: a.nombreOriginal, tipo: a.tipoArchivo ?? tipoPorNombre(a.nombreOriginal), url: `/soportes-tramitador/archivos/${a.id}` }))}
          inicial={viendo}
          onCerrar={() => setViendo(null)}
        />
      )}
    </>
  )
}

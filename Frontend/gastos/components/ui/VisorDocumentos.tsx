"use client"

import { useEffect, useState } from "react"
import { toast } from "react-toastify"
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react"
import { ChevronLeft, ChevronRight, Download, ExternalLink, RotateCcw, RotateCw, X } from "lucide-react"

export type DocumentoVisor = {
  id: number
  nombre: string
  tipo: string
  // Ruta que sirve el archivo (ej. /documentos/12); con ?descargar=1 lo baja
  url: string
  rotacion?: number
  detalle?: string
}

type Resultado = { ok: true } | { ok: false, errores: string[] }

// Visor de documentos en una ventana (2026-12-02; antes se abrían en otra pestaña y una foto
// volteada no se podía enderezar): imagen o PDF, girar las imágenes, descargar, abrir en otra pestaña
// y pasar al anterior o al siguiente con las flechas. Con `onGirar` el giro se guarda; sin él solo
// se ve girado
export default function VisorDocumentos({ documentos, inicial, onGirar, onCerrar }: {
  documentos: DocumentoVisor[]
  inicial: number
  onGirar?: (documentoId: number, rotacion: number) => Promise<Resultado>
  onCerrar: () => void
}) {
  const [indice, setIndice] = useState(inicial)
  // Giros de esta sesión del visor (los guardados vienen en cada documento)
  const [giros, setGiros] = useState<Record<number, number>>({})
  const documento = documentos[indice]
  const esImagen = documento?.tipo.startsWith("image/")
  const rotacion = giros[documento?.id] ?? documento?.rotacion ?? 0

  const mover = (paso: number) => setIndice(i => (i + paso + documentos.length) % documentos.length)

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (documentos.length < 2) return
      if (e.key === "ArrowLeft") mover(-1)
      if (e.key === "ArrowRight") mover(1)
    }
    window.addEventListener("keydown", tecla)
    return () => window.removeEventListener("keydown", tecla)
  })

  // Se ve al instante; si no se pudo guardar vuelve como estaba
  const girar = async (grados: 90 | -90) => {
    const id = documento.id
    const anterior = rotacion
    const nueva = (anterior + grados + 360) % 360
    setGiros(g => ({ ...g, [id]: nueva }))
    if (!onGirar) return
    const resultado = await onGirar(id, nueva)
    if (!resultado.ok) {
      setGiros(g => ({ ...g, [id]: anterior }))
      resultado.errores.forEach(e => toast.error(e))
    }
  }

  if (!documento) return null
  const separador = documento.url.includes("?") ? "&" : "?"

  return (
    <Dialog open onClose={onCerrar} className="relative z-50">
      <div className="fixed inset-0 bg-slate-900/60" aria-hidden="true" />
      <div className="fixed inset-0 flex items-center justify-center p-2 sm:p-4">
        <DialogPanel className="flex h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-white shadow-xl">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2.5">
            <div className="min-w-0 flex-1">
              <DialogTitle className="truncate text-sm font-semibold text-slate-800">{documento.nombre}</DialogTitle>
              <p className="truncate text-[11px] text-slate-400">
                {documentos.length > 1 && `${indice + 1} de ${documentos.length}`}{documento.detalle && `${documentos.length > 1 ? " · " : ""}${documento.detalle}`}
              </p>
            </div>
            {esImagen && (
              <>
                <button type="button" onClick={() => void girar(-90)} className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800" title="Girar a la izquierda" aria-label="Girar a la izquierda">
                  <RotateCcw size={17} />
                </button>
                <button type="button" onClick={() => void girar(90)} className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800" title="Girar a la derecha" aria-label="Girar a la derecha">
                  <RotateCw size={17} />
                </button>
              </>
            )}
            <a href={`${documento.url}${separador}descargar=1`} className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800" title="Descargar" aria-label="Descargar">
              <Download size={17} />
            </a>
            <a href={documento.url} target="_blank" rel="noopener noreferrer" className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800" title="Abrir en otra pestaña" aria-label="Abrir en otra pestaña">
              <ExternalLink size={17} />
            </a>
            <button type="button" onClick={onCerrar} className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800" title="Cerrar" aria-label="Cerrar">
              <X size={18} />
            </button>
          </div>

          <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto bg-slate-100">
            {esImagen ? (
              // Girada 90/270 se limita con el alto y ancho cruzados para que quepa completa
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={documento.id}
                src={documento.url}
                alt={documento.nombre}
                className="rounded shadow transition-transform duration-200"
                style={rotacion % 180 === 0
                  ? { maxWidth: "100%", maxHeight: "100%", transform: `rotate(${rotacion}deg)` }
                  : { maxWidth: "calc(94vh - 4rem)", maxHeight: "min(100%, calc(100vw - 2rem))", transform: `rotate(${rotacion}deg)` }}
              />
            ) : documento.tipo === "application/pdf" ? (
              <iframe key={documento.id} src={documento.url} title={documento.nombre} className="h-full w-full border-0 bg-white" />
            ) : (
              <div className="text-center text-xs text-slate-500">
                <p>Este archivo no se puede ver aquí.</p>
                <a href={`${documento.url}${separador}descargar=1`} className="mt-2 inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline">
                  <Download size={14} /> Descargar
                </a>
              </div>
            )}

            {documentos.length > 1 && (
              <>
                <button type="button" onClick={() => mover(-1)} className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-2 text-slate-600 shadow hover:bg-white" aria-label="Anterior">
                  <ChevronLeft size={20} />
                </button>
                <button type="button" onClick={() => mover(1)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-2 text-slate-600 shadow hover:bg-white" aria-label="Siguiente">
                  <ChevronRight size={20} />
                </button>
              </>
            )}
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  )
}

"use client"

import { useState } from "react"
import { toast } from "react-toastify"
import { Download, Loader2 } from "lucide-react"
import { claseBotonPrimario } from "../ui/estilos"
import { revisarPdfsDePago, type EleccionPdf, type RevisionPdfPago } from "@/actions/gastos/legalizacion"
import ModalPdfsDePago from "./ModalPdfsDePago"

// Gastos por ZIP (el servidor arma cada ZIP en memoria). Con más, se bajan varios ZIP seguidos
const GASTOS_POR_ZIP = 50
// Lo que se puede seleccionar a la vez ("Seleccionar los N" trae hasta 1000)
export const MAXIMO_DESCARGA = 1000

const partir = <T,>(lista: T[], tamano: number) =>
  Array.from({ length: Math.ceil(lista.length / tamano) }, (_, i) => lista.slice(i * tamano, (i + 1) * tamano))

// Descarga en un ZIP los documentos de los gastos indicados (todos en la raíz, sin carpetas).
// Antes se revisa en una ventana qué tipos de documento se unen en un PDF por gasto (2026-11-05).
// Más de 50 gastos (2026-12-02): se bajan en partes de 50, una tras otra, con su número en el nombre
export default function BotonDescargarDocumentos({
  gastoIds,
  texto = "Descargar documentos",
  alTerminar
}: {
  gastoIds: number[]
  texto?: string
  alTerminar?: () => void
}) {
  const [descargando, setDescargando] = useState(false)
  // Parte que se está bajando (solo con varias)
  const [progreso, setProgreso] = useState<{ parte: number, partes: number } | null>(null)
  const [revision, setRevision] = useState<RevisionPdfPago[] | null>(null)

  // Primero: los documentos de cada gasto, para elegir qué se une en su PDF
  const revisar = async () => {
    if (gastoIds.length === 0) return toast.error("Seleccione al menos un gasto")
    if (gastoIds.length > MAXIMO_DESCARGA) return toast.error(`Puede descargar máximo ${MAXIMO_DESCARGA} gastos a la vez`)

    setDescargando(true)
    const resultado = await revisarPdfsDePago(gastoIds).catch(() => null)
    if (!resultado?.ok) {
      setDescargando(false)
      return toast.error(resultado?.errores[0] ?? "No se pudieron revisar los documentos")
    }
    setDescargando(false)
    if (resultado.datos.length) setRevision(resultado.datos)
    else await descargar({})
  }

  // Un ZIP: devuelve cuántos archivos trajo y cuántos no se pudieron leer
  const bajarZip = async (ids: number[], pdfPago: EleccionPdf, parte: number, partes: number) => {
    const respuesta = await fetch("/documentos/descargar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gastoIds: ids, pdfPago: Object.fromEntries(ids.filter(id => pdfPago[id] !== undefined).map(id => [id, pdfPago[id]])) })
    })

    if (!respuesta.ok) {
      const json = await respuesta.json().catch(() => null)
      throw new Error(json?.error ?? "No se pudieron descargar los documentos")
    }

    // Guarda el ZIP con el nombre que da el servidor (y la parte, si son varios)
    const nombre = respuesta.headers.get("Content-Disposition")?.match(/filename="(.+)"/)?.[1] ?? "documentos.zip"
    const url = URL.createObjectURL(await respuesta.blob())
    const enlace = document.createElement("a")
    enlace.href = url
    enlace.download = partes > 1 ? nombre.replace(/\.zip$/, `-parte-${parte}-de-${partes}.zip`) : nombre
    enlace.click()
    URL.revokeObjectURL(url)

    return { archivos: Number(respuesta.headers.get("X-Archivos") ?? 0), faltantes: Number(respuesta.headers.get("X-Faltantes") ?? 0) }
  }

  const descargar = async (pdfPago: EleccionPdf) => {
    setRevision(null)
    setDescargando(true)
    const grupos = partir(gastoIds, GASTOS_POR_ZIP)
    let archivos = 0
    let faltantes = 0
    let bajados = 0
    try {
      for (const [i, ids] of grupos.entries()) {
        if (grupos.length > 1) setProgreso({ parte: i + 1, partes: grupos.length })
        const resultado = await bajarZip(ids, pdfPago, i + 1, grupos.length)
        archivos += resultado.archivos
        faltantes += resultado.faltantes
        bajados += ids.length
      }
      toast.success(`${archivos} documento(s) de ${gastoIds.length} gasto(s) descargados${grupos.length > 1 ? ` en ${grupos.length} archivos ZIP` : ""}`)
      if (faltantes > 0) toast.warning(`${faltantes} archivo(s) no se pudieron leer: revise "LEEME" dentro del ZIP`, { autoClose: false })
      alTerminar?.()
    } catch (error) {
      const mensaje = error instanceof Error ? error.message : "No se pudieron descargar los documentos"
      toast.error(bajados ? `${mensaje}. Se alcanzaron a bajar ${bajados} de ${gastoIds.length} gastos.` : mensaje, { autoClose: false })
    } finally {
      setDescargando(false)
      setProgreso(null)
    }
  }

  return (
    <>
      <button type="button" onClick={revisar} disabled={descargando || gastoIds.length === 0} className={claseBotonPrimario}>
        {descargando ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
        {descargando ? (progreso ? `Descargando ZIP ${progreso.parte} de ${progreso.partes}...` : "Preparando ZIP...") : texto}
      </button>
      {revision && <ModalPdfsDePago gastos={revision} onDescargar={descargar} onCerrar={() => setRevision(null)} />}
    </>
  )
}

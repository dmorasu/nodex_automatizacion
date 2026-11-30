// Vista que arma el servidor del portal (Backend: services/activos/inmuebles/portal.ts, vistaPortal)
export type EstadoDoc = { t: string, tono: "neutro" | "rojo" | "ambar" | "verde", s: string }
export type Vista = {
  saludo: string
  // Línea de Gestión de Activos del caso (el portal sirve a todas las de Inmuebles)
  linea: string | null
  sincronizacion: { fecha: string, hora: string, ayer: boolean }
  resumen: { contratos: string, tipoDocumento: string, documento: string, matriculas: string, varias: boolean, fechaAsignacion: string, estado: string }
  inmuebles: { prg: string, matricula: string }[]
  desistido: boolean
  encuesta: string | null
  tramite: {
    avance: number
    estadoAvance: string
    etapa: string
    actividad: string
    responsable: string
    queSignifica: string
    queOcurre: string
    proximaEtapa: string | null
    tiempoEtapa: string | null
    estimado: { dias: number, fecha: string } | null
    sinRespuesta: boolean
    enFirma: boolean
    accion: { requerida: boolean, texto: string }
    citaFirma: { fecha: string | null, anteriores: string[] } | null
    documentos: {
      permiteCarga: boolean
      pendientes: { id: string, nombre: string, observacion: string | null }[]
      diferibles: string[]
      enRevision: boolean
      preguntaTercero: boolean
      tercero: boolean | null
      lista: { id: string, nombre: string, obligatorio: boolean, diferible: boolean, cargable: boolean, estado: EstadoDoc }[]
    }
    pasos: { nombre: string, estado: "hecho" | "actual" | "pendiente", fecha: string | null, tiempo: string | null }[]
    notaMutacion: { radicar: string | null, finalizar: string | null } | null
    historial: { f: string, t: string, d?: string }[]
  }
  llamada: {
    solicitada: { telefono: string, franja: string, dia: string | null, juridica: boolean } | null
    telefono: string
    motivos: { analista: string[], juridica: string[] }
    dias: string[]
    franjasHoy: string[]
    franjas: string[]
    hoy: string
  }
  avisos: { correo: string | null, sugerido: string }
  noFirma: string[]
  nodi: { nombre: string, sugeridas: string[] }
  canales: { celular: string, celularTel: string, correo: string, buzonDocumentos: string, horario: string[] }
}

export type Resultado = { ok: true } | { ok: false, error: string }

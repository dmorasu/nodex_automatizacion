import crypto from 'crypto'
import jwt from 'jsonwebtoken'
import { QueryTypes } from 'sequelize'
import { db } from '../../../config/db'
import { connection as redis } from '../../../config/redis'
import ActivosInmConsultasPortal from '../../../models/activos/inmConsultasPortal'
import { ErrorGastos } from '../../gastos/errores'
import { ACT, esEscalado, HISTORIAL_PORTAL, PASOS_PORTAL, RESPONSABLE_NOMBRE, tiempoPasoPortal, vistaInternaPortal } from './lib/dominio/actividades'
import { ahora, aDia, esDiaDeFirma, esHabil, hoy, sumarHabiles } from './lib/dominio/calendario'
import { esSinContacto } from './lib/dominio/contactabilidad'
import { DOCS_DIFERIBLES, TIPO_DOC } from './lib/dominio/documentos'
import { avance, diasEstacionado } from './lib/dominio/indicadores'
import { MAX_DIAS_AGENDA, MOTIVOS_LLAMADA, tipoMotivo } from './lib/dominio/motor'
import { ENCUESTA_CX_URL } from './lib/dominio/notificaciones'
import type { Caso } from './lib/dominio/tipos'
import { CANALES, CHECKLIST, TB_FAQ, TB_VERBATIM } from './lib/datos/catalogos'
import { lineaInmuebles } from './actividades'
import { normasDeLinea } from './completos'
import { ejecutar } from './ejecutar'
import { leerCasosPorId } from './persistencia'
import { subirDocumentoPortal } from './archivos'

// =====================================
// PORTAL DEL LOCATARIO (etapa 5, proceso nodex-portal-locatario)
// Copia en el servidor de app/consulta/page.tsx del prototipo. El manual técnico pide que lo que el
// portal oculta lo oculte el servidor: aquí se arma la vista completa (textos, pasos, fechas,
// documentos pedidos, opciones de la llamada) y la pantalla solo la pinta. Nunca devuelve listados ni
// datos de otro contrato; nada interno (notas, nombres de actividades internas, personas) sale de aquí.
// Entrada: contrato principal y documento; 5 intentos fallidos por IP y bloqueo de 15 minutos (Redis).
// Cada consulta queda en activos_inm_consultas_portal con el documento en HMAC, nunca en claro.
// Decisiones del usuario (2026-11-22): aspecto de Nodex, Nodi, encuesta y autorización de avisos
// (se registra desde ya; el manual pedía esperar la revisión interna de GPA).
// =====================================

const MAX_INTENTOS = 5
const BLOQUEO_SEGUNDOS = 15 * 60
const DURACION_SESION = '2h'
// Horas de sincronización con Bizagi que se le informan al locatario (RN-05 del prototipo)
const SINCRONIZACIONES = [8, 9, 10, 12, 14, 16, 17]
const FRANJAS = ['Mañana (7:30 a. m. a 12:00 m.)', 'Tarde (2:00 p. m. a 5:00 p. m.)']
// Ruta habitual de un caso, para estimar lo que falta con la mediana real de cada actividad
const RUTA = ['contacto-inicial', 'contacto-ok', 'validacion-documentos', 'listas-control', 'elaboracion-minuta', 'primer-vobo', 'coordinacion-firmas', 'firma-locatario', 'segundo-vobo', 'firma-apoderado', 'legalizacion-notaria', 'pago-rentas', 'registro-ep', 'recuperacion-ep', 'buen-registro', 'pendiente-radicacion']

// Secreto propio: un token del portal nunca sirve en la API interna ni al revés
const secreto = () => {
  const propio = process.env.PORTAL_LOCATARIO_SECRET?.trim()
  if (propio) return propio
  if (!process.env.JWT_SECRET) throw new Error('Falta PORTAL_LOCATARIO_SECRET')
  return `${process.env.JWT_SECRET}:portal-locatario`
}
const huella = (documento: string) => crypto.createHmac('sha256', secreto()).update(documento).digest('hex')
const digitos = (v: unknown) => String(v ?? '').replace(/\D/g, '').slice(0, 20)
const texto = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max)

export type SesionPortal = { contrato: string, documento: string }

// ── Entrar ──

// Portal de Inmuebles (decisión del usuario, 2026-11-30): sirve a los clientes de todas las líneas de
// Inmuebles activas (flujo INMUEBLES o AMBOS), no solo a Finalizaciones. Vehículos tendrá su propio portal.
const LINEAS_DEL_PORTAL = `SELECT id FROM activos_lineas WHERE flujo IN ('INMUEBLES', 'AMBOS') AND estado = 'ACTIVA'`

// Solo el contrato con el que entró (decisión del usuario): si el mismo contrato y documento aparecieran
// en dos líneas, se muestra la primera según el orden de las líneas
const casosDe = async (contrato: string, documento: string) => {
  const filas = await db.query<{ id: number, linea_id: number }>(`
    SELECT c.id, c.linea_id FROM activos_casos c JOIN activos_lineas l ON l.id = c.linea_id
    WHERE c.linea_id IN (${LINEAS_DEL_PORTAL}) AND c.datos->'contratos'->>0 = :contrato
      AND regexp_replace(COALESCE(c.documento, ''), '\\D', '', 'g') = :documento
    ORDER BY l.orden, c.id`,
  { replacements: { contrato, documento }, type: QueryTypes.SELECT })
  const linea = filas[0]?.linea_id
  return filas.length ? leerCasosPorId(filas.filter(f => f.linea_id === linea).map(f => f.id)) : []
}

// Línea de los casos de la sesión (nombre para la pantalla y normas para el tiempo estimado)
// (el código se repite entre líneas: se busca con el contrato de la sesión)
const lineaDeCaso = async (codigo: string, contrato: string) => {
  const [f] = await db.query<{ id: number, nombre: string }>(`
    SELECT l.id, l.nombre FROM activos_casos c JOIN activos_lineas l ON l.id = c.linea_id
    WHERE c.codigo = :codigo AND c.datos->'contratos'->>0 = :contrato AND c.linea_id IN (${LINEAS_DEL_PORTAL})
    ORDER BY l.orden LIMIT 1`, { replacements: { codigo, contrato }, type: QueryTypes.SELECT })
  return f ?? null
}

const esDerivado = async (contrato: string, documento: string) => {
  const [f] = await db.query<{ n: number }>(`
    SELECT count(*)::int n FROM activos_casos
    WHERE linea_id IN (${LINEAS_DEL_PORTAL}) AND datos->'contratos' ? :contrato AND regexp_replace(COALESCE(documento, ''), '\\D', '', 'g') = :documento`,
  { replacements: { contrato, documento }, type: QueryTypes.SELECT })
  return (f?.n ?? 0) > 0
}

export const consultar = async (entrada: Record<string, unknown>, ip: string | null) => {
  const contrato = digitos(entrada.contrato)
  const documento = digitos(entrada.documento)
  if (!contrato || !documento) throw new ErrorGastos('Ingresa el número de contrato y el número de documento.')
  const clave = `portal-locatario:fallos:${ip ?? 'sin-ip'}`
  if (Number(await redis.get(clave)) >= MAX_INTENTOS) {
    throw new ErrorGastos('Superaste el número de intentos. Por seguridad, intenta de nuevo más tarde o comunícate con nosotros.', 429)
  }

  const casos = await casosDe(contrato, documento)
  await ActivosInmConsultasPortal.create({
    contrato, documentoHuella: huella(documento), exito: casos.length > 0, estado: casos[0]?.estado ?? null, ip: ip?.slice(0, 60) ?? null
  })
  if (!casos.length) {
    const fallos = await redis.incr(clave)
    if (fallos === 1) await redis.expire(clave, BLOQUEO_SEGUNDOS)
    if (fallos >= MAX_INTENTOS) throw new ErrorGastos('Superaste el número de intentos. Por seguridad, intenta de nuevo más tarde o comunícate con nosotros.', 429)
    throw new ErrorGastos(await esDerivado(contrato, documento)
      ? 'Ese número es un contrato derivado. Ingresa con tu contrato principal, el que aparece en el correo que te enviamos.'
      : 'No fue posible encontrar un trámite con la información suministrada. Verifica los datos e intenta de nuevo.', 404)
  }
  await redis.del(clave)
  const token = jwt.sign({ k: contrato, d: documento }, secreto(), { expiresIn: DURACION_SESION, audience: 'portal-locatario' })
  return { token }
}

export const leerSesion = (token: string | undefined): SesionPortal => {
  if (!token) throw new ErrorGastos('Tu sesión terminó. Consulta de nuevo tu trámite.', 401)
  try {
    const p = jwt.verify(token, secreto(), { audience: 'portal-locatario' }) as { k: string, d: string }
    return { contrato: p.k, documento: p.d }
  } catch {
    throw new ErrorGastos('Tu sesión terminó. Consulta de nuevo tu trámite.', 401)
  }
}

// Los casos de la sesión, leídos de nuevo en cada llamada (si el contrato ya no aplica, se cierra)
const casosDeSesion = async (s: SesionPortal) => {
  const casos = await casosDe(s.contrato, s.documento)
  if (!casos.length) throw new ErrorGastos('Tu sesión terminó. Consulta de nuevo tu trámite.', 401)
  return casos
}

// El contrato se ve como uno solo: guía el PRG menos avanzado que siga activo
const casoGuia = (cs: Caso[]) => [...cs].sort((a, b) => Number(a.estado === 'DESISTIDO') - Number(b.estado === 'DESISTIDO') || ACT[a.actividadId].orden - ACT[b.actividadId].orden)[0]

// ── Reglas de la pantalla del prototipo, en el servidor ──

const pasoDe = (c: Caso) => (c.actividadId === 'mutacion-finalizada' ? 6 : ACT[c.actividadId].pasoPortal)
const responsablePortal = (c: Caso) => { const r = ACT[c.actividadId].responsable; return r === 'GPA' ? 'Gómez Pineda Abogados' : RESPONSABLE_NOMBRE[r] }
const tocaEncuesta = (c: Caso) => c.estado !== 'DESISTIDO' && (!!c.hitos.finRegistro || (!esEscalado(c.actividadId) && ACT[c.actividadId].orden >= ACT['recuperacion-ep'].orden))
const fechasPasos = (c: Caso) => {
  const f: (string | null)[] = PASOS_PORTAL.map(() => null)
  for (const t of c.historial) { const i = ACT[t.actividadId].pasoPortal - 1; if (i >= 0 && !f[i]) f[i] = t.entrada }
  return f
}

const motivosDeEtapa = (paso: number) => {
  const a = MOTIVOS_LLAMADA.ANALISTA, j = MOTIVOS_LLAMADA.JURIDICA
  const datos = 'Actualización de datos', docs = 'Documentos del trámite', paz = 'Paz y salvos', f490 = 'Formulario 490', notaria = 'Actualizar documentos en la notaría', firma = 'Coordinar la firma de la escritura'
  const analista = paso <= 2 ? [datos, docs, paz] : paso === 3 ? [datos, f490, paz, notaria, firma] : [datos]
  return { analista: a.filter(m => analista.includes(m)), juridica: paso === 3 ? j : paso > 3 ? j.filter(m => m.toLowerCase().includes('escritura')) : [] }
}

const horaActual = () => Number(ahora().slice(11, 13))
const cierreHoy = (iso: string) => (new Date(`${iso}T12:00:00Z`).getUTCDay() === 5 ? 16 : 17)
const primerDia = () => (esHabil(hoy()) && horaActual() < cierreHoy(hoy()) ? hoy() : sumarHabiles(hoy(), 1))
const franjasDe = (dia: string) => (dia !== hoy() ? FRANJAS : horaActual() < 12 ? FRANJAS : FRANJAS.slice(1))

// Documentos que el locatario debe enviar: obligatorios (y de tercero si aplica) no recibidos y revisados
const docsSolicitados = (c: Caso) => CHECKLIST.filter(t => t.carga.includes('LOCATARIO') && t.id !== 'otro' && t.id !== 'respuesta-listas' &&
  (!!c.docsIncompletos?.includes(t.id) || ((t.soloTercero ? !!c.transferenciaTercero : t.obligatorio) && (!t.soloPersonaJuridica || c.tipoDocumento === 'NIT' || !!c.transferenciaTercero)))).map(t => {
  const d = [...c.documentos].reverse().find(x => x.tipo === t.id)
  const diferible = DOCS_DIFERIBLES.includes(t.id) && !d
  const tipificado = !!c.docsIncompletos?.includes(t.id)
  return { t, d, diferible, pendiente: (tipificado || !diferible) && (!d || d.estado === 'FALTA' || d.estado === 'RECHAZADO') }
})

// «Te hemos intentado contactar» solo cuando es real (regla del prototipo)
const sinRespuesta = (c: Caso) => {
  if (c.estado !== 'EN TRÁMITE') return false
  const enFirma = c.actividadId === 'coordinacion-firmas' || c.actividadId === 'firma-locatario'
  if (!enFirma && ACT[c.actividadId].etapa !== 'CONTACTO CON EL LOCATARIO') return false
  if (c.solicitudPortal || (enFirma && c.escritura.fechaFirmaAcordada)) return false
  const ll = c.gestiones.filter(g => g.contacto).sort((a, b) => a.fecha.localeCompare(b.fecha))
  const u = ll.at(-1), p = ll.at(-2)
  const seguidas = !!u && !!p && esSinContacto(u.contacto!.resultado) && esSinContacto(p.contacto!.resultado)
  if (!seguidas && c.actividadId !== 'ilocalizado') return false
  if (u && c.documentos.some(d => d.origen === 'PORTAL' && d.fechaCarga.slice(0, 10) >= u.fecha.slice(0, 10))) return false
  return true
}

const ultimaSincronizacion = () => {
  const h = horaActual()
  const s = [...SINCRONIZACIONES].reverse().find(x => x <= h)
  if (s == null) return { fecha: hoy(), hora: '5:00 p. m.', ayer: true }
  return { fecha: hoy(), hora: s < 12 ? `${s}:00 a. m.` : s === 12 ? '12:00 m.' : `${s - 12}:00 p. m.`, ayer: false }
}

const fechaLarga = (iso: string) => {
  const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number)
  return `${d} de ${meses[m - 1]} de ${a}`
}

const historialPortal = (c: Caso) => {
  const ev: { f: string, t: string, d?: string }[] = [{ f: c.fechaAsignacion, t: 'Bancolombia asignó tu trámite a Gómez Pineda Abogados.' }]
  let ultimo = ''
  for (const t of c.historial) { const txt = HISTORIAL_PORTAL[t.actividadId]; if (txt && txt !== ultimo) { ev.push({ f: t.entrada, t: txt }); ultimo = txt } }
  if (c.solicitudPortal) {
    const cuando = c.solicitudPortal.dia ? ` para el ${fechaLarga(c.solicitudPortal.dia)}` : ' para el siguiente día hábil'
    ev.push({ f: c.solicitudPortal.fecha, t: `Solicitaste que te llamemos${cuando}, en la franja ${c.solicitudPortal.franja.split(' (')[0].toLowerCase()}.` })
  }
  if (sinRespuesta(c)) { const u = c.gestiones.filter(g => g.contacto).sort((a, b) => a.fecha.localeCompare(b.fecha)).at(-1); if (u) ev.push({ f: (u.fechaReal ?? u.fecha).slice(0, 10), t: 'Intentamos llamarte, pero no fue posible comunicarnos.' }) }
  if (c.citaFirma) ev.push({ f: c.citaFirma.registrada.slice(0, 10), t: `Nos indicaste que irás a firmar el ${fechaLarga(c.citaFirma.fecha)}.` })
  const nombreDe = (d: Caso['documentos'][number]) => (CHECKLIST.find(k => k.id === d.tipo)?.nombre ?? 'Documento').split(' (')[0]
  const delLocatario = c.documentos.filter(x => TIPO_DOC[x.tipo]?.carga.includes('LOCATARIO'))
  const recibidos = delLocatario.filter(x => x.origen === 'PORTAL')
  const conAjustes = delLocatario.filter(x => (x.estado === 'FALTA' || x.estado === 'RECHAZADO') && x.fechaRevision)
  for (const f of [...new Set([...recibidos.map(d => d.fechaCarga.slice(0, 10)), ...conAjustes.map(d => d.fechaRevision!.slice(0, 10))])]) {
    const rec = [...new Set(recibidos.filter(d => d.fechaCarga.slice(0, 10) === f).map(nombreDe))]
    const aj = conAjustes.filter(d => d.fechaRevision!.slice(0, 10) === f)
    const frases = [rec.length && `Recibimos ${rec.length === 1 ? 'tu documento' : `tus ${rec.length} documentos`}: ${rec.join(', ')}.`, aj.length && `${aj.length === 1 ? 'Requiere ajustes' : 'Requieren ajustes'}: ${aj.map(nombreDe).join(', ')}.`].filter(Boolean)
    ev.push({ f, t: frases.join(' '), d: [...new Set(aj.map(d => d.observacion).filter(Boolean))].join(' ') || undefined })
  }
  return ev.sort((a, b) => a.f.localeCompare(b.f))
}

// Días hábiles desde `desde` durante `n` días calendario (para los calendarios de la pantalla)
const diasEntre = (desde: string, n: number, cumple: (iso: string) => boolean) => {
  const out: string[] = []
  const inicio = new Date(`${desde}T12:00:00Z`)
  for (let i = 0; i <= n; i++) {
    const iso = new Date(inicio.getTime() + i * 86400000).toISOString().slice(0, 10)
    if (cumple(iso)) out.push(iso)
  }
  return out
}

// ── Vista del portal ──

export const vistaPortal = async (s: SesionPortal) => {
  const casos = await casosDeSesion(s)
  const c = casoGuia(casos)
  const linea = await lineaDeCaso(c.codigo, s.contrato)
  const paso = pasoDe(c)
  const interna = vistaInternaPortal(c.actividadId)
  const verbatim = TB_VERBATIM.find(x => x.actividadId === c.actividadId)
  const v = verbatim && interna ? { ...verbatim, queSignifica: interna.queSignifica, queOcurre: interna.queOcurre, proximaEtapa: '' } : verbatim
  const fechas = fechasPasos(c)
  const finalizado = c.actividadId === 'mutacion-finalizada'
  const fechaFin = (i: number) => (i === PASOS_PORTAL.length - 1 ? c.hitos.finMutacion ?? fechas[i] : fechas.slice(i + 1).find(Boolean) ?? fechas[i])

  // Tiempo estimado para radicar la mutación (mediana real de cada actividad o su ANS)
  let estimado: { dias: number, fecha: string } | null = null
  if (!c.hitos.solicitudMutacion && c.estado === 'EN TRÁMITE') {
    const normas = await normasDeLinea(linea?.id ?? (await lineaInmuebles()).id)
    const orden = ACT[c.actividadId].orden
    const tipico = (id: string) => { const n = normas[id]; return n && n.n >= 5 ? n.mediana : ACT[id].ansDias ?? 1 }
    const actual = Math.max(1, tipico(c.actividadId) - diasEstacionado(c))
    const dias = actual + RUTA.filter(id => ACT[id].orden > orden).reduce((sum, id) => sum + tipico(id), 0)
    estimado = { dias, fecha: sumarHabiles(hoy(), dias) }
  }

  const req = docsSolicitados(c)
  const pendientes = req.filter(x => x.pendiente && (c.actividadId !== 'docs-incompletos' || !c.docsIncompletos?.length || c.docsIncompletos.includes(x.t.id)))
  const permiteCarga = !!ACT[c.actividadId].pasoPortal && ACT[c.actividadId].pasoPortal <= 2 && pendientes.length > 0
  const pideDocumentos = permiteCarga && c.actividadId !== 'validacion-documentos'
  const esFirma = c.actividadId === 'coordinacion-firmas' || c.actividadId === 'firma-locatario'
  const requerida = !!v?.requiereAccion || esFirma || pideDocumentos

  // Lista de la pantalla «Cargar documentos»: en documentos incompletos, solo lo que falta o se corrige
  const paraCargar = req.filter(x => c.actividadId !== 'docs-incompletos' || (x.pendiente && (!c.docsIncompletos?.length || c.docsIncompletos.includes(x.t.id))))
  const estadoDoc = (x: typeof req[number]) => x.diferible ? { t: 'Hasta la firma', tono: 'neutro', s: 'No cuenta como pendiente por ahora' }
    : !x.d ? { t: 'Pendiente', tono: 'rojo', s: 'Aún no has cargado este documento' }
      : x.d.estado === 'POR REVISAR' ? { t: 'En revisión', tono: 'ambar', s: `Recibido el ${x.d.fechaCarga.slice(0, 10).split('-').reverse().join('-')}` }
        : x.d.estado === 'REVISADO' ? { t: 'Recibido', tono: 'verde', s: 'Documento aprobado' }
          : { t: 'Requiere ajuste', tono: 'rojo', s: x.d.observacion ?? 'Vuelve a cargarlo' }

  const etapaFaq: Record<number, string[]> = { 1: ['Contacto', 'Documentación'], 2: ['Documentación'], 3: ['Escrituración', 'Firmas', 'Notaría'], 4: ['Registro'], 5: ['Catastro'], 6: ['Catastro', 'Estado del trámite'] }
  const faqs = [...TB_FAQ].sort((a, b) => Number((etapaFaq[paso] ?? []).includes(b.categoria)) - Number((etapaFaq[paso] ?? []).includes(a.categoria)))
  const avisos = casos.map(x => x.avisosPortal).find(Boolean) ?? null
  const motivos = motivosDeEtapa(paso)
  const contacto = c.contactos.find(x => !x.rol || x.rol === 'LOCATARIO') ?? c.contactos[0]
  const desde = primerDia()

  return {
    saludo: c.locatario.split(' ').slice(0, 3).join(' '),
    linea: linea?.nombre ?? null,
    sincronizacion: ultimaSincronizacion(),
    resumen: {
      contratos: c.contratos.join(', '),
      tipoDocumento: c.tipoDocumento,
      documento: c.documento,
      matriculas: casos.map(x => x.matricula).filter(Boolean).join(', '),
      varias: casos.length > 1,
      fechaAsignacion: c.fechaAsignacion,
      estado: c.estado === 'EN TRÁMITE' ? 'En trámite' : c.estado.charAt(0) + c.estado.slice(1).toLowerCase()
    },
    inmuebles: casos.length > 1 ? casos.map(x => ({ prg: x.prgs.at(-1)?.prg ?? '', matricula: x.matricula })) : [],
    desistido: c.estado === 'DESISTIDO',
    encuesta: tocaEncuesta(c) ? ENCUESTA_CX_URL : null,
    tramite: {
      avance: avance(c),
      estadoAvance: finalizado ? 'Finalizado' : c.estado === 'SUSPENDIDO' ? 'En pausa' : 'En curso',
      etapa: PASOS_PORTAL[paso - 1] ?? '',
      actividad: interna?.nombre ?? ACT[c.actividadId].nombre,
      responsable: responsablePortal(c),
      queSignifica: v?.queSignifica ?? interna?.queSignifica ?? '',
      queOcurre: v?.queOcurre ?? interna?.queOcurre ?? '',
      proximaEtapa: v?.proximaEtapa && !/visto bueno|autorizaci[oó]n cambio|ctl|novedades|elaboraci[oó]n doc|listas de control|validaci[oó]n jur[ií]dica|ilocaliz|escalad|funcionario/i.test(v.proximaEtapa) ? v.proximaEtapa : null,
      tiempoEtapa: finalizado ? null : tiempoPasoPortal(paso - 1),
      estimado,
      sinRespuesta: sinRespuesta(c),
      enFirma: esFirma,
      accion: requerida
        ? { requerida: true, texto: v?.requiereAccion ? v.accionCliente : esFirma ? 'Coordina tu firma en la notaría.' : 'Envíanos los documentos que te solicitamos para iniciar la transferencia.' }
        : { requerida: false, texto: `Tu trámite está en manos de ${v?.gestionACargoDe ?? 'nuestro equipo'}. Te contactaremos si necesitamos algo de ti.` },
      citaFirma: esFirma ? { fecha: c.citaFirma?.fecha ?? null, anteriores: c.citaFirma?.historial.map(h => h.fecha) ?? [] } : null,
      documentos: {
        permiteCarga,
        pendientes: permiteCarga ? pendientes.map(x => ({ id: x.t.id, nombre: x.t.nombre, observacion: x.d?.observacion ?? null })) : [],
        diferibles: permiteCarga ? req.filter(x => x.diferible).map(x => x.t.nombre.split(' (')[0]) : [],
        enRevision: !pendientes.length && req.some(x => x.d?.estado === 'POR REVISAR'),
        preguntaTercero: c.actividadId !== 'docs-incompletos',
        tercero: c.transferenciaTercero ?? null,
        lista: paraCargar.map(x => ({ id: x.t.id, nombre: x.t.nombre, obligatorio: x.t.obligatorio, diferible: x.diferible, cargable: x.pendiente || x.diferible, estado: estadoDoc(x) }))
      },
      pasos: PASOS_PORTAL.map((nombre, i) => {
        const n = i + 1
        const hecho = n < paso || finalizado
        const actual = n === paso && !finalizado
        return { nombre, estado: hecho ? 'hecho' : actual ? 'actual' : 'pendiente', fecha: hecho ? fechaFin(i) : null, tiempo: hecho ? null : tiempoPasoPortal(i) }
      }),
      notaMutacion: finalizado ? null : { radicar: tiempoPasoPortal(4), finalizar: tiempoPasoPortal(5) },
      historial: historialPortal(c)
    },
    llamada: {
      solicitada: c.solicitudPortal ? { telefono: c.solicitudPortal.telefono, franja: c.solicitudPortal.franja.split(' (')[0].toLowerCase(), dia: c.solicitudPortal.dia ?? null, juridica: c.solicitudPortal.tipo === 'JURIDICA' } : null,
      telefono: contacto?.telefono ?? '',
      motivos,
      dias: diasEntre(desde, MAX_DIAS_AGENDA, esHabil),
      franjasHoy: franjasDe(hoy()),
      franjas: FRANJAS,
      hoy: hoy()
    },
    avisos: { correo: avisos?.correo ?? null, sugerido: contacto?.correo ?? '' },
    // Para el calendario de la firma: días que las notarías no atienden (domingos y festivos) del próximo año
    noFirma: diasEntre(hoy(), 366, iso => !esDiaDeFirma(iso)),
    nodi: { nombre: contacto?.nombre?.split(' ')[0] || 'bienvenido', sugeridas: faqs.slice(0, 3).map(f => f.pregunta) },
    canales: CANALES
  }
}

// ── Acciones del locatario ──

export const solicitarLlamada = async (s: SesionPortal, e: Record<string, unknown>) => {
  const casos = await casosDeSesion(s)
  const c = casoGuia(casos)
  if (c.estado === 'DESISTIDO') throw new ErrorGastos('El trámite no está activo')
  const telefono = texto(e.telefono, 30).replace(/[^\d\s+()-]/g, '')
  if (telefono.replace(/\D/g, '').length < 7) throw new ErrorGastos('Escribe un teléfono válido.')
  const motivos = motivosDeEtapa(pasoDe(c))
  const motivo = texto(e.motivo)
  if (![...motivos.analista, ...motivos.juridica].includes(motivo)) throw new ErrorGastos('Elige el motivo de la llamada.')
  const dia = texto(e.dia, 10)
  const desde = primerDia()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || dia < desde || aDia(dia) - aDia(hoy()) > MAX_DIAS_AGENDA || !esHabil(dia)) throw new ErrorGastos('Elige un día hábil de los que muestra el calendario.')
  const franja = texto(e.franja)
  if (!franjasDe(dia).includes(franja)) throw new ErrorGastos('Elige una franja disponible.')
  const siguiente = sumarHabiles(hoy(), 1)
  // Como el prototipo: si es el siguiente día hábil, no se agenda un día (la cola lo toma igual)
  await ejecutar({ t: 'portal-solicitud', codigo: c.codigo, s: { fecha: ahora(), telefono, franja, motivo, tipo: tipoMotivo(motivo), ...(dia === siguiente ? {} : { dia }) } })
  return { ok: true }
}

export const registrarCitaFirma = async (s: SesionPortal, e: Record<string, unknown>) => {
  const casos = await casosDeSesion(s)
  const c = casoGuia(casos)
  if (c.actividadId !== 'coordinacion-firmas' && c.actividadId !== 'firma-locatario') throw new ErrorGastos('Tu trámite no está en la etapa de firma')
  const fecha = texto(e.fecha, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha < hoy()) throw new ErrorGastos('Elige una fecha de hoy en adelante.')
  if (!esDiaDeFirma(fecha)) throw new ErrorGastos('Las notarías no atienden domingos ni festivos: elige otra fecha.')
  if (aDia(fecha) - aDia(hoy()) > 366) throw new ErrorGastos('Elige una fecha dentro del próximo año.')
  // La fecha queda en todos los PRG del contrato y la notaría recibe un solo aviso (regla del reductor)
  await ejecutar({ t: 'cita-firma', codigos: casos.filter(x => x.estado !== 'DESISTIDO').map(x => x.codigo), fecha, registrada: ahora() })
  return { ok: true }
}

// Autorización de avisos (Ley 1581): vale para todo el contrato. Decisión del usuario (2026-11-22): se registra
export const activarAvisos = async (s: SesionPortal, e: Record<string, unknown>) => {
  const casos = await casosDeSesion(s)
  const correo = texto(e.correo, 255).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo)) throw new ErrorGastos('Escribe un correo válido.')
  const ya = casos.map(x => x.avisosPortal).find(Boolean)
  if (!ya && e.autorizo !== true) throw new ErrorGastos('Debes autorizar el tratamiento de datos.')
  for (const x of casos) await ejecutar({ t: 'portal-avisos', codigo: x.codigo, a: { correo, fecha: ya?.fecha ?? ahora() } })
  return { ok: true }
}

// «¿La escritura quedará a nombre de un tercero?»: cambia los documentos que se le piden
export const indicarTercero = async (s: SesionPortal, e: Record<string, unknown>) => {
  const casos = await casosDeSesion(s)
  if (typeof e.tercero !== 'boolean') throw new ErrorGastos('Indica si la escritura quedará a nombre de un tercero.')
  const si = e.tercero
  for (const x of casos.filter(y => y.estado !== 'DESISTIDO')) {
    await ejecutar({ t: 'datos', codigo: x.codigo, patch: { transferenciaTercero: si }, usuarioId: 'portal', fechaHora: ahora(), resumen: `El locatario indicó en el portal que ${si ? 'la transferencia es a un tercero' : 'no transfiere a un tercero'}` })
  }
  return { ok: true }
}

// Documentos del locatario: cada archivo con su tipo (uno de los que se le piden). Se cargan en el caso
// guía y las reglas los copian a los demás PRG del contrato
export const subirDocumentos = async (s: SesionPortal, archivos: { tipo: string, buffer: Buffer, nombre: string }[]) => {
  const casos = await casosDeSesion(s)
  const c = casoGuia(casos)
  if (!archivos.length) throw new ErrorGastos('Elige al menos un documento')
  if (!(ACT[c.actividadId].pasoPortal && ACT[c.actividadId].pasoPortal <= 2)) throw new ErrorGastos('En esta etapa los documentos se entregan a tu analista')
  const permitidos = new Set(docsSolicitados(c).filter(x => x.pendiente || x.diferible).map(x => x.t.id))
  const malo = archivos.find(a => !permitidos.has(a.tipo))
  if (malo) throw new ErrorGastos('Uno de los documentos no es de los que te pedimos')
  const recibidos: string[] = []
  for (const a of archivos) {
    await subirDocumentoPortal(c.codigo, a.tipo, { buffer: a.buffer, nombre: a.nombre })
    recibidos.push(TIPO_DOC[a.tipo]?.nombre ?? a.tipo)
  }
  return { recibidos }
}

// ── Nodi: orientador con respuestas fijas (no ve el caso) ──

const GUIAS = [
  { q: '¿Qué es un contrato de leasing?', keys: ['leasing', 'arrendamiento', 'contrato'], a: 'Es una modalidad de financiación en la que una entidad entrega el uso de un activo y, según las condiciones pactadas, el locatario puede ejercer una opción de compra. En esta plataforma acompañamos la formalización de la transferencia del inmueble al finalizar el leasing. Revisa el contrato para conocer las condiciones particulares.' },
  { q: '¿Qué significan escritura, ORIP y CTL?', keys: ['escritura', 'orip', 'ctl', 'registro'], a: 'La escritura pública formaliza la transferencia ante notaría. La ORIP (Oficina de Registro de Instrumentos Públicos) inscribe la escritura en el folio inmobiliario. El CTL es el Certificado de Tradición y Libertad, que permite consultar el estado jurídico del inmueble. Verifica en el caso cuál soporte o paso corresponde.' },
  { q: '¿Quién es el locatario?', keys: ['locatario', 'cliente', 'titular'], a: 'Es la persona natural o jurídica que celebra el contrato de leasing con la entidad financiera y usa el inmueble bajo las condiciones pactadas. Confirma la identidad y los datos de contacto en el expediente del caso.' },
  { q: '¿Qué es la opción de compra?', keys: ['opción de compra', 'opcion compra', 'ejercer compra'], a: 'Es la facultad prevista en el contrato para adquirir el inmueble al cumplir las condiciones pactadas. El valor y los requisitos dependen de cada contrato; confirma esos datos en el expediente y con el banco.' },
  { q: '¿Qué significa mutación catastral?', keys: ['mutación', 'mutacion', 'catastro', 'catastral'], a: 'Es la actualización de la información física, jurídica o económica del inmueble en el catastro. En el flujo de finalización se hace seguimiento a la solicitud y al resultado según los soportes del caso.' }
]
const normaliza = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\s]/g, ' ')
const PARADA = new Set(['que', 'como', 'cuando', 'donde', 'cual', 'quien', 'para', 'por', 'con', 'del', 'las', 'los', 'una', 'uno', 'esta', 'este', 'eso', 'hay', 'hace', 'debo', 'puedo', 'quiero', 'necesito', 'sobre', 'desde', 'hasta', 'entre', 'porque', 'hacer', 'hago', 'tengo', 'tiene', 'ser', 'es', 'son', 'fue', 'al', 'mi', 'me', 'le', 'se', 'un', 'en', 'y', 'o'])
const palabras = (s: string) => normaliza(s).split(/\s+/).filter(w => w.length > 2 && !PARADA.has(w))
const biblioteca = () => [
  ...GUIAS.map(g => ({ pregunta: g.q, respuesta: g.a, claves: g.keys })),
  ...TB_FAQ.map(f => ({ pregunta: f.pregunta, respuesta: f.respuesta, claves: [] as string[] })),
  ...TB_VERBATIM.map(v => { const nombre = ACT[v.actividadId]?.nombre ?? v.actividadId; return { pregunta: `¿Qué significa ${nombre}?`, claves: [nombre, v.actividadId, v.etapa], respuesta: `${v.queSignifica} ${v.queOcurre} Responsable: ${v.gestionACargoDe}. Acción esperada del locatario: ${v.accionCliente} Siguiente paso: ${v.proximaEtapa}.` } })
]

export const preguntarNodi = (e: Record<string, unknown>) => {
  const pregunta = texto(e.pregunta, 300)
  if (!pregunta) return { respuesta: null, relacionadas: [] }
  const q = normaliza(pregunta), tokens = palabras(q)
  const puntajes = biblioteca().map(f => {
    const titulo = normaliza(`${f.pregunta} ${f.claves.join(' ')}`).split(/\s+/), cuerpo = normaliza(f.respuesta).split(/\s+/)
    let puntos = 0
    for (const t of tokens) puntos += titulo.includes(t) ? 3 : cuerpo.includes(t) ? 1 : 0
    for (const clave of f.claves) if (q.includes(normaliza(clave))) puntos += 4
    return { ...f, puntos }
  }).sort((a, b) => b.puntos - a.puntos)
  const mejor = puntajes[0]
  if (!mejor?.puntos) return { respuesta: null, relacionadas: [] }
  return { respuesta: mejor.respuesta, relacionadas: puntajes.slice(1).filter(x => x.puntos > 0).slice(0, 2).map(x => x.pregunta) }
}

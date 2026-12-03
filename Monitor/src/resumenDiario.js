'use strict'
// Correo de cada mañana con las últimas 24 h. Sirve también de "sigo vivo": si un día no llega,
// el monitor (o la VM) está caído, porque las alertas no pueden avisar de su propia caída.
const { fechaHora } = require('./utilidades')

const partesBogota = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false
})
const ahoraEnBogota = () => {
  const p = Object.fromEntries(partesBogota.formatToParts(new Date()).map(x => [x.type, x.value]))
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour) % 24 }
}

// IPs del día: se suman las que más piden cada minuto, con tope para que el mapa no crezca sin fin
const MAXIMO_IPS = 300
const acumularIps = (estado, porIp) => {
  const { dia } = ahoraEnBogota()
  if (estado.ipsDia?.dia !== dia) estado.ipsDia = { dia, ips: {}, anterior: estado.ipsDia?.ips || {} }
  const ips = estado.ipsDia.ips
  for (const [ip, n] of Object.entries(porIp).sort((a, b) => b[1] - a[1]).slice(0, 15)) ips[ip] = (ips[ip] || 0) + n
  const lista = Object.entries(ips)
  if (lista.length > MAXIMO_IPS) estado.ipsDia.ips = Object.fromEntries(lista.sort((a, b) => b[1] - a[1]).slice(0, MAXIMO_IPS / 2))
}

const miles = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')

const armar = (estado, lectura, extra) => {
  const desde = Date.now() - 24 * 3600000
  const h = estado.historia.filter(x => x.t >= desde)
  const maximo = campo => h.reduce((m, x) => Math.max(m, x[campo] ?? -Infinity), -Infinity)
  const minimo = campo => h.reduce((m, x) => Math.min(m, x[campo] ?? Infinity), Infinity)
  const suma = campo => h.reduce((s, x) => s + (x[campo] || 0), 0)
  const alertas24 = estado.historial.filter(x => x.desde >= desde)
  const urgentes = alertas24.filter(x => x.nivel === 'urgente').length
  const activas = Object.values(estado.activas)

  // Para el correo de las 7:00 el día "de ayer" es el que ya terminó; el de hoy apenas empieza
  const ipsAyer = { ...estado.ipsDia?.anterior }
  for (const [ip, n] of Object.entries(estado.ipsDia?.ips || {})) ipsAyer[ip] = (ipsAyer[ip] || 0) + n
  const topIps = Object.entries(ipsAyer).sort((a, b) => b[1] - a[1]).slice(0, 5)

  const s = lectura?.sistema
  const seg = lectura?.seguridad
  const disco = s && !s.error ? s.discos.map(d => `${d.montaje} al ${d.pct} % (${d.libreGb} GB libres${d.inodosPct != null ? `, inodos ${d.inodosPct} %` : ''})`).join(' · ') : 'sin dato'
  const resp = seg?.respaldo
  const procesos = lectura?.pm2?.procesos || []

  const lineas = [
    activas.length ? `🟠 ${activas.length} alerta(s) activa(s) ahora: ${activas.slice(0, 5).map(a => a.titulo).join(' · ')}` : '✅ Sin alertas activas.',
    `Últimas 24 h: ${alertas24.length} alerta(s) (${urgentes} urgente(s)).`,
    h.length ? `CPU máxima ${maximo('cpu')} % · RAM disponible mínima ${miles(minimo('ram'))} MB · swap máxima ${miles(maximo('swap'))} MB.` : 'Sin mediciones en 24 h.',
    `Disco: ${disco}${extra.diasDisco != null ? `. A este ritmo se llena en ${extra.diasDisco} días` : ''}.`,
    `Peticiones: ${miles(suma('peticiones'))} · errores 5xx: ${miles(suma('s5xx'))} · intentos SSH fallidos: ${miles(suma('ssh'))}.`,
    topIps.length ? `IPs con más peticiones (ayer y hoy): ${topIps.map(([ip, n]) => `${ip} (${miles(n)}${extra.tipoIp(ip) ? `, ${extra.tipoIp(ip)}` : ''})`).join(' · ')}.` : '',
    resp && !resp.error
      ? (resp.incompleto ? `⚠️ El último respaldo quedó incompleto: ${resp.incompleto}` : `Respaldo: ${resp.ultimoCompleto ? fechaHora(resp.ultimoCompleto) : 'ninguno en el log'}${resp.partes?.length ? ` (${resp.partes.join(' · ')})` : ''}.`)
      : `Respaldo: no se pudo leer el log${resp?.error ? ` (${resp.error})` : ''}.`,
    procesos.length ? `PM2: ${procesos.map(p => `${p.nombre} ${p.estado === 'online' ? '' : `${p.estado} `}${miles(p.memoriaMb)} MB, ${p.reinicios} reinicios`).join(' · ')}.` : '',
    seg?.actualizaciones ? `Actualizaciones pendientes: ${seg.actualizaciones.total} (${seg.actualizaciones.seguridad} de seguridad)${seg.reinicioPendiente ? ' · reinicio pendiente' : ''}.` : ''
  ].filter(Boolean)

  const asunto = `[Nodex servidor] Resumen diario · ${activas.length ? `🟠 ${activas.length} alerta(s) activa(s)` : '✅ todo en orden'}`
  return { asunto, lineas }
}

// Se llama al final de cada ciclo: manda una vez por día, a la hora configurada
const quizasEnviar = async (estado, lectura, config, notificador, extra) => {
  if (config.resumenHora < 0) return false
  const { dia, hora } = ahoraEnBogota()
  if (hora !== config.resumenHora || estado.ultimoResumen === dia) return false
  // Se marca antes de enviar: si SendGrid falla no se reintenta cada minuto durante una hora
  estado.ultimoResumen = dia
  const { asunto, lineas } = armar(estado, lectura, extra)
  try { await notificador.correo(asunto, lineas) } catch (error) { console.error('[resumen]', error.message) }
  return true
}

module.exports = { acumularIps, armar, quizasEnviar }

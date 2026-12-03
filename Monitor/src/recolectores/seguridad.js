'use strict'
// Puertos expuestos, actualizaciones del sistema y el respaldo diario (respaldo-nodex.sh).
const fs = require('fs')
const { ejecutar } = require('../utilidades')

const esLocal = host => /^(127\.|\[?::1\]?$|\[?::ffff:127\.)/.test(host) || host.includes('%lo')

// Rango que el kernel usa para los puertos de salida (por defecto 32768-60999)
const rangoTemporal = () => {
  try {
    const [desde, hasta] = fs.readFileSync('/proc/sys/net/ipv4/ip_local_port_range', 'utf8').trim().split(/\s+/).map(Number)
    if (desde > 0 && hasta >= desde) return [desde, hasta]
  } catch {}
  return [32768, 60999]
}

const puertos = async config => {
  const [desde, hasta] = rangoTemporal()
  const r = await ejecutar('ss', ['-H', '-ltnu'])
  if (!r.ok) return { error: r.error }
  const vistos = new Map()
  for (const linea of r.salida.trim().split('\n')) {
    const c = linea.trim().split(/\s+/)
    if (c.length < 5) continue
    const local = c[4]
    const corte = local.lastIndexOf(':')
    const host = local.slice(0, corte)
    const puerto = Number(local.slice(corte + 1))
    if (!puerto || esLocal(host)) continue
    const clave = `${c[0]}/${puerto}`
    if (!vistos.has(clave)) vistos.set(clave, { protocolo: c[0], puerto, direccion: host, permitido: config.puertosPermitidos.includes(puerto), temporal: c[0] === 'udp' && puerto >= desde && puerto <= hasta })
  }
  return { lista: [...vistos.values()].sort((a, b) => a.puerto - b.puerto) }
}

const actualizaciones = () => {
  let texto = ''
  try { texto = fs.readFileSync('/var/lib/update-notifier/updates-available', 'utf8') } catch { return null }
  const total = Number((texto.match(/(\d+)\s+(?:updates|packages)\s+can be/) || [])[1] || 0)
  const seguridad = Number((texto.match(/(\d+)\s+(?:of these updates are|updates are)\s+(?:standard\s+)?security/) || [])[1] || 0)
  return { total, seguridad }
}

// Desde cuándo: la fecha del archivo que deja apt al instalar algo que pide reiniciar
const reinicioPendiente = () => {
  try { return fs.statSync('/var/run/reboot-required').mtimeMs } catch { return null }
}

// Las líneas del log empiezan con "2026-11-22 02:31:10"; la última de resultado dice cómo terminó
const respaldo = config => {
  let texto
  try {
    const info = fs.statSync(config.logRespaldo)
    const fd = fs.openSync(config.logRespaldo, 'r')
    const largo = Math.min(info.size, 64 * 1024)
    const buffer = Buffer.alloc(largo)
    fs.readSync(fd, buffer, 0, largo, info.size - largo)
    fs.closeSync(fd)
    texto = buffer.toString('utf8')
  } catch (error) {
    return { error: error.code || error.message }
  }
  const lineas = texto.trim().split('\n')
  const fecha = linea => new Date(`${linea.slice(0, 10)}T${linea.slice(11, 19)}-05:00`).getTime()
  const ultimoCompleto = [...lineas].reverse().find(l => l.includes('Respaldo completo'))
  const ultimoResultado = [...lineas].reverse().find(l => l.includes('Respaldo completo') || l.includes('RESPALDO INCOMPLETO'))
  // Las líneas "OK <base> <tamaño>" del día del último respaldo completo: cuánto pesó cada parte
  const dia = ultimoCompleto?.slice(0, 10)
  const partes = dia ? lineas.filter(l => l.startsWith(dia) && / OK /.test(l)).map(l => l.slice(20).replace(/^OK /, '')) : []
  return {
    ultimoCompleto: ultimoCompleto ? fecha(ultimoCompleto) : null,
    partes: [...new Set(partes)].slice(-8),
    incompleto: ultimoResultado?.includes('RESPALDO INCOMPLETO') ? ultimoResultado.slice(20).replace(/^\W+/, '') : null
  }
}

const recolectar = async config => ({
  puertos: await puertos(config),
  actualizaciones: actualizaciones(),
  reinicioPendiente: reinicioPendiente(),
  respaldo: respaldo(config)
})

module.exports = { recolectar }

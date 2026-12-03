'use strict'
// Cálculos sobre las últimas 24 h de mediciones (estado.historia, una por minuto).

// Días hasta llenar el disco al ritmo de las últimas horas. Se compara contra lo más viejo que haya
// (hasta 24 h) para que el respaldo de las 02:30 o un npm run build, que ocupan y luego liberan, no cuenten.
// null: menos de 12 h de datos, o el disco no está creciendo de verdad (menos de 0,5 GB).
const diasParaLlenar = (historia, libreAhora) => {
  const conDato = historia.filter(h => Number.isFinite(h.libre))
  const primero = conDato[0]
  if (!primero || !Number.isFinite(libreAhora)) return null
  const horas = (Date.now() - primero.t) / 3600000
  const usado = primero.libre - libreAhora
  if (horas < 12 || usado < 0.5) return null
  return Math.max(0, Math.round(libreAhora / (usado / horas) / 24))
}

// Memoria de un proceso de PM2 hace unas horas (la medición más cercana a ese momento)
const memoriaHace = (historia, nombre, horas) => {
  const momento = Date.now() - horas * 3600000
  const h = historia.find(x => x.t >= momento - 30 * 60000 && x.mem?.[nombre] !== undefined)
  return h && h.t <= momento + 30 * 60000 ? h.mem[nombre] : null
}

module.exports = { diasParaLlenar, memoriaHace }

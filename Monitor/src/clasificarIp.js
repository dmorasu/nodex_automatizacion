'use strict'
// Dice qué es una IP que hace muchas peticiones: buscador verificado, escáner de internet, robot,
// programa automático, sondeo de fallas o prueba de contraseñas. Usa lo que pidió (log de Nginx) y
// su nombre en el DNS. Un buscador se da por verificado solo si el nombre inverso es del buscador
// Y ese nombre apunta de vuelta a la misma IP: cualquiera puede escribir "Googlebot" en el user-agent.
const { Resolver } = require('dns').promises

const resolver = new Resolver({ timeout: 2000, tries: 1 })
const DNS_HORAS = 24
const CLASE_HORAS = 1
const cacheDns = new Map()
const ultimas = new Map()

const BUSCADORES = [
  [/\.googlebot\.com$|\.google\.com$/, 'Google', /googlebot|google-inspectiontool|googleother|adsbot-google|mediapartners-google/i],
  [/\.search\.msn\.com$/, 'Bing', /bingbot|bingpreview|msnbot|adidxbot/i],
  [/\.applebot\.apple\.com$/, 'Apple', /applebot/i],
  [/\.crawl\.yahoo\.net$/, 'Yahoo', /slurp/i],
  [/\.yandex\.(ru|net|com)$/, 'Yandex', /yandex/i],
  [/\.crawl\.baidu\.(com|jp)$/, 'Baidu', /baiduspider/i]
]
// Servicios que recorren todo internet buscando servicios expuestos (reconocimiento, no ataque directo)
const ESCANER_DNS = /censys-scanner\.com$|shodan\.io$|shadowserver\.org$|binaryedge\.ninja$|internet-measurement\.com$|stretchoid\.com$|onyphe\.net$|criminalip\.com$|recyber\.net$|alphastrike\.io$|leakix\.net$|internettl\.org$/i
const ESCANER_UA = /censys|shodan|expanse|zgrab|masscan|nmap|nuclei|l9explore|leakix|internet-measurement|criminalip|netcraft|odin\.io|nikto|sqlmap|wpscan|dirbuster|gobuster|ffuf/i
const NUBES = [
  [/googleusercontent\.com$/, 'Google Cloud'],
  [/amazonaws\.com$/, 'AWS'],
  [/cloudapp\.(azure\.com|net)$/, 'Azure'],
  [/linode(usercontent)?\.com$|akamaitechnologies\.com$/, 'Linode/Akamai'],
  [/vultrusercontent\.com$|vultr\.com$/, 'Vultr'],
  [/your-server\.de$|hetzner\.(com|de)$/, 'Hetzner'],
  [/ovh\.(net|com|ca)$|ip-\d+-\d+-\d+\.(eu|net|us)$/, 'OVH'],
  [/contaboserver\.net$/, 'Contabo'],
  [/oraclecloud\.com$|oraclevcn\.com$/, 'Oracle Cloud'],
  [/digitalocean\.com$/, 'DigitalOcean']
]
const PROGRAMA_UA = /python-requests|python-urllib|aiohttp|httpx|go-http-client|^curl\/|wget|^java\/|okhttp|libwww|node-fetch|axios|undici|scrapy|headlesschrome|phantomjs|^ruby|guzzlehttp/i
const ROBOT_UA = /([a-z0-9_.-]*(?:bot|crawler|spider)[a-z0-9_.-]*)/i

const nombreInverso = async ip => {
  const guardado = cacheDns.get(ip)
  if (guardado && Date.now() - guardado.t < DNS_HORAS * 3600000) return guardado
  let nombre = null
  let confirmado = false
  try {
    nombre = (await resolver.reverse(ip))[0] || null
    if (nombre) {
      const familia = ip.includes(':') ? 'resolve6' : 'resolve4'
      confirmado = (await resolver[familia](nombre)).includes(ip)
    }
  } catch {}
  const resultado = { t: Date.now(), nombre, confirmado }
  cacheDns.set(ip, resultado)
  return resultado
}

const mayores = (mapa, n) => Object.entries(mapa).sort((a, b) => b[1] - a[1]).slice(0, n)

const conocida = (ip, config) => config.ipsConocidas.some(c => ip === c || (c.endsWith('.') && ip.startsWith(c)))

// clase: conocida | buscador | falso | sondeo | login | escaner | robot | programa | desconocido
const clasificar = async (ip, n, d, config) => {
  const dns = await nombreInverso(ip)
  const nombre = (dns.nombre || '').toLowerCase().replace(/\.$/, '')
  const agente = mayores(d.agentes, 1)[0]?.[0] || ''
  const nube = NUBES.find(([patron]) => patron.test(nombre))?.[1]
  const buscadorDns = BUSCADORES.find(([patron]) => patron.test(nombre))
  const buscadorUa = BUSCADORES.find(([, , ua]) => ua.test(agente))

  let clase, etiqueta
  if (conocida(ip, config)) [clase, etiqueta] = ['conocida', 'IP conocida']
  else if (buscadorDns && dns.confirmado) [clase, etiqueta] = ['buscador', `Buscador verificado (${buscadorDns[1]})`]
  else if (buscadorUa) [clase, etiqueta] = ['falso', `Se hace pasar por el robot de ${buscadorUa[1]}`]
  else if (d.sondeos > 0 || (d.e404 >= 30 && d.e404 / n >= 0.5)) [clase, etiqueta] = ['sondeo', 'Sondeo de fallas']
  else if (d.logins >= 20) [clase, etiqueta] = ['login', 'Prueba de contraseñas']
  else if (ESCANER_DNS.test(nombre) || ESCANER_UA.test(agente)) [clase, etiqueta] = ['escaner', 'Escáner de internet']
  else if (ROBOT_UA.test(agente)) [clase, etiqueta] = ['robot', `Robot declarado: ${ROBOT_UA.exec(agente)[1].slice(0, 30)}`]
  else if (!agente || PROGRAMA_UA.test(agente)) [clase, etiqueta] = ['programa', 'Programa automático']
  else [clase, etiqueta] = ['desconocido', 'Sin identificar']

  const codigos = mayores(d.codigos, 4).map(([c, k]) => `${c}×${k}`).join(' · ')
  const rutas = mayores(d.rutas, 4).map(([r, k]) => `${r} ×${k}`).join(' · ')
  const sugerencia = {
    sondeo: 'Busca archivos o paneles que Nodex no tiene. Se puede bloquear en el NSG de Azure.',
    login: 'Muchos POST al inicio de sesión. Bloquear la IP en el NSG de Azure.',
    falso: 'Dice ser un buscador pero el DNS no lo confirma. Tratarlo como robot desconocido.',
    escaner: 'Reconocimiento: lista lo que está expuesto. No entra, pero conviene no darle información.',
    robot: 'Se identifica como robot. Si no interesa, se puede bloquear por user-agent en Nginx.',
    programa: 'Un script, no un navegador. Si no es una integración propia, bloquearla.',
    desconocido: 'Parece un navegador. Si es de la oficina, agregarla en "IP conocida".',
    conocida: 'Está en las IP conocidas: probablemente es la oficina usando Nodex.'
  }[clase] || ''

  const detalle = [
    `${etiqueta}.`,
    `DNS: ${nombre || 'sin nombre'}${nube ? ` (${nube})` : ''}${nombre && !dns.confirmado ? ', sin confirmar' : ''}.`,
    `Programa: ${agente || 'no dice'}.`,
    `Respuestas: ${codigos}.`,
    `Rutas: ${rutas}.`,
    sugerencia
  ].filter(Boolean).join(' ')

  const resultado = { clase, etiqueta, detalle }
  ultimas.set(ip, { ...resultado, t: Date.now() })
  return resultado
}

// Clasifica las IPs del ciclo que pasaron el umbral (pocas: las lecturas de DNS tienen tope de 2 s)
const clasificarVarias = async (porIp, detalle, minimo, config) => {
  const resultado = {}
  const ips = Object.entries(porIp).filter(([, n]) => n >= minimo).sort((a, b) => b[1] - a[1]).slice(0, 10)
  await Promise.all(ips.map(async ([ip, n]) => {
    try { resultado[ip] = await clasificar(ip, n, detalle[ip], config) } catch (error) { console.error('[clasificarIp]', ip, error.message) }
  }))
  return resultado
}

// Para la tabla del panel: lo último que se supo de cada IP en la última hora
const etiquetaReciente = ip => {
  const u = ultimas.get(ip)
  return u && Date.now() - u.t < CLASE_HORAS * 3600000 ? { clase: u.clase, etiqueta: u.etiqueta } : null
}

const limpiar = () => {
  const ahora = Date.now()
  for (const [ip, v] of cacheDns) if (ahora - v.t > DNS_HORAS * 3600000) cacheDns.delete(ip)
  for (const [ip, v] of ultimas) if (ahora - v.t > CLASE_HORAS * 3600000) ultimas.delete(ip)
}

module.exports = { clasificarVarias, etiquetaReciente, limpiar }

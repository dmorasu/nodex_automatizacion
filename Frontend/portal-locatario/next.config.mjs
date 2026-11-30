/** @type {import('next').NextConfig} */
const nextConfig = {
  // Sin el encabezado X-Powered-By (no anunciar con qué está hecha la app)
  poweredByHeader: false,
  // Sin el AGENTS.md que next dev crea en la carpeta
  agentRules: false,
  // Para abrir el portal desde otro computador de la red en `next dev` (sin esto Next 16 bloquea los
  // scripts y la página no se hidrata). Solo afecta al modo desarrollo; si el Mac cambia de IP, actualizarla
  allowedDevOrigins: ['192.168.4.196', '*.local'],
  // Portal público: no se deja embeber en otro sitio ni adivinar tipos de contenido
  async headers() {
    return [{
      source: '/:ruta*',
      headers: [
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'same-origin' }
      ]
    }]
  }
}

export default nextConfig

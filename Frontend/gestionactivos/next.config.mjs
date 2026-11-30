/** @type {import('next').NextConfig} */
const nextConfig = {
  // Sin el encabezado X-Powered-By (no anunciar con qué está hecha la app)
  poweredByHeader: false,
  // Next 16 en modo dev bloquea los scripts y la recarga en caliente si se entra
  // por un host distinto de localhost: sin esto, desde otro computador de la red
  // la página se queda cargando. Solo afecta a `next dev`.
  allowedDevOrigins: ['192.168.4.196', '*.local']
}

export default nextConfig

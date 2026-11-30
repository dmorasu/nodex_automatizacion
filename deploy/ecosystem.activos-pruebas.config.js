// PM2 · Nodex Gestión de Activos (PRUEBAS, base nodex_do). Instalación aparte de la producción:
// carpeta /home/desarrolloti/nodex_activos_pruebas, rama activos/base, Redis base 7, modo ensayo.
// Uso, desde la raíz de esa carpeta en el servidor:
//   pm2 start deploy/ecosystem.activos-pruebas.config.js
//   pm2 save
// Puertos (solo 127.0.0.1): API 9200 · API del portal 9201 · Gestión de Activos 9204 · Portal 9205.
// Los nombres empiezan por "pruebas-" para no confundirlos con los nodex-* de producción.
const path = require('path')
const raiz = path.join(__dirname, '..')

module.exports = {
  apps: [
    {
      name: 'pruebas-api',
      cwd: path.join(raiz, 'Backend'),
      script: 'dist/index.js',
      // Una sola instancia: los programadores y cachés viven en memoria
      instances: 1,
      exec_mode: 'fork',
      env: { NODE_ENV: 'production', PORT: 9200 }
    },
    {
      // Correos de Trámites y Gastos que se disparan desde los casos (en modo ensayo van solo a CORREO_ENSAYO)
      name: 'pruebas-worker',
      cwd: path.join(raiz, 'Backend'),
      script: 'dist/workers/notificacionesWorker.js',
      instances: 1,
      exec_mode: 'fork',
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'pruebas-worker-activos',
      cwd: path.join(raiz, 'Backend'),
      script: 'dist/workers/activosWorker.js',
      instances: 1,
      exec_mode: 'fork',
      env: { NODE_ENV: 'production' }
    },
    {
      // API del portal del locatario: escucha solo en 127.0.0.1 y no se publica en Nginx
      name: 'pruebas-portal-api',
      cwd: path.join(raiz, 'Backend'),
      script: 'dist/portalLocatario.js',
      instances: 1,
      exec_mode: 'fork',
      env: { NODE_ENV: 'production', PORTAL_LOCATARIO_PORT: 9201 }
    },
    {
      name: 'pruebas-gestionactivos',
      cwd: path.join(raiz, 'Frontend/gestionactivos'),
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p 9204 -H 127.0.0.1',
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'pruebas-portal-app',
      cwd: path.join(raiz, 'Frontend/portal-locatario'),
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p 9205 -H 127.0.0.1',
      env: { NODE_ENV: 'production' }
    }
  ]
}

// Pruebas de aceptación de las reglas de Finalizaciones Leasing Inmuebles (las del prototipo, sin cambios).
// Se empaquetan con esbuild, como en el prototipo (usan await suelto e imports que tsc no acepta).
// El paquete va a la carpeta temporal del sistema: escribirlo dentro de Backend/ haría que nodemon
// reiniciara el backend en cada corrida.
//   npm run test:activos                 → probar-asignacion (la que exige el manual)
//   npm run test:activos -- dominio      → otra prueba del prototipo (probar-dominio)
//   npm run test:activos -- "migracion:<ruta del Excel de la base>"   → probar-migracion con ese archivo
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const salida = fs.mkdtempSync(path.join(os.tmpdir(), 'pruebas-activos-'))
const pedidas = process.argv.slice(2)
// «nombre:argumento» le pasa el argumento a la prueba (la de migración recibe la ruta del Excel)
const pruebas = pedidas.length
  ? pedidas.map(p => { const [nombre, ...resto] = p.split(':'); return { nombre: `probar-${nombre}`, args: resto.length ? [resto.join(':')] : [] } })
  : [{ nombre: 'probar-asignacion', args: [] }]

let fallo = false
for (const { nombre: prueba, args } of pruebas) {
  const archivo = path.join(salida, `${prueba}.mjs`)
  await build({
    entryPoints: [path.join(aqui, `${prueba}.ts`)],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: archivo,
    loader: { '.json': 'json' },
    // jszip se resuelve desde node_modules del backend
    nodePaths: [path.resolve(aqui, '../../../../../node_modules')],
    logLevel: 'warning'
  })
  console.log(`\n▶ ${prueba}`)
  try {
    execFileSync(process.execPath, [archivo, ...args], { stdio: 'inherit' })
  } catch {
    fallo = true
  }
}
fs.rmSync(salida, { recursive: true, force: true })
process.exit(fallo ? 1 : 0)

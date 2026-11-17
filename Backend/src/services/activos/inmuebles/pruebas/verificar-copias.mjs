// Las reglas de Inmuebles existen en dos lugares: aquí (Backend/.../inmuebles/lib) y en la app
// (Frontend/gestionactivos/lib/inmuebles, desde la etapa 2e). Deben ser idénticas para que la
// pantalla y el servidor nunca digan cosas distintas. Este script lo comprueba archivo por archivo.
//   npm run verificar:activos                         → backend contra la app (si ya tiene la copia)
//   npm run verificar:activos -- "<ruta del prototipo>"  → además contra el prototipo del coordinador
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const base = path.resolve(aqui, '../lib')
const app = path.resolve(aqui, '../../../../../../Frontend/gestionactivos/lib/inmuebles')
const prototipo = process.argv[2] ? path.join(process.argv[2], 'lib') : null

// lib/datos/store.tsx es la capa que reemplaza el servidor: no se copia
const IGNORAR = new Set(['datos/store.tsx'])

const archivos = dir => {
  const salida = []
  const recorrer = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) recorrer(p)
      else salida.push(path.relative(dir, p))
    }
  }
  recorrer(dir)
  return salida.filter(f => !IGNORAR.has(f)).sort()
}
const huella = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')

const comparar = (nombre, otra) => {
  if (!fs.existsSync(otra)) {
    console.log(`– ${nombre}: no existe ${otra} (se omite)`)
    return true
  }
  const a = archivos(base)
  const b = archivos(otra)
  const faltan = a.filter(f => !b.includes(f))
  const sobran = b.filter(f => !a.includes(f))
  const distintos = a.filter(f => b.includes(f) && huella(path.join(base, f)) !== huella(path.join(otra, f)))
  const ok = !faltan.length && !sobran.length && !distintos.length
  console.log(`${ok ? '✔' : '✘'} ${nombre}: ${a.length} archivos${ok ? ' idénticos' : ''}`)
  for (const f of faltan) console.log(`   falta allá: ${f}`)
  for (const f of sobran) console.log(`   sobra allá: ${f}`)
  for (const f of distintos) console.log(`   distinto:   ${f}`)
  return ok
}

const resultados = [comparar('App (Frontend/gestionactivos)', app)]
if (prototipo) resultados.push(comparar('Prototipo del coordinador', prototipo))
process.exit(resultados.every(Boolean) ? 0 : 1)

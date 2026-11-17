import 'dotenv/config'
import * as XLSX from 'xlsx'
import { Transaction } from 'sequelize'
import { db } from '../config/db'
import { moduloActivosEncendido } from '../services/activos/constantes'

// =====================================
// CATÁLOGOS DE GESTIÓN DE ACTIVOS DESDE LAS TABLAS DE REFERENCIA
// Lee el Excel «Tablas de referencia para Tecnologia.xlsx» desde su ruta (no se sube a git) y carga:
//   · nucleo_notarias (hoja «Notarías»): enlazadas al municipio de Nodex y a la entidad «Notaría»
//   · nucleo_festivos (hoja «Festivos»)
//   · activos_comerciales (hoja «Comerciales»), con su banco según el dominio del correo
//   · Municipios: abreviatura (hoja «Municipios») y código DANE (los 5 primeros dígitos del ID de
//     sus notarías; la hoja de municipios no lo trae)
// Solo inserta lo que falta y solo llena los datos vacíos: lo que ya se editó en la app no se pisa.
// Necesita MODULO_ACTIVOS=si y las tablas del módulo creadas (arrancar el backend una vez).
//
//   Revisar sin cambiar nada:  TS_NODE_TRANSPILE_ONLY=1 npx ts-node src/scripts/cargarCatalogosActivos.ts "<ruta del Excel>"
//   Aplicar los cambios:       TS_NODE_TRANSPILE_ONLY=1 npx ts-node src/scripts/cargarCatalogosActivos.ts "<ruta del Excel>" --aplicar
// =====================================

const APLICAR = process.argv.includes('--aplicar')
const RUTA = process.argv.slice(2).find(a => !a.startsWith('--'))

type Fila = Record<string, unknown>

// Mayúsculas, sin tildes ni signos: «Amagá» y «AMAGA» son el mismo municipio
const normalizar = (texto: unknown) => String(texto ?? '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()

const texto = (valor: unknown, largo: number) => {
  const limpio = String(valor ?? '').replace(/\s+/g, ' ').trim()
  return limpio ? limpio.slice(0, largo) : null
}

const leerHoja = (libro: XLSX.WorkBook, nombre: string): Fila[] => {
  const hoja = libro.Sheets[nombre]
  if (!hoja) throw new Error(`El Excel no tiene la hoja «${nombre}»`)
  return XLSX.utils.sheet_to_json<Fila>(hoja, { defval: '' })
}

// Las fechas llegan como número de serie de Excel (o como texto AAAA-MM-DD)
const fechaDeExcel = (valor: unknown) => {
  if (typeof valor === 'number') {
    const f = XLSX.SSF.parse_date_code(valor)
    return f ? `${f.y}-${String(f.m).padStart(2, '0')}-${String(f.d).padStart(2, '0')}` : null
  }
  const t = String(valor ?? '').trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null
}

const muestra = (lista: string[], cuantos = 15) =>
  lista.slice(0, cuantos).map(x => `     · ${x}`).join('\n') + (lista.length > cuantos ? `\n     … y ${lista.length - cuantos} más` : '')

const verificarTablas = async () => {
  const qi = db.getQueryInterface()
  for (const tabla of ['nucleo_notarias', 'nucleo_festivos', 'activos_comerciales']) {
    try {
      await qi.describeTable(tabla)
    } catch {
      throw new Error(`No existe la tabla ${tabla}: arranque el backend una vez con MODULO_ACTIVOS=si para crearla`)
    }
  }
  const municipios = await qi.describeTable('Municipios')
  if (!municipios.codigoDane || !municipios.abreviatura) {
    throw new Error('Municipios no tiene codigoDane/abreviatura: arranque el backend una vez para agregarlas')
  }
}

// ── Municipios de Nodex por nombre y departamento (en desarrollo hay copias: se guardan todas) ──
type Municipio = { id: number, nombreMunicipio: string, departamento: string, codigoDane: string | null, abreviatura: string | null }

// Nombres de las tablas de referencia (los de la Superintendencia de Notariado) → nombre oficial
// del DANE que usa Nodex. No se busca «solo por nombre»: casa mal (Pueblo Rico de Antioquia es
// Pueblorrico; el de Risaralda es otro municipio)
const DEPARTAMENTOS_EQUIVALENTES: Record<string, string> = {
  'SAN ANDRES': 'ARCHIPIELAGO DE SAN ANDRES PROVIDENCIA Y SANTA CATALINA',
  'SAN ANDRES PROVIDENCIA Y SANTA CATALINA': 'ARCHIPIELAGO DE SAN ANDRES PROVIDENCIA Y SANTA CATALINA'
}
const MUNICIPIOS_EQUIVALENTES: Record<string, string> = {
  'BOLIVAR|ANTIOQUIA': 'CIUDAD BOLIVAR',
  'CARMEN DEL VIBORAL|ANTIOQUIA': 'EL CARMEN DE VIBORAL',
  'DON MATIAS|ANTIOQUIA': 'DONMATIAS',
  'PUEBLO RICO|ANTIOQUIA': 'PUEBLORRICO',
  'SAN ANDRES|ANTIOQUIA': 'SAN ANDRES DE CUERQUIA',
  'SAN PEDRO DE BELMIRA|ANTIOQUIA': 'BELMIRA',
  'SAN VICENTE|ANTIOQUIA': 'SAN VICENTE FERRER',
  'SANTUARIO|ANTIOQUIA': 'EL SANTUARIO',
  'BOGOTA|BOGOTA D C': 'BOGOTA D C',
  'CARMEN DE BOLIVAR|BOLIVAR': 'EL CARMEN DE BOLIVAR',
  'CARTAGENA|BOLIVAR': 'CARTAGENA DE INDIAS',
  'MARIALABAJA|BOLIVAR': 'MARIA LA BAJA',
  'MOMPOS|BOLIVAR': 'SANTA CRUZ DE MOMPOX',
  'RIOVIEJO|BOLIVAR': 'RIO VIEJO',
  'LOPEZ MICAY|CAUCA': 'LOPEZ DE MICAY',
  'PATIA EL BORDO|CAUCA': 'PATIA',
  'PIENDAMO|CAUCA': 'PIENDAMO TUNIA',
  'LA PAZ ROBLES|CESAR': 'LA PAZ',
  'ALTO BAUDO PIE DE PATO|CHOCO': 'ALTO BAUDO',
  'BAHIA SOLANO MUTIS|CHOCO': 'BAHIA SOLANO',
  'BAJO BAUDO PIZARRO|CHOCO': 'BAJO BAUDO',
  'BOJAYA BELLAVISTA|CHOCO': 'BOJAYA',
  'PURISIMA|CORDOBA': 'PURISIMA DE LA CONCEPCION',
  'GUATAVITA SOPO|CUNDINAMARCA': 'GUATAVITA',
  'UBATE|CUNDINAMARCA': 'VILLA DE SAN DIEGO DE UBATE',
  'PUERTO INIRIDA|GUAINIA': 'INIRIDA',
  'SAN JOSE DE ISNOS|HUILA': 'ISNOS',
  'ARIGUANI EL DIFICIL|MAGDALENA': 'ARIGUANI',
  'LOS ANDES SOTOMAYOR|NARINO': 'LOS ANDES',
  'SAN JOSE DE ALBAN|NARINO': 'ALBAN',
  'TUMACO|NARINO': 'SAN ANDRES DE TUMACO',
  'CUCUTA|NORTE DE SANTANDER': 'SAN JOSE DE CUCUTA',
  'SALAZAR DE LAS PALMAS|NORTE DE SANTANDER': 'SALAZAR',
  'VILLACARO|NORTE DE SANTANDER': 'VILLA CARO',
  'EL CARMEN|SANTANDER': 'EL CARMEN DE CHUCURI',
  'SINCE|SUCRE': 'SAN LUIS DE SINCE',
  'TOLU|SUCRE': 'SANTIAGO DE TOLU',
  'TOLUVIEJO|SUCRE': 'SAN JOSE DE TOLUVIEJO',
  'MARIQUITA|TOLIMA': 'SAN SEBASTIAN DE MARIQUITA',
  'BUGA|VALLE DEL CAUCA': 'GUADALAJARA DE BUGA',
  'DARIEN CALIMA|VALLE DEL CAUCA': 'CALIMA',
  'LA FLORIDA|VALLE DEL CAUCA': 'FLORIDA',
  'LA PRADERA|VALLE DEL CAUCA': 'PRADERA'
}

const indexarMunicipios = (municipios: Municipio[]) => {
  const porNombreYDepto = new Map<string, Municipio[]>()
  for (const m of municipios) {
    const clave = `${normalizar(m.nombreMunicipio)}|${normalizar(m.departamento)}`
    porNombreYDepto.set(clave, [...(porNombreYDepto.get(clave) ?? []), m])
  }
  // Equivalencias cuyo nombre oficial no está en Nodex (se informan: hay que corregir la tabla)
  const equivalenciasRotas = Object.entries(MUNICIPIOS_EQUIVALENTES)
    .filter(([origen, destino]) => !porNombreYDepto.has(`${destino}|${DEPARTAMENTOS_EQUIVALENTES[origen.split('|')[1]] ?? origen.split('|')[1]}`))
    .map(([origen, destino]) => `${origen} → ${destino}`)
  const buscar = (municipio: unknown, departamento: unknown): Municipio[] => {
    const depto = normalizar(departamento)
    const deptoNodex = DEPARTAMENTOS_EQUIVALENTES[depto] ?? depto
    const nombre = normalizar(municipio)
    const nombreNodex = MUNICIPIOS_EQUIVALENTES[`${nombre}|${depto}`] ?? nombre
    return porNombreYDepto.get(`${nombreNodex}|${deptoNodex}`) ?? []
  }
  return { buscar, equivalenciasRotas }
}

const principal = async () => {
  if (!RUTA) throw new Error('Falta la ruta del Excel de tablas de referencia')
  if (!moduloActivosEncendido()) throw new Error('MODULO_ACTIVOS no es «si» en el .env de esta carpeta')
  await db.authenticate()
  await verificarTablas()

  const libro = XLSX.readFile(RUTA)
  console.log(APLICAR ? '>>> APLICANDO CAMBIOS\n' : '>>> SOLO REVISIÓN (agregue --aplicar para guardar)\n')

  const [municipios] = await db.query(`SELECT id, "nombreMunicipio", departamento, "codigoDane", abreviatura FROM "Municipios"`) as [Municipio[], unknown]
  const { buscar: buscarMunicipio, equivalenciasRotas } = indexarMunicipios(municipios)
  if (equivalenciasRotas.length) console.log(`⚠️ Equivalencias de municipios que no existen en Nodex:\n${muestra(equivalenciasRotas)}\n`)

  // ── Notarías ──
  const [[entidadNotaria]] = await db.query(`SELECT id, "nombreEntidad" FROM "Entidades" WHERE TRANSLATE(UPPER(TRIM("nombreEntidad")), 'ÁÉÍÓÚ', 'AEIOU') = 'NOTARIA' ORDER BY id LIMIT 1`) as [{ id: number }[], unknown]
  const [notariasExistentes] = await db.query(`SELECT codigo FROM nucleo_notarias`) as [{ codigo: string }[], unknown]
  const yaEstan = new Set(notariasExistentes.map(n => n.codigo))

  const notariasNuevas: Record<string, unknown>[] = []
  const sinMunicipio: string[] = []
  const danePorMunicipio = new Map<number, Set<string>>()
  for (const fila of leerHoja(libro, 'Notarías')) {
    const codigo = String(fila['ID'] ?? '').trim()
    if (!codigo || !texto(fila['NOMBRE'], 200)) continue
    const encontrados = buscarMunicipio(fila['MUNICIPIO'], fila['DEPARTAMENTO'])
    if (!encontrados.length) sinMunicipio.push(`${fila['NOMBRE']} (${fila['MUNICIPIO']}, ${fila['DEPARTAMENTO']})`)
    // El código DANE del municipio son los 5 primeros dígitos del ID de la notaría
    if (/^\d{9}$/.test(codigo)) {
      for (const m of encontrados) danePorMunicipio.set(m.id, new Set([...(danePorMunicipio.get(m.id) ?? []), codigo.slice(0, 5)]))
    }
    if (yaEstan.has(codigo)) continue
    yaEstan.add(codigo)
    notariasNuevas.push({
      codigo,
      nombre: texto(fila['NOMBRE'], 200),
      municipio_id: encontrados.length ? Math.min(...encontrados.map(m => m.id)) : null,
      municipio_nombre: texto(fila['MUNICIPIO'], 100),
      departamento: texto(fila['DEPARTAMENTO'], 100),
      regional: texto(fila['REGIONAL'], 100),
      telefonos: texto(fila['TELÉFONOS'], 200),
      correo: texto(fila['CORREO'], 200),
      direccion: texto(fila['DIRECCIÓN'], 300),
      horario: texto(fila['HORARIO'], 200),
      notario: texto(fila['NOTARIO'], 200),
      entidad_id: entidadNotaria?.id ?? null
    })
  }
  console.log(`Notarías: ${notariasNuevas.length} nuevas, ${notariasExistentes.length} ya estaban`)
  console.log(`   Entidad de Trámites: ${entidadNotaria ? `«Notaría» (id ${entidadNotaria.id})` : 'NO EXISTE «Notaría» en Entidades: quedan sin entidad'}`)
  if (sinMunicipio.length) console.log(`   ⚠️ ${sinMunicipio.length} sin municipio de Nodex (quedan con el texto para revisarlas):\n${muestra(sinMunicipio)}`)

  // ── Municipios: abreviatura y código DANE (solo donde están vacíos) ──
  const abreviaturaPorMunicipio = new Map<number, string>()
  const municipiosSinCasar: string[] = []
  for (const fila of leerHoja(libro, 'Municipios')) {
    const abreviatura = texto(fila['ABREVIATURA'], 10)
    if (!abreviatura) continue
    const encontrados = buscarMunicipio(fila['MUNICIPIO'], fila['DEPARTAMENTO'])
    if (!encontrados.length) municipiosSinCasar.push(`${fila['MUNICIPIO']} (${fila['DEPARTAMENTO']})`)
    for (const m of encontrados) abreviaturaPorMunicipio.set(m.id, abreviatura)
  }
  const daneEnConflicto: string[] = []
  const cambiosMunicipio: { id: number, codigoDane?: string, abreviatura?: string }[] = []
  for (const m of municipios) {
    const cambio: { id: number, codigoDane?: string, abreviatura?: string } = { id: m.id }
    const danes = [...(danePorMunicipio.get(m.id) ?? [])]
    const conflicto = `${m.nombreMunicipio} (${m.departamento}): ${danes.join(', ')}`
    if (danes.length > 1) { if (!daneEnConflicto.includes(conflicto)) daneEnConflicto.push(conflicto) }
    else if (danes.length === 1 && !m.codigoDane) cambio.codigoDane = danes[0]
    const abreviatura = abreviaturaPorMunicipio.get(m.id)
    if (abreviatura && !m.abreviatura) cambio.abreviatura = abreviatura
    if (cambio.codigoDane || cambio.abreviatura) cambiosMunicipio.push(cambio)
  }
  const conDane = municipios.filter(m => m.codigoDane || danePorMunicipio.get(m.id)?.size === 1).length
  console.log(`\nMunicipios (${municipios.length} en Nodex): ${cambiosMunicipio.filter(c => c.codigoDane).length} reciben código DANE, ${cambiosMunicipio.filter(c => c.abreviatura).length} reciben abreviatura`)
  console.log(`   Con código DANE al terminar: ${conDane} (los demás no tienen notaría en la hoja)`)
  if (municipiosSinCasar.length) console.log(`   ⚠️ ${municipiosSinCasar.length} filas de la hoja «Municipios» sin municipio de Nodex:\n${muestra(municipiosSinCasar)}`)
  if (daneEnConflicto.length) console.log(`   ⚠️ ${daneEnConflicto.length} con notarías de códigos DANE distintos (no se llenan):\n${muestra(daneEnConflicto)}`)

  // ── Festivos ──
  const [festivosExistentes] = await db.query(`SELECT fecha::text AS fecha FROM nucleo_festivos`) as [{ fecha: string }[], unknown]
  const fechasYa = new Set(festivosExistentes.map(f => f.fecha))
  const festivosNuevos: { fecha: string }[] = []
  const fechasMalas: string[] = []
  for (const fila of leerHoja(libro, 'Festivos')) {
    const fecha = fechaDeExcel(fila['FECHA'])
    if (!fecha) { if (String(fila['FECHA'] ?? '').trim()) fechasMalas.push(String(fila['FECHA'])); continue }
    if (fechasYa.has(fecha)) continue
    fechasYa.add(fecha)
    festivosNuevos.push({ fecha })
  }
  const anios = [...new Set(festivosNuevos.map(f => f.fecha.slice(0, 4)))].sort()
  console.log(`\nFestivos: ${festivosNuevos.length} nuevos${anios.length ? ` (${anios.join(', ')})` : ''}, ${festivosExistentes.length} ya estaban`)
  if (fechasMalas.length) console.log(`   ⚠️ ${fechasMalas.length} fechas que no se entienden:\n${muestra(fechasMalas)}`)

  // ── Comerciales: el banco sale del dominio del correo ──
  const [bancos] = await db.query(`SELECT id, nombre FROM gastos_clientes_empresariales`) as [{ id: number, nombre: string }[], unknown]
  const bancoDe = (correo: string | null) => {
    const dominio = correo?.split('@')[1]?.toLowerCase() ?? ''
    return bancos.find(b => dominio.includes(normalizar(b.nombre).toLowerCase().replace(/ /g, ''))) ?? null
  }
  const [comercialesExistentes] = await db.query(`SELECT codigo FROM activos_comerciales`) as [{ codigo: string }[], unknown]
  const comercialesYa = new Set(comercialesExistentes.map(c => c.codigo))
  const comercialesNuevos: Record<string, unknown>[] = []
  const sinBanco: string[] = []
  for (const fila of leerHoja(libro, 'Comerciales')) {
    const codigo = texto(fila['ID'], 30)
    const nombre = texto(fila['NOMBRE'], 200)
    if (!codigo || !nombre || comercialesYa.has(codigo)) continue
    comercialesYa.add(codigo)
    const correo = texto(fila['CORREO'], 200)?.toLowerCase() ?? null
    const banco = bancoDe(correo)
    if (!banco) sinBanco.push(`${nombre} <${correo ?? 'sin correo'}>`)
    comercialesNuevos.push({ codigo, nombre, correo, cliente_empresarial_id: banco?.id ?? null })
  }
  const porBanco = new Map<string, number>()
  for (const c of comercialesNuevos) {
    const banco = bancos.find(b => b.id === c.cliente_empresarial_id)?.nombre ?? 'sin banco'
    porBanco.set(banco, (porBanco.get(banco) ?? 0) + 1)
  }
  console.log(`\nComerciales: ${comercialesNuevos.length} nuevos (${[...porBanco].map(([b, n]) => `${b}: ${n}`).join(', ') || '—'}), ${comercialesExistentes.length} ya estaban`)
  if (sinBanco.length) console.log(`   ⚠️ ${sinBanco.length} sin banco (correo de otro dominio):\n${muestra(sinBanco)}`)

  if (!APLICAR) {
    console.log('\nNada se modificó. Ejecute con --aplicar para guardar.')
    return
  }

  // Todo o nada: si algo falla no queda la carga a medias
  await db.transaction(async (transaction: Transaction) => {
    const qi = db.getQueryInterface()
    const ahora = new Date()
    const conFechas = <T extends Record<string, unknown>>(filas: T[]) => filas.map(f => ({ ...f, created_at: ahora, updated_at: ahora }))
    if (notariasNuevas.length) await qi.bulkInsert('nucleo_notarias', conFechas(notariasNuevas), { transaction })
    if (festivosNuevos.length) await qi.bulkInsert('nucleo_festivos', conFechas(festivosNuevos), { transaction })
    if (comercialesNuevos.length) await qi.bulkInsert('activos_comerciales', conFechas(comercialesNuevos), { transaction })
    for (const cambio of cambiosMunicipio) {
      // COALESCE: solo se llena lo vacío, aunque otro proceso lo haya llenado mientras tanto
      await db.query(
        `UPDATE "Municipios" SET "codigoDane" = COALESCE("codigoDane", :codigoDane), abreviatura = COALESCE(abreviatura, :abreviatura) WHERE id = :id`,
        { replacements: { id: cambio.id, codigoDane: cambio.codigoDane ?? null, abreviatura: cambio.abreviatura ?? null }, transaction }
      )
    }
  })
  console.log('\n✅ Cambios guardados')
}

principal()
  .then(() => process.exit(0))
  .catch(error => {
    console.error(`❌ ${error instanceof Error ? error.message : error}`)
    process.exit(1)
  })

import { db } from '../config/db'

// =====================================
// AJUSTES DE ESQUEMA DEL MÓDULO DE TRÁMITES
// sync() no modifica tablas existentes. Cada ajuste revisa antes si hace falta,
// así que se puede ejecutar en cada arranque.
// =====================================

const columnasDe = async (tabla: string) => {
  try {
    return await db.getQueryInterface().describeTable(tabla)
  } catch {
    return null // la tabla aún no existe: sync() la crea con el modelo actual
  }
}

// Responsables que estaban escritos como texto en Municipios.responsable → id en Usuarios.
// Solo se usa una vez, al crear las columnas.
const ANALISTAS_POR_NOMBRE: Record<string, number> = {
  'Maria Orlinda': 24,
  'Jenny Velosa': 45,
  'Johan Diaz': 55
}

// 2026-10-03 · El analista se asigna en cada trámite (SolicitudTramites.analistaAsignado,
// id de Usuarios) y no por el nombre escrito en el municipio. El municipio solo guarda el
// analista por defecto (Municipios.analistaId) que toman los trámites nuevos.
const analistaAsignado = async () => {
  const municipios = await columnasDe('Municipios')
  if (municipios && !municipios.analistaId) {
    await db.query(`
      ALTER TABLE "Municipios"
      ADD COLUMN "analistaId" INTEGER REFERENCES "Usuarios" (id) ON UPDATE CASCADE ON DELETE SET NULL
    `)
    for (const [nombre, usuarioId] of Object.entries(ANALISTAS_POR_NOMBRE)) {
      await db.query(
        `UPDATE "Municipios" SET "analistaId" = :usuarioId WHERE TRIM(responsable) = :nombre`,
        { replacements: { usuarioId, nombre } }
      )
    }
  }

  const solicitudes = await columnasDe('SolicitudTramites')
  if (solicitudes && !solicitudes.analistaAsignado) {
    await db.query(`
      ALTER TABLE "SolicitudTramites"
      ADD COLUMN "analistaAsignado" INTEGER REFERENCES "Usuarios" (id) ON UPDATE CASCADE ON DELETE SET NULL
    `)
    await db.query(`CREATE INDEX IF NOT EXISTS "solicitud_tramites_analista_asignado" ON "SolicitudTramites" ("analistaAsignado")`)

    // Los trámites existentes toman el analista de su municipio (lo que se hacía hasta hoy)
    await db.query(`
      UPDATE "SolicitudTramites" s
      SET "analistaAsignado" = m."analistaId"
      FROM "Municipios" m
      WHERE m.id = s."municipiosId" AND s."analistaAsignado" IS NULL
    `)
  }
}

// 2026-10-03 · Rutas de mensajeros: ubicación de la dirección de cada trámite y marca de
// mensajero en el tramitador. (La sede del mensajero se agrega después de sync(), porque su
// llave foránea apunta a mensajeria_sedes, que crea sync().)
const ubicacionYMensajeros = async () => {
  const solicitudes = await columnasDe('SolicitudTramites')
  if (solicitudes) {
    const nuevas: [string, string][] = [
      ['latitud', 'DOUBLE PRECISION'],
      ['longitud', 'DOUBLE PRECISION'],
      ['ubicacionFuente', 'VARCHAR(20)'],
      ['ubicacionPrecisa', 'BOOLEAN'],
      ['ubicacionDireccion', 'TEXT']
    ]
    for (const [columna, tipo] of nuevas) {
      if (!solicitudes[columna]) await db.query(`ALTER TABLE "SolicitudTramites" ADD COLUMN "${columna}" ${tipo}`)
    }
  }

  const tramitadores = await columnasDe('Tramitador')
  if (tramitadores && !tramitadores.esMensajero) {
    await db.query(`ALTER TABLE "Tramitador" ADD COLUMN "esMensajero" BOOLEAN NOT NULL DEFAULT false`)
  }
}

// 2026-10-12 · Versión de sesión del usuario: va dentro del token y se sube al cambiar o
// restablecer la contraseña o al cerrar sesión, así esos tokens dejan de servir de inmediato
const versionSesion = async () => {
  const usuarios = await columnasDe('Usuarios')
  if (usuarios && !usuarios.versionSesion) {
    await db.query(`ALTER TABLE "Usuarios" ADD COLUMN "versionSesion" INTEGER NOT NULL DEFAULT 0`)
  }
}

export const ajustarEsquemaTramites = async () => {
  await analistaAsignado()
  await ubicacionYMensajeros()
  await versionSesion()
  await areasDeUsuarios()
  await descargaPagoUnificada()
  await regionalDeMunicipios()
  await horaFinDeLaCita()
  await dependenciaDeEnvio()
  await pagoContraEntrega()
  await comentarioDelDocumento()
  await tiposDeTramiteActivos()
  await giroDeDocumentos()
}

// 2026-12-02 · Giro guardado de las imágenes de los documentos (models/documentosSolicitud.ts)
const giroDeDocumentos = async () => {
  const documentos = await columnasDe('DocumentosSolicitud')
  if (documentos && !documentos.rotacion) {
    await db.query(`ALTER TABLE "DocumentosSolicitud" ADD COLUMN "rotacion" INTEGER NOT NULL DEFAULT 0`)
  }
}

// 2026-11-18 · Tipos de trámite activos/inactivos desde Catálogos (models/tramite.ts)
const tiposDeTramiteActivos = async () => {
  const tramites = await columnasDe('Tramites')
  if (tramites && !tramites.activo) {
    await db.query(`ALTER TABLE "Tramites" ADD COLUMN "activo" BOOLEAN NOT NULL DEFAULT true`)
  }
}

// 2026-11-18 · Comentario del tramitador al subir una factura (models/documentosSolicitud.ts)
const comentarioDelDocumento = async () => {
  const documentos = await columnasDe('DocumentosSolicitud')
  if (documentos && !documentos.comentario) {
    await db.query(`ALTER TABLE "DocumentosSolicitud" ADD COLUMN "comentario" TEXT`)
  }
}

// 2026-11-04 · Logística: pago contra entrega (services/reglasLogistica.ts)
const pagoContraEntrega = async () => {
  const logistica = await columnasDe('Logistica')
  if (logistica && !logistica.pagoContraEntrega) {
    await db.query(`ALTER TABLE "Logistica" ADD COLUMN "pagoContraEntrega" BOOLEAN NOT NULL DEFAULT false`)
  }
}

// 2026-11-04 · El trámite puede depender de un envío de documentos (services/dependenciaEnvio.ts)
const dependenciaDeEnvio = async () => {
  const solicitudes = await columnasDe('SolicitudTramites')
  if (!solicitudes) return
  if (!solicitudes.dependeEnvio) {
    await db.query(`ALTER TABLE "SolicitudTramites" ADD COLUMN "dependeEnvio" BOOLEAN NOT NULL DEFAULT false`)
  }
  if (!solicitudes.envioTramiteId) {
    await db.query(`
      ALTER TABLE "SolicitudTramites"
      ADD COLUMN "envioTramiteId" INTEGER REFERENCES "SolicitudTramites" (id) ON UPDATE CASCADE ON DELETE SET NULL
    `)
    await db.query(`CREATE INDEX IF NOT EXISTS "solicitud_tramites_envio_tramite" ON "SolicitudTramites" ("envioTramiteId")`)
  }
  if (!solicitudes.condicionesEnvioCumplidasEn) {
    await db.query(`ALTER TABLE "SolicitudTramites" ADD COLUMN "condicionesEnvioCumplidasEn" TIMESTAMP WITH TIME ZONE`)
  }
}

// 2026-10-25 · Agenda de mensajeros: hora en que termina la cita del trámite
const horaFinDeLaCita = async () => {
  const programacion = await columnasDe('Programacion')
  if (programacion && !programacion.horaFinCita) {
    await db.query(`ALTER TABLE "Programacion" ADD COLUMN "horaFinCita" TIME`)
  }
}

// Regional de cada departamento, tomada del listado de municipios entregado el 2026-10-21
// (Municipios(Hoja1).csv). Claves en mayúsculas y sin tildes.
const REGIONAL_POR_DEPARTAMENTO: Record<string, string> = {
  'ANTIOQUIA': 'ANTIOQUIA',
  'CHOCO': 'ANTIOQUIA',
  'BOGOTA, D.C.': 'BOGOTÁ Y SABANA',
  'CUNDINAMARCA': 'BOGOTÁ Y SABANA',
  'ARCHIPIELAGO DE SAN ANDRES, PROVIDENCIA Y SANTA CATALINA': 'CARIBE',
  'ATLANTICO': 'CARIBE',
  'BOLIVAR': 'CARIBE',
  'CESAR': 'CARIBE',
  'CORDOBA': 'CARIBE',
  'LA GUAJIRA': 'CARIBE',
  'MAGDALENA': 'CARIBE',
  'SUCRE': 'CARIBE',
  'ARAUCA': 'CENTRO',
  'BOYACA': 'CENTRO',
  'CALDAS': 'CENTRO',
  'CASANARE': 'CENTRO',
  'META': 'CENTRO',
  'NORTE DE SANTANDER': 'CENTRO',
  'QUINDIO': 'CENTRO',
  'RISARALDA': 'CENTRO',
  'SANTANDER': 'CENTRO',
  'TOLIMA': 'CENTRO',
  'AMAZONAS': 'SUR',
  'CAQUETA': 'SUR',
  'CAUCA': 'SUR',
  'GUAINIA': 'SUR',
  'GUAVIARE': 'SUR',
  'HUILA': 'SUR',
  'NARIÑO': 'SUR',
  'PUTUMAYO': 'SUR',
  'VALLE DEL CAUCA': 'SUR',
  'VAUPES': 'SUR',
  'VICHADA': 'SUR'
}

// Municipios que el listado pone en otra regional que la de su departamento
const REGIONAL_POR_MUNICIPIO: { municipio: string, departamento: string, regional: string }[] = [
  { municipio: 'YAGUARA', departamento: 'HUILA', regional: 'CARIBE' }
]

// En SQL: mayúsculas y sin tildes (la Ñ se conserva), para comparar con las claves de arriba
const sinTildes = (columna: string) => `TRANSLATE(UPPER(TRIM(${columna})), 'ÁÉÍÓÚÜ', 'AEIOUU')`

// 2026-10-21 · La tabla Municipios está cargada dos veces y solo una copia traía la regional
// (en desarrollo 1.123 de 2.244 sin regional, entre ellas las que usan la mayoría de trámites).
// Llena la regional que falte según el departamento; nunca cambia una que ya tenga valor, así que
// en cada arranque solo toca los municipios nuevos que lleguen sin regional.
const regionalDeMunicipios = async () => {
  const municipios = await columnasDe('Municipios')
  if (!municipios?.regional) return

  for (const { municipio, departamento, regional } of REGIONAL_POR_MUNICIPIO) {
    await db.query(`
      UPDATE "Municipios" SET regional = :regional
      WHERE regional IS NULL AND ${sinTildes('"nombreMunicipio"')} = :municipio AND ${sinTildes('departamento')} = :departamento
    `, { replacements: { regional, municipio, departamento } })
  }
  for (const [departamento, regional] of Object.entries(REGIONAL_POR_DEPARTAMENTO)) {
    await db.query(
      `UPDATE "Municipios" SET regional = :regional WHERE regional IS NULL AND ${sinTildes('departamento')} = :departamento`,
      { replacements: { regional, departamento } }
    )
  }

  const [[{ faltan }]] = await db.query(`SELECT COUNT(*)::int AS faltan FROM "Municipios" WHERE regional IS NULL`) as [{ faltan: number }[], unknown]
  if (faltan) console.log(`Municipios: ${faltan} sin regional (departamento no reconocido)`)
}

// 2026-10-19 · Operaciones cuyos gastos Legalización descarga como un solo PDF de pago por gasto.
// Solo al crear la columna se marca Finalizaciones Leasing Vehículos (centro de costos 1301);
// después se cambia en Catálogos → Operaciones
const descargaPagoUnificada = async () => {
  const operaciones = await columnasDe('Operaciones')
  if (!operaciones || operaciones.descargaPagoUnificada) return
  await db.query(`ALTER TABLE "Operaciones" ADD COLUMN "descargaPagoUnificada" BOOLEAN NOT NULL DEFAULT false`)
  await db.query(`UPDATE "Operaciones" SET "descargaPagoUnificada" = true WHERE TRIM("centroDeCostos") = '1301'`)
}

// Áreas iniciales del catálogo (después se crean, renombran y eliminan en Catálogos → Áreas)
const AREAS_INICIALES = [
  'Vehículos', 'TI', 'Gestión de activos', 'Talento humano', 'Torre de control',
  'Administración', 'Contabilidad', 'Tesorería', 'GPA Legal', 'Tutelas'
]

// "Gestión de activos", "gestion_activos" y "GESTION ACTIVOS" → "gestionactivos"
const claveArea = (texto: string) =>
  texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\bde\b/g, '').replace(/\s/g, '')

// 2026-10-19 · Catálogo de áreas (tabla Areas y Usuarios.areaId). Hasta hoy el área era un texto
// libre (Usuarios.area, con valores como "gestion_activos", "TORRE CONTROL" o "Torre de control").
// Solo la primera vez (al crear la columna): crea las áreas y pasa cada usuario a la suya por el
// texto; los textos que no corresponden a ninguna quedan sin área (se listan en el log).
const areasDeUsuarios = async () => {
  await db.query(`
    CREATE TABLE IF NOT EXISTS "Areas" (
      id SERIAL PRIMARY KEY,
      nombre VARCHAR(100) NOT NULL,
      "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
      "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    )
  `)

  const usuarios = await columnasDe('Usuarios')
  if (!usuarios || usuarios.areaId) return

  await db.transaction(async transaction => {
    await db.query(`
      ALTER TABLE "Usuarios"
      ADD COLUMN "areaId" INTEGER REFERENCES "Areas" (id) ON UPDATE CASCADE ON DELETE SET NULL
    `, { transaction })
    await db.query(`CREATE INDEX IF NOT EXISTS "usuarios_area_id" ON "Usuarios" ("areaId")`, { transaction })

    const ids = new Map<string, number>()
    for (const nombre of AREAS_INICIALES) {
      const [[fila]] = await db.query(`INSERT INTO "Areas" (nombre) VALUES (:nombre) RETURNING id`, { replacements: { nombre }, transaction }) as [{ id: number }[], unknown]
      ids.set(claveArea(nombre), fila.id)
    }

    const [textos] = await db.query(`SELECT DISTINCT area FROM "Usuarios" WHERE TRIM(COALESCE(area, '')) <> ''`, { transaction }) as [{ area: string }[], unknown]
    const sinArea: string[] = []
    for (const { area } of textos) {
      const areaId = ids.get(claveArea(area))
      if (!areaId) { sinArea.push(area); continue }
      await db.query(
        `UPDATE "Usuarios" SET "areaId" = :areaId, area = (SELECT nombre FROM "Areas" WHERE id = :areaId) WHERE area = :area`,
        { replacements: { areaId, area }, transaction }
      )
    }
    if (sinArea.length) console.log(`Áreas: usuarios sin área por texto no reconocido: ${sinArea.join(', ')}`)
  })
}

// 2026-11-12 · Varias placas por trámite: cada placa en solicitud_tramite_placas (la crea sync()).
// Se llena con los trámites que aún no tienen filas, separando lo que se escribió en el campo de
// placa ("JUY118-JUY116", "ABC123 y DEF456", "FXT 925 - FXT 926", "R-12345"), con la misma regla de
// separarPlacas (services/placasTramite.ts). Idempotente: solo toca los trámites sin filas.
export const placasDeLosTramites = async () => {
  if (!(await columnasDe('solicitud_tramite_placas'))) return
  await db.query(`
    INSERT INTO solicitud_tramite_placas (solicitud_tramite_id, placa, orden)
    SELECT id, placa, ROW_NUMBER() OVER (PARTITION BY id ORDER BY primera)
    FROM (
      SELECT s.id, x.placa, MIN(x.n) AS primera
      FROM "SolicitudTramites" s
      CROSS JOIN LATERAL regexp_split_to_table(
        regexp_replace(translate(UPPER(s.placa), 'ÁÉÍÓÚÜÑ', 'AEIOUUN'), '\\m([A-Z]{1,3})[[:space:]-]+([0-9]{2,5}[A-Z]?)\\M', '\\1\\2', 'g'),
        '[^A-Z0-9]+'
      ) WITH ORDINALITY AS x(placa, n)
      WHERE s.placa IS NOT NULL
        AND length(x.placa) BETWEEN 4 AND 20
        AND NOT EXISTS (SELECT 1 FROM solicitud_tramite_placas pt WHERE pt.solicitud_tramite_id = s.id)
      GROUP BY s.id, x.placa
    ) t
    ON CONFLICT DO NOTHING
  `)
}

// Después de sync(): la sede del mensajero (mensajeria_sedes ya existe)
export const ajustarEsquemaMensajeria = async () => {
  const tramitadores = await columnasDe('Tramitador')
  if (tramitadores && !tramitadores.sedeId) {
    await db.query(`
      ALTER TABLE "Tramitador"
      ADD COLUMN "sedeId" INTEGER REFERENCES mensajeria_sedes (id) ON UPDATE CASCADE ON DELETE SET NULL
    `)
  }

  // 2026-10-21 · Tiempo por diligencia (PESV): inicio de la diligencia y la ruta en que se hizo.
  // mensajeria_jornadas ya existe (la crea sync()).
  const paradas = await columnasDe('mensajeria_paradas')
  if (paradas) {
    const nuevas: [string, string][] = [
      ['inicio_diligencia', 'TIMESTAMP WITH TIME ZONE'],
      ['latitud_inicio', 'DOUBLE PRECISION'],
      ['longitud_inicio', 'DOUBLE PRECISION'],
      ['jornada_id', 'INTEGER REFERENCES mensajeria_jornadas (id) ON UPDATE CASCADE ON DELETE SET NULL'],
      // 2026-10-25 · Desplazamiento de la diligencia realizada: moto o transporte intermunicipal
      ['transporte', 'VARCHAR(20)']
    ]
    for (const [columna, tipo] of nuevas) {
      if (!paradas[columna]) await db.query(`ALTER TABLE mensajeria_paradas ADD COLUMN ${columna} ${tipo}`)
    }
  }

  // 2026-10-26 · Agenda: "No disponible" del mensajero (por franja o día completo). Donde la tabla
  // ya existía (la crea sync() sin estas columnas solo la primera vez)
  const reservas = await columnasDe('mensajeria_reservas')
  if (reservas) {
    if (!reservas.tipo) await db.query(`ALTER TABLE mensajeria_reservas ADD COLUMN tipo VARCHAR(20) NOT NULL DEFAULT 'RESERVA'`)
    if (!reservas.dia_completo) await db.query(`ALTER TABLE mensajeria_reservas ADD COLUMN dia_completo BOOLEAN NOT NULL DEFAULT false`)
  }
}

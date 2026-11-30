import {
  ShareServiceClient,
  ShareDirectoryClient,
  StorageSharedKeyCredential,
  generateFileSASQueryParameters,
  FileSASPermissions,
  SASProtocol
} from "@azure/storage-file-share"


const connectionString =
  process.env.AZURE_STORAGE_CONNECTION_STRING


const shareName =
  process.env.AZURE_FILE_SHARE_NAME


if (!connectionString) {

  throw new Error(
    "No está configurada AZURE_STORAGE_CONNECTION_STRING"
  )

}


if (!shareName) {

  throw new Error(
    "No está configurada AZURE_FILE_SHARE_NAME"
  )

}


// ==========================================
// CLIENTE AZURE
// ==========================================

const serviceClient =
  ShareServiceClient.fromConnectionString(
    connectionString
  )


const shareClient =
  serviceClient.getShareClient(
    shareName
  )


// ==========================================
// ALMACENES (2026-11-23, decisión del usuario)
// Gestión de Activos guarda los documentos de sus casos en su propio recurso compartido
// (ACTIVOS_AZURE_SHARE: «gestionactivos» en producción, «gestionactivos-dev» en desarrollo), aparte de
// los de Trámites y Gastos. Sin la variable se usa el de siempre, como antes del cambio.
// Se crea la primera vez que se usa: no hay que crearlo a mano en el portal de Azure
// ==========================================

export type Almacen = "tramites" | "activos"

export const shareActivos = () =>
  process.env.ACTIVOS_AZURE_SHARE?.trim() || null

let clienteActivos: Promise<ReturnType<typeof serviceClient.getShareClient>> | null = null

const clienteDe = async (almacen: Almacen) => {
  const nombre = almacen === "activos" ? shareActivos() : null
  if (!nombre) return shareClient
  if (!clienteActivos) {
    const cliente = serviceClient.getShareClient(nombre)
    // Si falla (permisos, red) se vuelve a intentar en la siguiente subida
    clienteActivos = cliente.createIfNotExists().then(() => cliente).catch(error => {
      clienteActivos = null
      throw error
    })
  }
  return clienteActivos
}


// ==========================================
// CREDENCIALES PARA SAS
// ==========================================

const accountName =
  connectionString.match(
    /AccountName=([^;]+)/
  )?.[1]


const accountKey =
  connectionString.match(
    /AccountKey=([^;]+)/
  )?.[1]


if (!accountName) {

  throw new Error(
    "No se pudo obtener el AccountName de Azure"
  )

}


if (!accountKey) {

  throw new Error(
    "No se pudo obtener el AccountKey de Azure"
  )

}


const sharedKeyCredential =
  new StorageSharedKeyCredential(

    accountName,

    accountKey

  )


// ==========================================
// CREAR DIRECTORIO
// ==========================================

export const crearDirectorio = async (

  ruta: string,

  almacen: Almacen = "tramites"

): Promise<ShareDirectoryClient> => {

  const partes = ruta
    .split("/")
    .filter(Boolean)


  let rutaActual = ""


  for (
    const parte
    of partes
  ) {

    rutaActual =
      rutaActual

        ? `${rutaActual}/${parte}`

        : parte


    const directoryClient =
      (await clienteDe(almacen)).getDirectoryClient(
        rutaActual
      )


    await directoryClient.createIfNotExists()

  }


  return (await clienteDe(almacen)).getDirectoryClient(
    ruta
  )

}


// ==========================================
// VALIDAR ARCHIVO
// ==========================================

export const archivoExiste = async (

  rutaDirectorio: string,

  nombreArchivo: string

): Promise<boolean> => {

  const directoryClient =
    shareClient.getDirectoryClient(
      rutaDirectorio
    )


  const fileClient =
    directoryClient.getFileClient(
      nombreArchivo
    )


  return await fileClient.exists()

}


// ==========================================
// SUBIR ARCHIVO
// ==========================================

export const subirArchivo = async (

  rutaDirectorio: string,

  nombreArchivo: string,

  buffer: Buffer,

  almacen: Almacen = "tramites"

): Promise<string> => {

  const directoryClient =
    await crearDirectorio(
      rutaDirectorio,
      almacen
    )

  const fileClient =
    directoryClient.getFileClient(
      nombreArchivo
    )

  // ==========================================
  // CREAR ARCHIVO
  // ==========================================

  await fileClient.create(
    buffer.length
  )

  // ==========================================
  // SUBIR CONTENIDO
  // ==========================================

  await fileClient.uploadData(
    buffer
  )

  // ==========================================
  // DEFINIR CONTENT-TYPE
  // ==========================================

  const extension =
    nombreArchivo
      .split(".")
      .pop()
      ?.toLowerCase()

  let contentType =
    "application/octet-stream"

  switch (extension) {

    case "pdf":
      contentType = "application/pdf"
      break

    case "jpg":
    case "jpeg":
      contentType = "image/jpeg"
      break

    case "png":
      contentType = "image/png"
      break

    default:
      contentType =
        "application/octet-stream"

  }

  // ==========================================
  // GUARDAR CONTENT-TYPE EN AZURE
  // ==========================================

  await fileClient.setHttpHeaders({

    fileContentType: contentType

  })

  console.log(
    "✅ ARCHIVO SUBIDO"
  )

  console.log(
    "📁 Archivo:",
    `${rutaDirectorio}/${nombreArchivo}`
  )

  console.log(
    "📄 Content-Type:",
    contentType
  )

  return `${rutaDirectorio}/${nombreArchivo}`
}

// ==========================================
// OBTENER ARCHIVO
// ==========================================

export const obtenerArchivo = async (

  rutaDirectorio: string,

  nombreArchivo: string,

  almacen: Almacen = "tramites"

): Promise<Buffer> => {

  const directoryClient =
    (await clienteDe(almacen)).getDirectoryClient(
      rutaDirectorio
    )


  const fileClient =
    directoryClient.getFileClient(
      nombreArchivo
    )


  return await fileClient.downloadToBuffer()

}


// ==========================================
// ELIMINAR ARCHIVO
// ==========================================

export const eliminarArchivo = async (

  rutaDirectorio: string,

  nombreArchivo: string,

  almacen: Almacen = "tramites"

): Promise<void> => {

  const directoryClient =
    (await clienteDe(almacen)).getDirectoryClient(
      rutaDirectorio
    )


  const fileClient =
    directoryClient.getFileClient(
      nombreArchivo
    )


  await fileClient.deleteIfExists()

}


// ==========================================
// GENERAR URL SAS TEMPORAL
// ==========================================

export const generarUrlArchivoSAS = async (

  rutaDirectorio: string,

  nombreArchivo: string,

  minutosValidez = 60

): Promise<string> => {

  try {

    console.log(
      "🔐 GENERANDO URL SAS PARA ARCHIVO:",
      `${rutaDirectorio}/${nombreArchivo}`
    )


    const fechaInicio =
      new Date(
        Date.now() - 5 * 60 * 1000
      )


    const fechaExpiracion =
      new Date(
        Date.now() +
        minutosValidez * 60 * 1000
      )


    const sasToken =
      generateFileSASQueryParameters(

        {

          shareName,

          filePath:
            `${rutaDirectorio}/${nombreArchivo}`,

          permissions:
            FileSASPermissions.parse(
              "r"
            ),

          startsOn:
            fechaInicio,

          expiresOn:
            fechaExpiracion,

          protocol:
            SASProtocol.Https

        },

        sharedKeyCredential

      ).toString()


    const url =
      `https://${accountName}.file.core.windows.net/` +
      `${shareName}/` +
      `${rutaDirectorio}/` +
      `${nombreArchivo}` +
      `?${sasToken}`


    console.log(
      "✅ URL SAS GENERADA"
    )


    return url

  } catch (error) {

    console.error(
      "❌ ERROR GENERANDO URL SAS:",
      error
    )


    throw error

  }

}
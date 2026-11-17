import { ErrorGastos } from '../../gastos/errores'
import { generarAdjunto } from './lib/datos/formatos'
import { leerCasosPorId } from './persistencia'

// Formatos del banco que van en la solicitud de documentos (P1 y P2): el de información básica sale
// prellenado con los datos del caso (lib/datos/formatos.ts), por eso se generan al enviar y no se
// guardan. Lo usa el worker de correos (services/activos/correos.ts)
export const generarFormatoCorreo = async (nombre: string, casoId: number | null) => {
  const [caso] = casoId ? await leerCasosPorId([casoId]) : []
  if (!caso) throw new ErrorGastos('El caso del correo ya no existe', 404)
  const blob = await generarAdjunto(nombre, caso)
  if (!blob) throw new ErrorGastos(`Formato desconocido: ${nombre}`)
  return { contenido: Buffer.from(await blob.arrayBuffer()), tipo: blob.type || 'application/octet-stream' }
}

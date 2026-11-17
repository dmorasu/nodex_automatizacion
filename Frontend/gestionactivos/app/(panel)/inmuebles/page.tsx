'use client';
import Link from 'next/link';
import { MiDia } from '@/components/inmuebles/operacion';
import { Boton, Tarjeta } from '@/components/inmuebles/ui';
import { useDatos } from '@/components/inmuebles/store';

/** Mi tablero: el día de cada persona. El control general de la operación está aparte (menú «Control general»). */
export default function MiTablero() {
  const { usuario, casos, listo } = useDatos();
  if (!usuario) return null;
  if (listo && !casos.length) {
    const crea = usuario.rol === 'COORDINADOR' || usuario.grupo === 'CONTACTO';
    return <Tarjeta titulo="Aún no hay casos">
      {crea && <div className="flex flex-wrap gap-2"><Link href="/inmuebles/nuevo"><Boton icono="plus">Crear casos</Boton></Link>{usuario.rol === 'COORDINADOR' && <Link href="/inmuebles/configuracion?tab=cargue"><Boton v="secundario" icono="upload">Cargar la base actual</Boton></Link>}</div>}
    </Tarjeta>;
  }
  return <MiDia />;
}

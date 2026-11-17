'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { MiDia } from '@/components/inmuebles/operacion';
import { Encabezado } from '@/components/inmuebles/shell';
import { Tableros } from '@/components/inmuebles/tableros';
import { Boton, Entrada, Icon, Tarjeta, Vacio } from '@/components/inmuebles/ui';
import { ACT } from '@/lib/inmuebles/dominio/actividades';
import { useDatos } from '@/components/inmuebles/store';

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, '');

/** Vista del banco (como /banco del prototipo): tablero de toda la operación, sin datos internos, y buscador de casos. */
function TableroBanco() {
  const { casos } = useDatos();
  const [q, setQ] = useState('');
  const res = useMemo(() => {
    const t = norm(q);
    if (t.length < 3) return [];
    return casos.filter((c) => [c.codigo, c.matricula, c.documento, ...c.contratos, ...c.prgs.map((p) => p.prg)].some((x) => norm(x ?? '').includes(t))).slice(0, 8);
  }, [q, casos]);
  return (
    <>
      <Encabezado titulo="Tablero de la operación" acciones={
        <div className="relative w-[360px] max-w-full">
          <Icon n="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-tenue" />
          <Entrada value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por contrato, PRG, matrícula o documento" className="pl-9" />
          {res.length > 0 && (
            <div className="absolute z-30 mt-1 w-full rounded-lg border border-borde bg-white py-1 shadow-lg">
              {res.map((c) => <Link key={c.codigo} href={`/inmuebles/caso?id=${c.codigo}`} onClick={() => setQ('')} className="block px-3 py-2 text-xs hover:bg-fondo"><b>Contrato {c.contratos.join(', ')}</b> · {c.prgs[c.prgs.length - 1]?.prg} · {c.locatario}<div className="text-xs text-tinta-tenue">{ACT[c.actividadId]?.nombre} · {c.estado}</div></Link>)}
            </div>
          )}
        </div>
      } />
      {casos.length ? <Tableros modo="banco" /> : <Tarjeta><Vacio titulo="Aún no hay casos" /></Tarjeta>}
    </>
  );
}

/** Mi tablero: el día de cada persona. El control general de la operación está aparte (menú «Control general»). */
export default function MiTablero() {
  const { usuario, casos, listo } = useDatos();
  if (!usuario) return null;
  if (usuario.rol === 'BANCO') return <TableroBanco />;
  if (listo && !casos.length) {
    const crea = usuario.rol === 'COORDINADOR' || usuario.grupo === 'CONTACTO';
    return <Tarjeta titulo="Aún no hay casos">
      {crea && <div className="flex flex-wrap gap-2"><Link href="/inmuebles/nuevo"><Boton icono="plus">Crear casos</Boton></Link>{usuario.rol === 'COORDINADOR' && <Link href="/inmuebles/configuracion?tab=cargue"><Boton v="secundario" icono="upload">Cargar la base actual</Boton></Link>}</div>}
    </Tarjeta>;
  }
  return <MiDia />;
}

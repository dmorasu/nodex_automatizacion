'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { FichaCaso } from '@/components/inmuebles/ficha';
import { Encabezado } from '@/components/inmuebles/shell';
import { Boton, Icon, Tarjeta } from '@/components/inmuebles/ui';
import { nombreUsuario, useDatos } from '@/components/inmuebles/store';

function Ficha() {
  const sp = useSearchParams();
  const id = sp.get('id') ?? '';
  const { porCodigo, puedeVer, usuario } = useDatos();
  const banco = usuario?.rol === 'BANCO';
  const caso = porCodigo.get(id);
  const migas = [banco ? { t: 'Tablero', href: '/inmuebles' } : { t: 'Casos', href: '/inmuebles/casos' }, { t: caso ? `Contrato ${caso.contratos[0] ?? '—'}` : id }];
  if (caso && !puedeVer(caso)) {
    return (
      <>
        <Encabezado titulo="" migas={migas} />
        <Tarjeta cuerpo="flex flex-col items-center gap-3 p-10 text-center">
          <Icon n="lock" className="h-8 w-8 text-tinta-tenue" />
          <div className="text-base font-semibold">Este caso está asignado a {nombreUsuario(caso.analistaId)}</div>
          <p className="max-w-md text-xs text-tinta-suave">Solo ves tus casos y los de los compañeros que estés cubriendo. Si debes gestionarlo, pide a la coordinación que te lo reasigne o que registre la ausencia con tu nombre como reemplazo.</p>
          <Link href="/inmuebles/casos"><Boton v="secundario" icono="layers">Volver a mis casos</Boton></Link>
        </Tarjeta>
      </>
    );
  }
  return (
    <>
      <Encabezado titulo="" migas={migas} />
      <div className="-mt-4"><FichaCaso codigo={id} modo={banco ? 'banco' : 'gpa'} modoCola={!banco && sp.get('cola') === '1'} tabInicial={sp.get('tab')} /></div>
    </>
  );
}

export default function PaginaCaso() {
  return <Suspense fallback={null}><Ficha /></Suspense>;
}

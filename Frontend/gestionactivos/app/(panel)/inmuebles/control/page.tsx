'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {Suspense, useState } from 'react';
import { Equipo, Facturacion } from '@/components/inmuebles/control-general';
import { RevisionFechas } from '@/components/inmuebles/revision-fechas';
import { dudasPendientes } from '@/lib/inmuebles/datos/coherencia-fechas';
import { FiltroSupervision, filtroVacio, type Filtro } from '@/components/inmuebles/filtro-supervision';
import { TableroCoordinacion } from '@/components/inmuebles/supervision';
import { AgendaLlamadas } from '@/components/inmuebles/agenda-llamadas';
import { Encabezado } from '@/components/inmuebles/shell';
import { Tableros } from '@/components/inmuebles/tableros';
import { Boton, Pestanas, Tarjeta, Vacio } from '@/components/inmuebles/ui';
import { useDatos } from '@/components/inmuebles/store';

// El portal del locatario llega en la etapa 5
type Tab = 'operacion' | 'colaboradores' | 'agenda' | 'tableros' | 'facturacion' | 'fechas';

/**
 * Control general (modo supervisión): panel aparte del trabajo personal. Lo ve quien tenga el permiso de
 * coordinación. Sus propios casos aparecen como los de cualquier colaborador (filtro «Colaborador»).
 */
function Control() {
  const { usuario, tieneCoordinacion, modo, setModo, casos, hoy, listo } = useDatos();
  const noRealizadas = casos.filter((c) => c.llamadaAgendada && c.llamadaAgendada.fecha < hoy).length;
  const hayRevision = casos.some((c) => c.revisionFechas?.length);
  const casosFechas = casos.filter((c) => dudasPendientes(c).length).length;
  const sp = useSearchParams();
  const [tab, setTab] = useState<Tab>((sp.get('tab') as Tab) || 'operacion');
  const [f, setF] = useState<Filtro>({ ...filtroVacio, colab: sp.get('colab') ?? '' });
  if (usuario?.rol !== 'COORDINADOR' && !tieneCoordinacion) return <Tarjeta><Vacio titulo="Sin permiso de coordinación" texto="El control general lo ve la persona con el permiso de coordinación." icono="lock" /></Tarjeta>;
  const porPersona = tab === 'operacion' || tab === 'colaboradores' || tab === 'tableros';
  return (
    <>
      {listo && !casos.length && <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-primario/40 bg-primario-suave/40 px-4 py-3 text-xs"><span className="mr-auto"><b>Aún no hay casos.</b></span><Link href="/inmuebles/nuevo"><Boton icono="plus">Crear casos</Boton></Link><Link href="/inmuebles/configuracion?tab=cargue"><Boton v="secundario" icono="upload">Cargar la base actual</Boton></Link></div>}
      <Encabezado titulo="Control general" acciones={porPersona ? <FiltroSupervision f={f} setF={setF} soloPersonas={tab === 'tableros'} /> : undefined} />
      <Pestanas className="mb-5" activa={tab} onCambio={setTab} items={[
        { id: 'operacion', t: 'Resumen de hoy', icono: 'home' },
        { id: 'colaboradores', t: 'Colaboradores', icono: 'users' },
        { id: 'agenda', t: 'Agenda de llamadas', icono: 'phone', n: noRealizadas || undefined },
        { id: 'tableros', t: 'Tableros', icono: 'chart' },
        { id: 'facturacion', t: 'Facturación', icono: 'flag' },
        ...(hayRevision ? [{ id: 'fechas' as const, t: 'Fechas del cargue', icono: 'clock' as const, n: casosFechas || undefined }] : []),
      ]} />
      {tab === 'operacion' && <TableroCoordinacion f={f} setF={setF} />}
      {tab === 'colaboradores' && <Equipo f={f} setF={setF} />}
      {tab === 'agenda' && <AgendaLlamadas />}
      {tab === 'tableros' && <Tableros modo="gpa" filtroCaso={f.colab || f.equipo ? { ...filtroVacio, colab: f.colab, equipo: f.equipo } : undefined} />}
      {tab === 'facturacion' && <Facturacion />}
      {tab === 'fechas' && <RevisionFechas />}
    </>
  );
}

export default function PaginaControl() {
  return <Suspense fallback={null}><Control /></Suspense>;
}

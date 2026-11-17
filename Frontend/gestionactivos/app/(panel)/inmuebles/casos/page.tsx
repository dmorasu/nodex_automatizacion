'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useMemo, useState } from 'react';
import { BarraFiltros, FILTROS_VACIOS, filasInforme, filtrarCasos, TablaCasos, type Filtros } from '@/components/inmuebles/casos';
import { Encabezado } from '@/components/inmuebles/shell';
import { Boton, cx, Icon, Kpi, miles, Tarjeta } from '@/components/inmuebles/ui';
import { Barras, BarrasH, SERIE } from '@/components/inmuebles/graficos';
import { ACT, ACTIVIDADES, ETAPAS, ETAPA_CORTA, RESPONSABLE_NOMBRE } from '@/lib/inmuebles/dominio/actividades';
import { fmt } from '@/lib/inmuebles/dominio/calendario';
import { nombreUsuario } from '@/components/inmuebles/store';
import { descargarXlsx } from '@/lib/inmuebles/datos/excel';
import { useDatos } from '@/components/inmuebles/store';
import type { AlertaActualizacion, Caso } from '@/lib/inmuebles/dominio/tipos';

/** Gráficos de la asignación (vista gerencial): cuántos casos tiene cada colaborador y cómo van, por etapa y actividad. */
function GraficosAsignacion({ casos, onColaborador }: { casos: Caso[]; onColaborador: (id: string) => void }) {
  const { usuarios, diag } = useDatos();
  const personas = usuarios.filter((u) => u.grupo && u.rol !== 'BANCO' && casos.some((c) => c.analistaId === u.id));
  const nivel = (c: Caso) => diag.get(c.codigo)?.nivel;
  const valores = {
    v: personas.map((u) => casos.filter((c) => c.analistaId === u.id && nivel(c) === 'vencido').length),
    h: personas.map((u) => casos.filter((c) => c.analistaId === u.id && nivel(c) === 'hoy').length),
    a: personas.map((u) => casos.filter((c) => c.analistaId === u.id && nivel(c) !== 'vencido' && nivel(c) !== 'hoy').length),
  };
  const porEtapa = ETAPAS.map((e) => ({ etiqueta: ETAPA_CORTA[e], valor: casos.filter((c) => ACT[c.actividadId].etapa === e).length })).filter((x) => x.valor);
  const porAct = ACTIVIDADES.map((a) => ({ etiqueta: a.nombre, valor: casos.filter((c) => c.actividadId === a.id).length, sub: RESPONSABLE_NOMBRE[a.responsable] })).filter((x) => x.valor).sort((x, y) => y.valor - x.valor).slice(0, 10);
  return (
    <div className="space-y-5 p-4">
      <div>
        <div className="mb-1 text-sm font-semibold">Casos asignados por colaborador <span className="font-normal text-tinta-tenue">· {casos.length} casos con los filtros de arriba</span></div>
        <Barras categorias={personas.map((u) => u.id)} etiquetasX={personas.map((u) => u.nombre.split(' ').slice(0, 2).join(' '))} series={[{ id: 'v', nombre: 'Vencidos', color: '#d03b3b' }, { id: 'h', nombre: 'Vencen hoy', color: '#eda100' }, { id: 'a', nombre: 'Al día', color: '#7d6645' }]} valores={valores} apilado mostrarTotales alto={240} />
        <div className="mt-2 flex flex-wrap gap-1.5">{personas.map((u) => <button key={u.id} onClick={() => onColaborador(u.id)} className="rounded-full bg-fondo px-2.5 py-1 text-xs text-tinta-suave hover:text-primario">Ver casos de {u.nombre.split(' ')[0]}</button>)}</div>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <div><div className="mb-1 text-sm font-semibold">Por etapa</div><BarrasH datos={porEtapa} /></div>
        <div><div className="mb-1 text-sm font-semibold">Actividades con más casos</div><BarrasH datos={porAct} color={SERIE[1]} /></div>
      </div>
    </div>
  );
}

function Bandeja() {
  const { casos, derivados, usuario, hoy, cubiertosPor, ausenciasVigentes } = useDatos();
  const esCoord = usuario?.rol === 'COORDINADOR';
  const [vista, setVista] = useState<'lista' | 'graficos'>('lista');
  const cubiertos = cubiertosPor(usuario?.id);
  const sp = useSearchParams();
  const [f, setF] = useState<Filtros>(() => ({
    ...FILTROS_VACIOS,
    // Supervisión ve todo el equipo (sus propios casos se ven con el filtro de colaborador); los demás, los suyos.
    vista: usuario && usuario.rol !== 'COORDINADOR' ? 'mis' : 'todos',
    alerta: sp.get('alerta') ?? '', actividad: sp.get('actividad') ?? '', etapa: sp.get('etapa') ?? '', analista: sp.get('analista') ?? '',
    estado: sp.get('estado') ?? 'ACTIVOS', q: sp.get('q') ?? '', responsable: sp.get('responsable') ?? '', regional: sp.get('regional') ?? '',
  }));
  // Universo para las opciones de los filtros: los casos de la vista y del estado elegidos.
  const universo = useMemo(() => filtrarCasos(casos, derivados, { ...FILTROS_VACIOS, vista: f.vista, estado: f.estado }, usuario?.id, cubiertos), [casos, derivados, f.vista, f.estado, usuario, cubiertos.join()]);
  const sinAlerta = useMemo(() => filtrarCasos(casos, derivados, { ...f, alerta: '' }, usuario?.id, cubiertos), [casos, derivados, f, usuario, cubiertos.join()]);
  const lista = useMemo(() => (f.alerta ? sinAlerta.filter((c) => derivados.get(c.codigo)?.alerta === f.alerta) : sinAlerta), [sinAlerta, f.alerta, derivados]);
  const cuenta = (a: AlertaActualizacion) => sinAlerta.filter((c) => derivados.get(c.codigo)?.alerta === a).length;
  const k = (a: AlertaActualizacion, t: string, tono: 'rojo' | 'ambar' | 'verde' | 'neutro', icono: string) => (
    <Kpi etiqueta={t} valor={miles(cuenta(a))} tono={tono} icono={icono} activo={f.alerta === a} onClick={() => setF({ ...f, alerta: f.alerta === a ? '' : a })} />
  );
  return (
    <>
      <Encabezado
        titulo={esCoord ? (f.analista ? `Casos de ${nombreUsuario(f.analista)}` : 'Casos del equipo') : 'Buscar casos'}
       
        acciones={<>
          <Boton v="secundario" icono="download" onClick={() => descargarXlsx(`casos_${hoy}.xlsx`, [{ nombre: 'Casos', filas: filasInforme(lista, derivados, true, true, undefined, usuario?.rol !== 'COORDINADOR') }])}>Descargar casos en Excel ({lista.length})</Boton>
          {esCoord && <div className="flex rounded-lg border border-borde bg-white p-0.5 text-sm">{([['lista', 'Listado'], ['graficos', 'Gráficos']] as const).map(([id, t]) => <button key={id} onClick={() => setVista(id)} className={cx('rounded-md px-3 py-1.5 font-medium', vista === id ? 'bg-primario text-white' : 'text-tinta-suave')}>{t}</button>)}</div>}
          {usuario?.rol !== 'ABOGADO' && <Link href="/inmuebles/nuevo"><Boton icono="plus">Nuevo caso</Boton></Link>}
        </>}
      />
      {cubiertos.length > 0 && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <Icon n="users" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Estás cubriendo los casos de <b>{ausenciasVigentes.filter((a) => a.reemplazoId === usuario?.id).map((a) => `${nombreUsuario(a.usuarioId)} (hasta el ${fmt(a.hasta)})`).join(', ')}</b>. Aparecen en tu bandeja marcados como «cubriendo»; tus gestiones quedan a tu nombre y al terminar la ausencia vuelven solos.</span>
        </div>
      )}
      {esCoord && ausenciasVigentes.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-borde bg-white px-4 py-2.5 text-sm text-tinta-suave">
          <Icon n="users" className="h-4 w-4" />Ausencias hoy: {ausenciasVigentes.map((a) => `${nombreUsuario(a.usuarioId)} → ${nombreUsuario(a.reemplazoId)}`).join(' · ')}
          <Link href="/inmuebles/configuracion?tab=ausencias" className="ml-auto font-medium text-primario hover:underline">Gestionar ausencias</Link>
        </div>
      )}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi etiqueta="Casos encontrados" valor={miles(sinAlerta.length)} icono="layers" activo={!f.alerta} onClick={() => setF({ ...f, alerta: '' })} />
        {k('Seguimiento Vencido', 'Seguimiento vencido', 'rojo', 'alert')}
        {k('Seguimiento Vence Hoy', 'Vence hoy', 'ambar', 'clock')}
        {k('Seguimiento Próximo a vencer', 'Próximo a vencer', 'neutro', 'calendar')}
        {k('Seguimiento al día', 'Al día', 'verde', 'check')}
      </div>
      <Tarjeta cuerpo="p-0">
        <div className="border-b border-borde-suave p-4"><BarraFiltros f={f} setF={setF} mostrarColaborador={esCoord} universo={universo} /></div>
        <p className="border-b border-borde-suave px-4 py-2 text-xs text-tinta-tenue">Cada fila es un caso: un PRG con su matrícula. Si un contrato tiene varios PRG, se repite en cada fila. Haz clic en el contrato para abrir ese caso.</p>
        {esCoord && vista === 'graficos' ? <GraficosAsignacion casos={lista} onColaborador={(id) => { setF({ ...f, analista: id }); setVista('lista'); }} /> : <TablaCasos casos={lista} />}
      </Tarjeta>
    </>
  );
}

export default function PaginaCasos() {
  return <Suspense fallback={null}><Bandeja /></Suspense>;
}

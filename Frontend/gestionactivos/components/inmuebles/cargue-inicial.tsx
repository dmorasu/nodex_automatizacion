'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { FLUJOS_ASIGNACION } from '@/lib/inmuebles/dominio/actividades';
import { descargarXlsx } from '@/lib/inmuebles/datos/excel';
import { fmt } from '@/lib/inmuebles/dominio/calendario';
import type { FlujoAsignacion } from '@/lib/inmuebles/dominio/tipos';
import { api, nombreUsuario, useDatos } from '@/components/inmuebles/store';
import { avisar, Boton, cx, Icon, Kpi, Modal, num, Pildora, Selector, Tarjeta } from './ui';

// =====================================
// CARGUE INICIAL DESDE LA BASE EXCEL (etapa 2e, parte 2)
// En el prototipo se convertía en el navegador y se guardaba ahí; en Nodex lo hace el servidor
// (etapa 2d): primero la revisión (no escribe nada), luego la carga del MISMO archivo (huella
// sha256) y la lista de cargues, que se pueden deshacer mientras sus casos no tengan trabajo hecho.
// =====================================

type Fila = { fila: number; codigo: string };
type Revision = {
  sha256: string; archivo: string; flujo: FlujoAsignacion; filas: number; cargables: number; bloqueado: boolean;
  personasSinPerfil: { nombre: string; casos: number }[]; omitidos: Fila[];
  errores: (Fila & { errores: string[] })[]; avisos: (Fila & { avisos: string[] })[];
  comercialesNuevos: { nombre: string; correo: string }[]; dudasFechas: { casos: number; fechas: number }; porEstado: Record<string, number>;
};
type Cargue = { id: number; archivo: string; flujo: string | null; filas: number; cargados: number; omitidos: number; conError: number; estado: string; porId: number | null; deshechoPorId: number | null; deshechoEn: string | null; createdAt: string };

const enviar = (ruta: string, archivo: File, campos: Record<string, string>) => {
  const fd = new FormData();
  fd.append('archivo', archivo);
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  return api<unknown>(ruta, { method: 'POST', body: fd });
};

export function CargueInicial() {
  const { recargar } = useDatos();
  const ref = useRef<HTMLInputElement>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [flujo, setFlujo] = useState<FlujoAsignacion>(FLUJOS_ASIGNACION[0]);
  const [res, setRes] = useState<Revision | null>(null);
  const [trabajando, setTrabajando] = useState('');
  const [filtro, setFiltro] = useState<'error' | 'aviso' | 'omitido'>('error');
  const [cargues, setCargues] = useState<Cargue[]>([]);
  const [deshacer, setDeshacer] = useState<Cargue | null>(null);

  const leerCargues = useCallback(async () => {
    try { setCargues(await api<Cargue[]>('/cargues')); } catch (e) { avisar((e as Error).message, 'error'); }
  }, []);
  useEffect(() => { void leerCargues(); }, [leerCargues]);

  const analizar = async (f = archivo) => {
    if (!f) return;
    setRes(null); setTrabajando('Revisando el archivo…');
    try { setRes(await enviar('/cargue/revision', f, { flujo }) as Revision); }
    catch (e) { avisar((e as Error).message, 'error'); }
    setTrabajando('');
  };
  const cargar = async () => {
    if (!res || !archivo) return;
    setTrabajando('Guardando los casos…');
    try {
      const r = await enviar('/cargue', archivo, { flujo, sha256: res.sha256 }) as { cargados: number };
      avisar(`Cargue listo: ${num(r.cargados)} casos.`);
      setRes(null); setArchivo(null);
      await Promise.all([leerCargues(), recargar()]);
    } catch (e) { avisar((e as Error).message, 'error'); }
    setTrabajando('');
  };
  const confirmarDeshacer = async () => {
    if (!deshacer) return;
    setTrabajando('Deshaciendo el cargue…');
    try {
      const r = await api<{ casosBorrados: number }>(`/cargues/${deshacer.id}/deshacer`, { method: 'POST' });
      avisar(`Cargue deshecho: ${num(r.casosBorrados)} casos quitados.`);
      setDeshacer(null);
      await Promise.all([leerCargues(), recargar()]);
    } catch (e) { avisar((e as Error).message, 'error'); }
    setTrabajando('');
  };

  const lista = !res ? [] : filtro === 'error'
    ? res.errores.map((f) => ({ ...f, tipo: 'error' as const, textos: f.errores }))
    : filtro === 'aviso' ? res.avisos.map((f) => ({ ...f, tipo: 'aviso' as const, textos: f.avisos }))
      : res.omitidos.map((f) => ({ ...f, tipo: 'omitido' as const, textos: ['El código ya existe en la plataforma.'] }));

  return (
    <div className="space-y-5">
      <Tarjeta titulo="Cargue inicial desde la base Excel">
        <div className="flex flex-wrap items-center gap-3">
          <input ref={ref} type="file" accept=".xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setArchivo(f); void analizar(f); } e.target.value = ''; }} />
          <Boton icono="upload" disabled={!!trabajando} onClick={() => ref.current?.click()}>Subir la base Excel</Boton>
          <Selector value={flujo} onChange={(e) => { setFlujo(e.target.value as FlujoAsignacion); setRes(null); }} className="w-56" aria-label="Flujo de asignación">{FLUJOS_ASIGNACION.map((x) => <option key={x}>{x}</option>)}</Selector>
          {archivo && <span className="flex items-center gap-2 text-sm"><Icon n="file" className="h-4 w-4 text-primario" />{archivo.name}</span>}
          {archivo && !res && !trabajando && <Boton v="secundario" icono="search" onClick={() => void analizar()}>Revisar</Boton>}
        </div>
        {trabajando && <p className="mt-3 flex items-center gap-2 text-sm text-tinta-suave"><span className="h-4 w-4 animate-spin rounded-full border-2 border-primario border-t-transparent" />{trabajando}</p>}
      </Tarjeta>

      {res && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
            <Kpi etiqueta="Casos en la hoja" valor={num(res.filas)} icono="layers" />
            <Kpi etiqueta="Se cargan" valor={num(res.cargables)} tono="verde" icono="check" />
            <Kpi etiqueta="Con error" valor={num(res.errores.length)} tono={res.errores.length ? 'rojo' : 'verde'} icono="x" />
            <Kpi etiqueta="Ya existen" valor={num(res.omitidos.length)} icono="copy" />
            <Kpi etiqueta="Con avisos" valor={num(res.avisos.length)} tono="ambar" icono="alert" />
            <Kpi etiqueta="Fechas por aprobar" valor={num(res.dudasFechas.fechas)} tono={res.dudasFechas.fechas ? 'ambar' : 'verde'} icono="clock" />
            <Kpi etiqueta="Gerentes comerciales nuevos" valor={num(res.comercialesNuevos.length)} icono="plus" />
          </div>

          {res.bloqueado && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
              <b>Personas de la base sin perfil en la línea:</b>
              <ul className="mt-1 list-disc pl-5">{res.personasSinPerfil.map((p) => <li key={p.nombre}>{p.nombre} · {num(p.casos)} {p.casos === 1 ? 'caso' : 'casos'}</li>)}</ul>
              <Link href="/administracion" className="mt-2 inline-block font-medium underline">Ir a Administración</Link>
            </div>
          )}

          {Object.keys(res.porEstado).length > 0 && (
            <div className="flex flex-wrap gap-2">{Object.entries(res.porEstado).map(([e, n]) => <Pildora key={e} className="bg-fondo text-tinta">{e}: <b className="ml-1">{num(n)}</b></Pildora>)}</div>
          )}

          <Tarjeta titulo="Revisión fila por fila" cuerpo="p-0" acciones={<div className="flex items-center gap-2">
            {res.errores.length > 0 && <Boton v="secundario" icono="download" onClick={() => descargarXlsx('errores_cargue_base.xlsx', [{ nombre: 'Errores', filas: [['FILA', 'CÓDIGO', 'QUÉ CORREGIR'], ...res.errores.map((f) => [f.fila, f.codigo, f.errores.join(' · ')])], anchos: [8, 14, 110] }])}>Descargar errores</Boton>}
            <div className="flex rounded-lg border border-borde bg-white p-0.5 text-xs">{([['error', `Errores (${res.errores.length})`], ['aviso', `Avisos (${res.avisos.length})`], ['omitido', `Ya existen (${res.omitidos.length})`]] as const).map(([id, t]) => <button key={id} onClick={() => setFiltro(id)} className={cx('rounded-md px-2.5 py-1 font-medium', filtro === id ? 'bg-primario text-white' : 'text-tinta-suave')}>{t}</button>)}</div>
          </div>}>
            <div className="max-h-[420px] overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-fondo text-left text-xs text-tinta-suave"><tr>{['Fila', 'Código', 'Observaciones'].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
                <tbody>{lista.slice(0, 500).map((f) => (
                  <tr key={`${f.tipo}-${f.fila}-${f.codigo}`} className={cx('border-t border-borde-suave align-top', f.tipo === 'error' && 'bg-red-50/50')}>
                    <td className="px-3 py-1.5 text-xs tabular-nums text-tinta-tenue">{f.fila}</td>
                    <td className="px-3 py-1.5 font-medium">{f.codigo}</td>
                    <td className="px-3 py-1.5 text-xs">{f.textos.map((t) => <div key={t} className={f.tipo === 'error' ? 'text-rojo' : 'text-tinta-suave'}>{t}</div>)}</td>
                  </tr>
                ))}</tbody>
              </table>
              {!lista.length && <p className="px-4 py-4 text-sm text-tinta-suave">Nada que mostrar.</p>}
            </div>
          </Tarjeta>

          <div className="flex flex-wrap items-center justify-end gap-3 rounded-xl border border-primario/40 bg-primario-suave/40 px-4 py-3">
            <span className="text-sm text-tinta-suave">Se cargarán <b className="text-tinta">{num(res.cargables)}</b> casos.</span>
            <Boton icono="check" disabled={!!trabajando || !res.cargables || res.bloqueado} onClick={() => void cargar()}>Confirmar cargue</Boton>
          </div>
        </>
      )}

      <Tarjeta titulo="Cargues realizados" cuerpo="p-0">
        {cargues.length ? (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="bg-fondo text-left text-xs text-tinta-suave"><tr>{['Fecha', 'Archivo', 'Flujo', 'Cargados', 'Ya existían', 'Con error', 'Por', 'Estado', ''].map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>{cargues.map((c) => (
              <tr key={c.id} className="border-t border-borde-suave">
                <td className="whitespace-nowrap px-3 py-2 tabular-nums">{fmt(c.createdAt.slice(0, 10))}</td>
                <td className="max-w-[260px] truncate px-3 py-2">{c.archivo}</td>
                <td className="px-3 py-2 text-xs">{c.flujo ?? '—'}</td>
                <td className="px-3 py-2 tabular-nums">{num(c.cargados)}</td>
                <td className="px-3 py-2 tabular-nums">{num(c.omitidos)}</td>
                <td className="px-3 py-2 tabular-nums">{num(c.conError)}</td>
                <td className="px-3 py-2 text-xs">{nombreUsuario(c.porId ? String(c.porId) : null)}</td>
                <td className="px-3 py-2">{c.estado === 'CARGADO' ? <Pildora className="bg-green-50 text-green-700">Cargado</Pildora> : <Pildora className="bg-fondo text-tinta-suave">Deshecho {c.deshechoEn ? fmt(c.deshechoEn.slice(0, 10)) : ''}</Pildora>}</td>
                <td className="px-3 py-2 text-right">{c.estado === 'CARGADO' && <Boton v="secundario" icono="x" disabled={!!trabajando} onClick={() => setDeshacer(c)}>Deshacer</Boton>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <p className="px-5 py-4 text-sm text-tinta-suave">Aún no hay cargues.</p>}
      </Tarjeta>

      <Modal abierto={!!deshacer} onCerrar={() => setDeshacer(null)} titulo="¿Deshacer este cargue?" pie={<><Boton v="secundario" onClick={() => setDeshacer(null)}>Cancelar</Boton><Boton v="peligro" icono="x" disabled={!!trabajando} onClick={() => void confirmarDeshacer()}>Deshacer cargue</Boton></>}>
        {deshacer && <p className="text-sm">Se quitarán los {num(deshacer.cargados)} casos de <b>{deshacer.archivo}</b> con sus gestiones de la base.</p>}
      </Modal>
    </div>
  );
}

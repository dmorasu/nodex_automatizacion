'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Caso } from '@/lib/inmuebles/dominio/tipos';
import { hoy } from '@/lib/inmuebles/dominio/calendario';
import { api, ErrorApi, useDatos } from './store';
import Link from 'next/link';
import { Area, Boton, Buscable, Campo, cx, Entrada, Icon, ModalTrabajo, pesos, Pildora, Selector, Vacio, avisar } from './ui';
import { CampoDireccion, type LugarElegido } from './campo-direccion';

// =====================================
// TRÁMITES, GASTOS Y ANTICIPOS DESDE EL CASO (etapa 4)
// Pestaña de la ficha: lo creado desde el caso con su estado de hoy, y tres botones que abren un modal
// con los datos del caso ya puestos. La analista elige y confirma; el servidor completa lo demás
// (locatario, matrícula, contrato, operación de la línea) y deja la gestión en el historial.
// =====================================

type Opcion = { id: number; nombre: string };
type Opciones = {
  catalogos: {
    tramites: Opcion[];
    entidades: Opcion[];
    municipios: { id: number; nombre: string; departamento: string | null }[];
    gastos: { bolsas: Opcion[]; tiposGasto: (Opcion & { codigo: string })[]; formasPago: Opcion[] } | null;
    bolsasAnticipo: Opcion[];
  };
  caso: { municipioId: number | null; entidadId: number | null; matricula: string; contrato: string | null; locatario: string; documento: string; notaria: string | null; descripcionInmueble: string };
  linea: { operacionId: number | null; clienteEmpresarialId: number | null };
};
// Documento de un trámite: el caso no lo copia, lo lee del trámite (documentosTramites.ts del Backend)
type DocTramite = { id: number; nombre: string; tipo: string | null; tamanoKb: number; fecha: string };
type Vinculo = { tipo: 'TRAMITE' | 'GASTO' | 'ANTICIPO'; id: number; numero: string; descripcion: string; estado: string; valor: number | null; creado: string; tramiteId?: number | null; documentos?: DocTramite[] };
type Beneficiario = { id: number; tipoIdentificacion: string; identificacion: string; nombre: string; banco: string | null };
type Panel = 'tramite' | 'gastos' | 'anticipo' | null;

const TIPO_NOMBRE: Record<Vinculo['tipo'], string> = { TRAMITE: 'Trámite', GASTO: 'Gasto', ANTICIPO: 'Anticipo' };
// «2026-11-22T20:45:18.806Z» → «22-11-2026» (sin toLocale*: errores de hidratación)
const fechaCorta = (iso: string) => iso.slice(0, 10).split('-').reverse().join('-');
const soloNumero = (v: string) => v.replace(/[^\d]/g, '');
const mensaje = (e: unknown) => (e instanceof ErrorApi || e instanceof Error ? e.message : 'Hubo un error, intenta de nuevo');

const tonoEstado = (estado: string) => {
  const e = estado.toLowerCase();
  if (/finaliz|pagad|confirmad|facturad/.test(e)) return 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200';
  if (/anulad|desist|rechaz|novedad/.test(e)) return 'bg-red-50 text-red-700 ring-1 ring-red-200';
  return 'bg-cyan-50 text-cyan-700 ring-1 ring-cyan-200';
};

export function TramitesGastos({ caso, editable }: { caso: Caso; editable: boolean }) {
  const { apps, refrescar } = useDatos();
  const [vinculos, setVinculos] = useState<Vinculo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opciones, setOpciones] = useState<Opciones | null>(null);
  const [panel, setPanel] = useState<Panel>(null);

  const cargar = useCallback(async () => {
    try {
      setError(null);
      setVinculos(await api<Vinculo[]>(`/casos/${encodeURIComponent(caso.codigo)}/vinculos`));
    } catch (e) {
      setError(mensaje(e));
    }
  }, [caso.codigo]);
  useEffect(() => { void cargar(); }, [cargar]);
  // Las opciones (con la configuración de la línea) se piden al abrir la pestaña: si a la línea le falta la
  // operación o el cliente empresarial, se dice antes de abrir el formulario y no después de llenarlo
  useEffect(() => {
    if (!editable) return;
    api<Opciones>(`/casos/${encodeURIComponent(caso.codigo)}/vinculos/opciones`).then(setOpciones).catch(() => undefined);
  }, [editable, caso.codigo]);
  const sinOperacion = !!opciones && !opciones.linea.operacionId;
  const sinCliente = !!opciones && !opciones.linea.clienteEmpresarialId;

  const abrir = async (p: Panel) => {
    setPanel(p);
    if (opciones) return;
    try {
      setOpciones(await api<Opciones>(`/casos/${encodeURIComponent(caso.codigo)}/vinculos/opciones`));
    } catch (e) {
      avisar(mensaje(e), 'error');
      setPanel(null);
    }
  };
  const cerrar = useCallback(() => setPanel(null), []);
  const alCrear = async (texto: string) => {
    avisar(texto);
    setPanel(null);
    await Promise.all([cargar(), refrescar([caso.codigo])]);
  };

  const enlace = (v: Vinculo) => {
    if (v.tipo === 'TRAMITE') return apps.tramites ? `${apps.tramites}/center/solicitudTramites/${v.id}` : null;
    if (!apps.gastos) return null;
    return v.tipo === 'GASTO' ? `${apps.gastos}/solicitudes/${v.id}` : `${apps.gastos}/anticipos/${v.id}`;
  };
  const tramites = (vinculos ?? []).filter((v) => v.tipo === 'TRAMITE');

  return (
    <div className="space-y-4">
      {editable && (sinOperacion || sinCliente) && (
        <div className="flex flex-wrap items-start gap-2 rounded-md bg-amber-50 px-3 py-2.5 text-xs text-amber-800 ring-1 ring-amber-200">
          <Icon n="alert" className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">
            {sinOperacion
              ? <>Para crear trámites, gastos y anticipos, la línea necesita su <b>operación</b> (centro de costos){sinCliente ? <> y su <b>cliente empresarial</b></> : null}.</>
              : <>Para solicitar anticipos, la línea necesita su <b>cliente empresarial</b>.</>}
            {' '}Se asigna en Administración → Líneas → Editar.
          </span>
          <Link href="/administracion" className="shrink-0 font-semibold text-amber-900 underline-offset-2 hover:underline">Ir a Administración</Link>
        </div>
      )}
      {editable && (
        <div className="flex flex-wrap gap-2">
          <Boton icono="plus" disabled={sinOperacion} onClick={() => abrir('tramite')}>Crear trámite</Boton>
          <Boton v="secundario" icono="plus" disabled={sinOperacion} onClick={() => abrir('gastos')}>Crear gastos</Boton>
          <Boton v="secundario" icono="plus" disabled={sinOperacion || sinCliente} onClick={() => abrir('anticipo')}>Solicitar anticipo</Boton>
        </div>
      )}

      {error && <p className="text-xs text-rojo">{error}</p>}
      {vinculos === null && !error && <p className="text-xs text-tinta-tenue">Cargando…</p>}
      {vinculos?.length === 0 && <Vacio titulo="Sin trámites ni gastos creados desde este caso" icono="link" />}
      {!!vinculos?.length && (
        <div className="-mx-5 overflow-x-auto">
          <table className="w-full min-w-[640px] text-xs">
            <thead>
              <tr className="border-y border-borde bg-fondo text-left text-[11px] font-semibold uppercase tracking-wide text-tinta-tenue">
                <th className="px-5 py-2">Tipo</th><th className="px-3 py-2">Número</th><th className="px-3 py-2">Detalle</th>
                <th className="px-3 py-2 text-right">Valor</th><th className="px-3 py-2">Estado</th><th className="px-5 py-2">Creado</th>
              </tr>
            </thead>
            <tbody>
              {vinculos.map((v) => {
                const href = enlace(v);
                return (
                  <tr key={`${v.tipo}-${v.id}`} className="border-b border-borde last:border-0">
                    <td className="px-5 py-2.5 font-medium text-slate-700">{TIPO_NOMBRE[v.tipo]}</td>
                    <td className="px-3 py-2.5">
                      {href
                        ? <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-cyan-700 hover:underline">{v.numero}<Icon n="right" className="h-3 w-3" /></a>
                        : <span className="font-semibold">{v.numero}</span>}
                    </td>
                    <td className="max-w-[260px] truncate px-3 py-2.5 text-tinta-suave" title={v.descripcion}>{v.descripcion || '—'}{v.tipo === 'GASTO' && v.tramiteId ? ` · #${v.tramiteId}` : ''}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{v.valor === null ? '—' : pesos(v.valor)}</td>
                    <td className="px-3 py-2.5">{v.estado ? <Pildora className={tonoEstado(v.estado)}>{v.estado}</Pildora> : '—'}</td>
                    <td className="px-5 py-2.5 text-tinta-tenue tabular-nums">{fechaCorta(v.creado)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tramites.some((t) => t.documentos?.length) && (
        <div className="space-y-3 border-t border-borde pt-4">
          <h4 className="text-[11px] font-semibold uppercase tracking-wide text-tinta-tenue">Documentos de los trámites</h4>
          {tramites.filter((t) => t.documentos?.length).map((t) => (
            <div key={t.id} className="rounded-lg border border-borde">
              <div className="flex items-center gap-2 border-b border-borde bg-fondo px-3 py-2 text-xs">
                <Icon n="file" className="h-3.5 w-3.5 text-tinta-tenue" />
                <span className="font-semibold text-slate-700">Trámite {t.numero}</span>
                <span className="truncate text-tinta-suave">{t.descripcion}</span>
                <span className="ml-auto shrink-0 text-[11px] text-tinta-tenue">{t.documentos!.length}</span>
              </div>
              <ul className="divide-y divide-borde">
                {t.documentos!.map((d) => {
                  const url = `/api/backend/activos/inmuebles/casos/${encodeURIComponent(caso.codigo)}/tramites/${t.id}/documentos/${d.id}/archivo`;
                  return (
                    <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-xs">
                      <span className="min-w-0 flex-1 truncate font-medium text-slate-700" title={d.nombre}>{d.nombre}</span>
                      <span className="text-[11px] text-tinta-tenue tabular-nums">{fechaCorta(d.fecha)} · {d.tamanoKb} KB</span>
                      <span className="inline-flex items-center gap-2">
                        <a href={url} target="_blank" rel="noreferrer" className="font-medium text-primario hover:underline">Previsualizar</a>
                        <a href={`${url}?descargar=1`} className="font-medium text-primario hover:underline">Descargar</a>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}

      {editable && (
        <ModalTrabajo abierto={panel !== null} onCerrar={cerrar} ancho={panel === 'gastos' ? 'sm:max-w-[720px]' : 'sm:max-w-[560px]'}
          titulo={panel === 'tramite' ? 'Crear trámite' : panel === 'gastos' ? 'Crear gastos' : 'Solicitar anticipo'}
          sub={<>{caso.locatario} · Matrícula {caso.matricula || '—'}</>}>
          {!opciones && <p className="text-xs text-tinta-tenue">Cargando…</p>}
          {opciones && panel === 'tramite' && <FormTramite caso={caso} op={opciones} onCreado={alCrear} />}
          {opciones && panel === 'gastos' && <FormGastos caso={caso} op={opciones} tramites={tramites} onCreado={alCrear} />}
          {opciones && panel === 'anticipo' && <FormAnticipo caso={caso} op={opciones} onCreado={alCrear} />}
        </ModalTrabajo>
      )}
    </div>
  );
}

// ── Gasto (una fila) ──

type FilaGasto = { tipoGastoId: string; conceptoPago: string; valorSolicitado: string; bolsaId: string; formaPagoId: string; reembolsable: boolean; beneficiario: Beneficiario | null; nuevo: { tipoIdentificacion: string; identificacion: string; nombre: string } | null };
const filaVacia = (anterior?: FilaGasto): FilaGasto => ({
  tipoGastoId: anterior?.tipoGastoId ?? '', conceptoPago: '', valorSolicitado: '',
  // Bolsa, forma de pago y beneficiario se repiten de la fila anterior: casi siempre son los mismos
  bolsaId: anterior?.bolsaId ?? '', formaPagoId: anterior?.formaPagoId ?? '', reembolsable: anterior?.reembolsable ?? true,
  beneficiario: anterior?.beneficiario ?? null, nuevo: anterior?.nuevo ? { ...anterior.nuevo } : null
});
const gastoParaEnviar = (f: FilaGasto) => ({
  tipoGastoId: Number(f.tipoGastoId), conceptoPago: f.conceptoPago, valorSolicitado: Number(soloNumero(f.valorSolicitado)),
  bolsaId: Number(f.bolsaId), formaPagoId: Number(f.formaPagoId), reembolsable: f.reembolsable,
  ...(f.beneficiario ? { beneficiarioId: f.beneficiario.id } : { beneficiario: f.nuevo })
});
const faltaEnGasto = (f: FilaGasto) =>
  !f.tipoGastoId ? 'el tipo de gasto' : !f.conceptoPago.trim() ? 'el concepto' : !Number(soloNumero(f.valorSolicitado)) ? 'el valor'
    : !f.bolsaId ? 'la bolsa' : !f.formaPagoId ? 'la forma de pago'
      : !f.beneficiario && !(f.nuevo?.identificacion.trim() && f.nuevo.nombre.trim()) ? 'el beneficiario' : null;

function CamposGasto({ fila, op, onCambio }: { fila: FilaGasto; op: Opciones; onCambio: (f: FilaGasto) => void }) {
  const g = op.catalogos.gastos;
  const set = (p: Partial<FilaGasto>) => onCambio({ ...fila, ...p });
  if (!g) return null;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Campo etiqueta="Tipo de gasto" req>
        <Selector value={fila.tipoGastoId} onChange={(e) => set({ tipoGastoId: e.target.value })}>
          <option value="">Elige…</option>
          {g.tiposGasto.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
        </Selector>
      </Campo>
      <Campo etiqueta="Valor" req>
        <Entrada inputMode="numeric" value={fila.valorSolicitado ? `$ ${Number(soloNumero(fila.valorSolicitado)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}` : ''} onChange={(e) => set({ valorSolicitado: soloNumero(e.target.value) })} placeholder="$ 0" />
      </Campo>
      <Campo etiqueta="Concepto" req className="sm:col-span-2">
        <Entrada value={fila.conceptoPago} maxLength={500} onChange={(e) => set({ conceptoPago: e.target.value })} />
      </Campo>
      <Campo etiqueta="Bolsa" req>
        <Selector value={fila.bolsaId} onChange={(e) => set({ bolsaId: e.target.value })}>
          <option value="">Elige…</option>
          {g.bolsas.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
        </Selector>
      </Campo>
      <Campo etiqueta="Forma de pago" req>
        <Selector value={fila.formaPagoId} onChange={(e) => set({ formaPagoId: e.target.value })}>
          <option value="">Elige…</option>
          {g.formasPago.map((f) => <option key={f.id} value={f.id}>{f.nombre}</option>)}
        </Selector>
      </Campo>
      <div className="sm:col-span-2">
        <ElegirBeneficiario fila={fila} onCambio={set} />
      </div>
      <label className="flex items-center gap-2 text-xs text-slate-600 sm:col-span-2">
        <input type="checkbox" checked={fila.reembolsable} onChange={(e) => set({ reembolsable: e.target.checked })} className="h-4 w-4 accent-cyan-600" />
        Reembolsable
      </label>
    </div>
  );
}

// Beneficiario: se busca en los terceros de Gastos o se escribe uno nuevo (Gastos lo crea al guardar)
function ElegirBeneficiario({ fila, onCambio }: { fila: FilaGasto; onCambio: (p: Partial<FilaGasto>) => void }) {
  const [q, setQ] = useState('');
  const [lista, setLista] = useState<Beneficiario[]>([]);
  const turno = useRef(0);
  useEffect(() => {
    const t = q.trim();
    if (t.length < 3) return;
    const n = ++turno.current;
    const espera = setTimeout(async () => {
      try {
        const r = await api<Beneficiario[]>(`/beneficiarios?busqueda=${encodeURIComponent(t)}`);
        if (n === turno.current) setLista(r);
      } catch { /* la búsqueda se puede reintentar escribiendo */ }
    }, 300);
    return () => clearTimeout(espera);
  }, [q]);

  if (fila.beneficiario) {
    const b = fila.beneficiario;
    return (
      <Campo etiqueta="Beneficiario" req>
        <div className="flex h-10 items-center justify-between gap-2 rounded-md border border-borde bg-fondo px-3 text-xs">
          <span className="truncate"><b className="font-semibold text-slate-700">{b.nombre}</b> · {b.tipoIdentificacion} {b.identificacion}{b.banco ? ` · ${b.banco}` : ''}</span>
          <button type="button" onClick={() => onCambio({ beneficiario: null })} className="text-tinta-tenue hover:text-slate-600" aria-label="Cambiar beneficiario"><Icon n="x" /></button>
        </div>
      </Campo>
    );
  }
  if (fila.nuevo) {
    const n = fila.nuevo;
    const set = (p: Partial<typeof n>) => onCambio({ nuevo: { ...n, ...p } });
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-600">Beneficiario nuevo<span className="text-rojo"> *</span></span>
          <button type="button" onClick={() => onCambio({ nuevo: null })} className="text-xs font-semibold text-cyan-700 hover:underline">Buscar uno existente</button>
        </div>
        <div className="grid grid-cols-[90px_1fr] gap-2">
          <Selector value={n.tipoIdentificacion} onChange={(e) => set({ tipoIdentificacion: e.target.value })}>
            {['NIT', 'CC', 'CE', 'PA'].map((t) => <option key={t}>{t}</option>)}
          </Selector>
          <Entrada value={n.identificacion} maxLength={20} onChange={(e) => set({ identificacion: e.target.value })} placeholder="Identificación" />
        </div>
        <Entrada value={n.nombre} maxLength={200} onChange={(e) => set({ nombre: e.target.value })} placeholder="Nombre" />
      </div>
    );
  }
  return (
    <Campo etiqueta="Beneficiario" req>
      <div className="relative">
        <Entrada value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca por nombre o identificación" />
        {q.trim().length >= 3 && !!lista.length && (
          <div className="absolute z-10 mt-1 max-h-56 w-full overflow-y-auto rounded-md border border-borde bg-white shadow-lg">
            {lista.map((b) => (
              <button type="button" key={b.id} onClick={() => { onCambio({ beneficiario: b }); setQ(''); }} className="block w-full px-3 py-2 text-left text-xs hover:bg-fondo">
                <b className="font-semibold text-slate-700">{b.nombre}</b> <span className="text-tinta-tenue">· {b.tipoIdentificacion} {b.identificacion}{b.banco ? ` · ${b.banco}` : ''}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <button type="button" onClick={() => onCambio({ nuevo: { tipoIdentificacion: 'NIT', identificacion: '', nombre: '' } })} className="mt-1.5 text-xs font-semibold text-cyan-700 hover:underline">No está: escribir uno nuevo</button>
    </Campo>
  );
}

// ── Crear trámite ──

function FormTramite({ caso, op, onCreado }: { caso: Caso; op: Opciones; onCreado: (t: string) => Promise<void> }) {
  const [f, setF] = useState({
    tramiteId: '', entidadId: op.caso.entidadId ? String(op.caso.entidadId) : '', municipioId: op.caso.municipioId ? String(op.caso.municipioId) : '',
    direccion: '', detalle: '', fechaEntregaResultado: '', documentosAportados: false
  });
  const [conGasto, setConGasto] = useState(false);
  const [gasto, setGasto] = useState<FilaGasto>(filaVacia());
  const [enviando, setEnviando] = useState(false);
  // Punto exacto elegido en Google: va con el trámite (para las rutas de mensajeros), como en Trámites
  const [lugar, setLugar] = useState<LugarElegido | null>(null);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const sinOperacion = !op.linea.operacionId;
  const alElegirLugar = (l: LugarElegido | null) => {
    setLugar(l);
    // Propone el municipio del lugar si está en el catálogo
    if (l?.municipioId && op.catalogos.municipios.some((m) => m.id === l.municipioId)) set({ municipioId: String(l.municipioId) });
  };

  const falta = !f.tramiteId ? 'el tipo de trámite' : !f.entidadId ? 'la entidad' : !f.municipioId ? 'el municipio' : !f.direccion.trim() ? 'la dirección'
    : !f.detalle.trim() ? 'el detalle' : !f.fechaEntregaResultado ? 'la fecha de entrega' : conGasto ? faltaEnGasto(gasto) : null;

  const guardar = async () => {
    if (falta) return avisar(`Falta ${falta}`, 'aviso');
    setEnviando(true);
    try {
      const r = await api<{ tramiteId: number; gastoCodigo: string | null }>(`/casos/${encodeURIComponent(caso.codigo)}/tramites`, {
        method: 'POST',
        json: { ...f, tramiteId: Number(f.tramiteId), entidadId: Number(f.entidadId), municipioId: Number(f.municipioId), gasto: conGasto ? gastoParaEnviar(gasto) : null, latitud: lugar?.latitud ?? null, longitud: lugar?.longitud ?? null }
      });
      await onCreado(`Trámite #${r.tramiteId} creado${r.gastoCodigo ? ` con el gasto ${r.gastoCodigo}` : ''}`);
    } catch (e) {
      avisar(mensaje(e), 'error');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="space-y-4">
      {sinOperacion && <AvisoLinea />}
      <Campo etiqueta="Tipo de trámite" req>
        <Buscable opciones={op.catalogos.tramites.map((t) => ({ v: String(t.id), t: t.nombre }))} valor={f.tramiteId} onCambio={(v) => set({ tramiteId: v })} placeholder="Busca el tipo de trámite" />
      </Campo>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Entidad" req>
          <Selector value={f.entidadId} onChange={(e) => set({ entidadId: e.target.value })}>
            <option value="">Elige…</option>
            {op.catalogos.entidades.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
          </Selector>
        </Campo>
        <Campo etiqueta="Fecha de entrega" req>
          <Entrada type="date" min={hoy()} value={f.fechaEntregaResultado} onChange={(e) => set({ fechaEntregaResultado: e.target.value })} />
        </Campo>
      </div>
      <Campo etiqueta="Municipio" req>
        <Buscable opciones={op.catalogos.municipios.map((m) => ({ v: String(m.id), t: m.nombre, d: m.departamento ?? undefined }))} valor={f.municipioId} onCambio={(v) => set({ municipioId: v })} placeholder="Busca el municipio" />
      </Campo>
      <Campo etiqueta="Dirección" req>
        <CampoDireccion valor={f.direccion} onCambio={(direccion) => set({ direccion })} onLugar={alElegirLugar} />
      </Campo>
      <Campo etiqueta="Detalle" req>
        <Area value={f.detalle} maxLength={200} onChange={(e) => set({ detalle: e.target.value })} />
      </Campo>
      <div className="rounded-md bg-fondo px-3 py-2 text-xs text-tinta-suave">
        <div>Cliente: <b className="font-semibold text-slate-700">{op.caso.locatario}</b> · {op.caso.documento}</div>
        <div>Matrícula: <b className="font-semibold text-slate-700">{op.caso.matricula || '—'}</b>{op.caso.notaria ? <> · Notaría: {op.caso.notaria}</> : null}</div>
      </div>
      <label className="flex items-center gap-2 text-xs text-slate-600">
        <input type="checkbox" checked={f.documentosAportados} onChange={(e) => set({ documentosAportados: e.target.checked })} className="h-4 w-4 accent-cyan-600" />
        Documentos aportados
      </label>
      <label className="flex items-center gap-2 text-xs text-slate-600">
        <input type="checkbox" checked={conGasto} onChange={(e) => setConGasto(e.target.checked)} className="h-4 w-4 accent-cyan-600" />
        Lleva gasto
      </label>
      {conGasto && <div className="rounded-md border border-borde p-3"><CamposGasto fila={gasto} op={op} onCambio={setGasto} /></div>}
      <div className="flex justify-end border-t border-borde pt-4">
        <Boton icono="check" disabled={enviando || sinOperacion} onClick={guardar}>{enviando ? 'Creando…' : 'Crear trámite'}</Boton>
      </div>
    </div>
  );
}

// ── Crear gastos (varios a la vez) ──

function FormGastos({ caso, op, tramites, onCreado }: { caso: Caso; op: Opciones; tramites: Vinculo[]; onCreado: (t: string) => Promise<void> }) {
  const [filas, setFilas] = useState<FilaGasto[]>([filaVacia()]);
  const [tramiteId, setTramiteId] = useState('');
  const [enviando, setEnviando] = useState(false);
  const sinOperacion = !op.linea.operacionId;
  const total = filas.reduce((s, f) => s + Number(soloNumero(f.valorSolicitado) || 0), 0);

  const guardar = async () => {
    const i = filas.findIndex((f) => faltaEnGasto(f));
    if (i >= 0) return avisar(`${filas.length > 1 ? `Gasto ${i + 1}: falta` : 'Falta'} ${faltaEnGasto(filas[i])}`, 'aviso');
    setEnviando(true);
    try {
      const r = await api<{ creados: { codigo: string }[] }>(`/casos/${encodeURIComponent(caso.codigo)}/gastos`, {
        method: 'POST', json: { tramiteId: tramiteId ? Number(tramiteId) : null, gastos: filas.map(gastoParaEnviar) }
      });
      await onCreado(r.creados.length === 1 ? `Gasto ${r.creados[0].codigo} creado` : `${r.creados.length} gastos creados`);
    } catch (e) {
      avisar(mensaje(e), 'error');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="space-y-4">
      {sinOperacion && <AvisoLinea />}
      {!!tramites.length && (
        <Campo etiqueta="Trámite">
          <Selector value={tramiteId} onChange={(e) => setTramiteId(e.target.value)}>
            <option value="">Sin trámite</option>
            {tramites.map((t) => <option key={t.id} value={t.id}>{t.numero} · {t.descripcion}</option>)}
          </Selector>
        </Campo>
      )}
      {filas.map((f, i) => (
        <div key={i} className="rounded-md border border-borde p-3">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">Gasto {i + 1}</span>
            {filas.length > 1 && <button type="button" onClick={() => setFilas((x) => x.filter((_, j) => j !== i))} className="text-xs font-semibold text-rojo hover:underline">Quitar</button>}
          </div>
          <CamposGasto fila={f} op={op} onCambio={(n) => setFilas((x) => x.map((y, j) => (j === i ? n : y)))} />
        </div>
      ))}
      {filas.length < 20 && <Boton v="fantasma" icono="plus" onClick={() => setFilas((x) => [...x, filaVacia(x[x.length - 1])])}>Agregar otro gasto</Boton>}
      <div className="flex items-center justify-between border-t border-borde pt-4">
        <span className={cx('text-xs', total ? 'text-slate-700' : 'text-tinta-tenue')}>Total <b className="font-semibold tabular-nums">{pesos(total)}</b></span>
        <Boton icono="check" disabled={enviando || sinOperacion} onClick={guardar}>{enviando ? 'Creando…' : filas.length === 1 ? 'Crear gasto' : `Crear ${filas.length} gastos`}</Boton>
      </div>
    </div>
  );
}

// ── Solicitar anticipo ──

function FormAnticipo({ caso, op, onCreado }: { caso: Caso; op: Opciones; onCreado: (t: string) => Promise<void> }) {
  const bolsas = op.catalogos.bolsasAnticipo;
  const [f, setF] = useState({ bolsaId: bolsas.length === 1 ? String(bolsas[0].id) : '', valorConsignado: '', concepto: '', fechaConsignacion: hoy(), referenciaPago: '', observacion: '' });
  const [enviando, setEnviando] = useState(false);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const sinLinea = !op.linea.operacionId || !op.linea.clienteEmpresarialId;
  const falta = !f.bolsaId ? 'la bolsa' : !Number(f.valorConsignado) ? 'el valor' : !f.concepto.trim() ? 'el concepto' : !f.fechaConsignacion ? 'la fecha de consignación' : !f.referenciaPago.trim() ? 'la referencia del pago' : null;

  const guardar = async () => {
    if (falta) return avisar(`Falta ${falta}`, 'aviso');
    setEnviando(true);
    try {
      const r = await api<{ codigo: string }>(`/casos/${encodeURIComponent(caso.codigo)}/anticipos`, {
        method: 'POST', json: { ...f, bolsaId: Number(f.bolsaId), valorConsignado: Number(f.valorConsignado) }
      });
      await onCreado(`Anticipo ${r.codigo} solicitado`);
    } catch (e) {
      avisar(mensaje(e), 'error');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="space-y-4">
      {sinLinea && <AvisoLinea falta={!op.linea.operacionId ? 'la operación' : 'el cliente empresarial'} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Bolsa" req>
          <Selector value={f.bolsaId} onChange={(e) => set({ bolsaId: e.target.value })}>
            <option value="">Elige…</option>
            {bolsas.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
          </Selector>
        </Campo>
        <Campo etiqueta="Valor consignado" req>
          <Entrada inputMode="numeric" value={f.valorConsignado ? `$ ${f.valorConsignado.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}` : ''} onChange={(e) => set({ valorConsignado: soloNumero(e.target.value) })} placeholder="$ 0" />
        </Campo>
        <Campo etiqueta="Fecha de consignación" req>
          <Entrada type="date" max={hoy()} value={f.fechaConsignacion} onChange={(e) => set({ fechaConsignacion: e.target.value })} />
        </Campo>
        <Campo etiqueta="Referencia del pago" req>
          <Entrada value={f.referenciaPago} maxLength={100} onChange={(e) => set({ referenciaPago: e.target.value })} />
        </Campo>
      </div>
      <Campo etiqueta="Concepto" req>
        <Entrada value={f.concepto} maxLength={500} onChange={(e) => set({ concepto: e.target.value })} />
      </Campo>
      <Campo etiqueta="Observación">
        <Area value={f.observacion} maxLength={1000} onChange={(e) => set({ observacion: e.target.value })} />
      </Campo>
      <div className="rounded-md bg-fondo px-3 py-2 text-xs text-tinta-suave">
        Consigna: <b className="font-semibold text-slate-700">{op.caso.locatario}</b> · {op.caso.documento} · Matrícula {op.caso.matricula || '—'}
      </div>
      <div className="flex justify-end border-t border-borde pt-4">
        <Boton icono="check" disabled={enviando || sinLinea} onClick={guardar}>{enviando ? 'Solicitando…' : 'Solicitar anticipo'}</Boton>
      </div>
    </div>
  );
}

// Sin la operación (o, en el anticipo, sin el cliente empresarial) de la línea no se puede crear
const AvisoLinea = ({ falta = 'la operación' }: { falta?: string }) => (
  <div className="flex items-start gap-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">
    <Icon n="alert" className="mt-0.5 h-4 w-4 shrink-0" />
    Falta {falta} de la línea en Administración.
  </div>
);

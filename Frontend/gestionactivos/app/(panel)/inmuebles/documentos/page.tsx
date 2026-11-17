'use client';
import { prgActual } from '@/lib/inmuebles/dominio/motor';
import { RefCaso } from '@/components/inmuebles/casos';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useMemo, useState } from 'react';
import { CargarDocumento, DOC_ESTILO, DOC_TXT, EnlacesArchivo, PildoraPre, RevisionChecklist } from '@/components/inmuebles/documentos';
import { Encabezado } from '@/components/inmuebles/shell';
import { Entrada, Icon, Kpi, miles, Pestanas, Pildora, QuitarFiltros, Selector, Tarjeta, Vacio, Boton } from '@/components/inmuebles/ui';
import { ACT, ETAPAS, ETAPA_CORTA } from '@/lib/inmuebles/dominio/actividades';
import { diasHabiles, fmt } from '@/lib/inmuebles/dominio/calendario';
import { faltantes, puedeCargar, puedeRevisar, TIPO_DOC, TIPOS_DOCUMENTO, ultimoDoc } from '@/lib/inmuebles/dominio/documentos';
import { requiereSeguimiento } from '@/lib/inmuebles/dominio/indicadores';
import type { Caso, Documento } from '@/lib/inmuebles/dominio/tipos';
import { EQUIPO_NOMBRE } from '@/lib/inmuebles/datos/catalogos';
import { nombreUsuario, useDatos } from '@/components/inmuebles/store';

type Tab = 'revisar' | 'cargar' | 'repositorio';
const n = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Bandeja de revisión: documentos por revisar que le corresponden a la persona, con checklist. */
function PorRevisar() {
  const { casos, usuario, hoy, puedeVer } = useDatos();
  const [origen, setOrigen] = useState('');
  const [q, setQ] = useState('');
  const [rev, setRev] = useState<{ caso: Caso; doc: Documento } | null>(null);
  const filas = useMemo(() => {
    const out: { caso: Caso; doc: Documento; espera: number }[] = [];
    for (const c of casos) {
      if (usuario?.rol !== 'COORDINADOR' && usuario?.rol !== 'ABOGADO' && !puedeVer(c)) continue;
      // Solo casos activos: lo de casos cerrados no es una tarea pendiente (se consulta en el Repositorio).
      if (!requiereSeguimiento(c)) continue;
      if (q && !n(`${c.codigo} ${c.locatario} ${c.contratos.join(' ')} ${c.matricula}`).includes(n(q))) continue;
      for (const t of TIPOS_DOCUMENTO) {
        const d = ultimoDoc(c, t.id);
        if (!d || d.estado !== 'POR REVISAR' || !puedeRevisar(t, usuario) || (origen && d.origen !== origen)) continue;
        out.push({ caso: c, doc: d, espera: diasHabiles(d.fechaCarga.slice(0, 10), hoy) });
      }
    }
    return out.sort((a, b) => b.espera - a.espera);
  }, [casos, usuario, puedeVer, q, origen, hoy]);
  const revisadosHoy = casos.reduce((s, c) => s + c.documentos.filter((d) => d.fechaRevision === hoy && d.revisadoPor === usuario?.id).length, 0);
  const porEtapa = ETAPAS.map((e) => ({ e, n: filas.filter((f) => TIPO_DOC[f.doc.tipo]?.etapa === e).length })).filter((x) => x.n);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi etiqueta="Por revisar" valor={filas.length} icono="file" tono="ambar" sub={porEtapa.map((x) => `${x.n} ${ETAPA_CORTA[x.e].toLowerCase()}`).join(' · ') || undefined} />
        <Kpi etiqueta="Del portal del locatario" valor={filas.filter((f) => f.doc.origen === 'PORTAL').length} icono="upload" />
        <Kpi etiqueta="Esperando más de 1 día" valor={filas.filter((f) => f.espera > 1).length} icono="clock" tono={filas.some((f) => f.espera > 1) ? 'rojo' : 'verde'} />
        <Kpi etiqueta="Revisados hoy por ti" valor={revisadosHoy} icono="check" tono="verde" />
      </div>
      <div className="flex flex-wrap gap-2">
        <div className="relative w-72"><Icon n="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-tenue" /><Entrada value={q} onChange={(e) => setQ(e.target.value)} placeholder="Código, locatario, contrato o matrícula" className="pl-9" /></div>
        <Selector value={origen} onChange={(e) => setOrigen(e.target.value)} className="w-56"><option value="">Todos los orígenes</option><option value="PORTAL">Cargados por el locatario</option><option value="GPA">Cargados por GPA</option></Selector>
        <QuitarFiltros activo={!!(q || origen)} onClick={() => { setQ(''); setOrigen(''); }} />
      </div>
      <Tarjeta cuerpo="p-0">
        {filas.length ? (
          <ul className="divide-y divide-borde-suave">
            {filas.map(({ caso, doc, espera }) => {
              const t = TIPO_DOC[doc.tipo];
              return (
                <li key={caso.codigo + doc.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <Icon n="file" className="h-5 w-5 text-amber-600" />
                  <div className="min-w-[260px] flex-1">
                    <div className="text-xs font-medium">{t?.nombre ?? doc.tipo} <span className="text-[11px] font-normal text-tinta-tenue">· {t ? ETAPA_CORTA[t.etapa] : ''} · checklist de {t?.criterios.length || 2} puntos</span></div>
                    <div className="text-xs text-tinta-suave"><Link href={`/inmuebles/caso?id=${caso.codigo}&tab=docs`} className="font-semibold text-primario hover:underline">Contrato {caso.contratos[0]}</Link> · {prgActual(caso)} · {caso.locatario} · {ACT[caso.actividadId].nombre}</div>
                    <div className="text-[11px] text-tinta-tenue">{doc.nombreArchivo} · {doc.origen === 'PORTAL' ? 'locatario (portal)' : nombreUsuario(doc.cargadoPor)} · {fmt(doc.fechaCarga.slice(0, 10))}</div>
                    {doc.prerevision && <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs"><PildoraPre p={doc.prerevision} /><span className="text-tinta-suave">{doc.prerevision.motivo}</span></div>}
                  </div>
                  {espera > 1 && <Pildora className="bg-red-50 text-red-700">Esperando {espera} días hábiles</Pildora>}
                  <Boton icono="check" className="h-8 px-3 text-xs" onClick={() => setRev({ caso, doc })}>Revisar con checklist</Boton>
                </li>
              );
            })}
          </ul>
        ) : <Vacio titulo="No tienes documentos por revisar" icono="check" />}
      </Tarjeta>
      {rev && <RevisionChecklist caso={rev.caso} doc={rev.doc} onCerrar={() => setRev(null)} />}
    </div>
  );
}

/** Documentos que faltan por cargar en los casos de la persona (obligatorios de las etapas ya alcanzadas). */
function PorCargar() {
  const { casos, usuario } = useDatos();
  const [etapa, setEtapa] = useState('');
  const filas = useMemo(() => {
    const out: { caso: Caso; tipos: typeof TIPOS_DOCUMENTO }[] = [];
    for (const c of casos) {
      if (!requiereSeguimiento(c)) continue;
      if (usuario?.rol !== 'COORDINADOR' && c.analistaId !== usuario?.id) continue;
      const tipos = faltantes(c).filter((t) => puedeCargar(t, usuario) && (!etapa || t.etapa === etapa));
      if (tipos.length) out.push({ caso: c, tipos });
    }
    return out;
  }, [casos, usuario, etapa]);
  const total = filas.reduce((s, f) => s + f.tipos.length, 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Selector value={etapa} onChange={(e) => setEtapa(e.target.value)} className="w-60"><option value="">Todas las etapas</option>{ETAPAS.map((e) => <option key={e} value={e}>{e}</option>)}</Selector>
        <span className="text-xs text-tinta-suave"><b className="text-tinta">{total}</b> documentos obligatorios por cargar en <b className="text-tinta">{filas.length}</b> {usuario?.rol === 'COORDINADOR' ? 'casos' : 'casos tuyos'}.</span>
      </div>
      <Tarjeta cuerpo="p-0">
        {filas.length ? (
          <ul className="divide-y divide-borde-suave">
            {filas.slice(0, 80).map(({ caso, tipos }) => (
              <li key={caso.codigo} className="px-4 py-3">
                <div className="mb-1.5 text-xs"><Link href={`/inmuebles/caso?id=${caso.codigo}&tab=docs`} className="font-semibold text-primario hover:underline">Contrato {caso.contratos[0]}</Link> <span className="text-tinta-suave">· {prgActual(caso)}</span> <span className="text-tinta-suave">· {caso.locatario} · {ACT[caso.actividadId].nombre}</span></div>
                <div className="flex flex-wrap gap-2">
                  {tipos.map((t) => <span key={t.id} className="inline-flex items-center gap-2 rounded-lg border border-borde px-2 py-1 text-xs">{t.nombre}{t.carga.includes('LOCATARIO') ? <span className="text-tinta-tenue">(lo envía el locatario)</span> : null}<CargarDocumento caso={caso} tipo={t.id} compacto /></span>)}
                </div>
              </li>
            ))}
          </ul>
        ) : <Vacio titulo="No hay documentos obligatorios pendientes" icono="check" />}
      </Tarjeta>
    </div>
  );
}

/** Buscador del repositorio: todos los documentos de los casos que la persona puede ver. */
function Repositorio() {
  const { casos, puedeVer } = useDatos();
  const [q, setQ] = useState('');
  const [tipo, setTipo] = useState('');
  const [etapa, setEtapa] = useState('');
  const [estado, setEstado] = useState('');
  const [ver, setVer] = useState(100);
  const filas = useMemo(() => {
    const out: { caso: Caso; doc: Documento }[] = [];
    for (const c of casos) {
      if (!puedeVer(c)) continue;
      if (q && !n(`${c.codigo} ${c.locatario} ${c.contratos.join(' ')} ${c.matricula} ${c.prgs.map((p) => p.prg).join(' ')}`).includes(n(q))) continue;
      for (const d of c.documentos) {
        const t = TIPO_DOC[d.tipo];
        if ((tipo && d.tipo !== tipo) || (etapa && t?.etapa !== etapa) || (estado && d.estado !== estado)) continue;
        out.push({ caso: c, doc: d });
      }
    }
    return out.sort((a, b) => b.doc.fechaCarga.localeCompare(a.doc.fechaCarga));
  }, [casos, puedeVer, q, tipo, etapa, estado]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <div className="relative w-72"><Icon n="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-tenue" /><Entrada value={q} onChange={(e) => setQ(e.target.value)} placeholder="Código, contrato, PRG, matrícula o locatario" className="pl-9" /></div>
        <Selector value={etapa} onChange={(e) => { setEtapa(e.target.value); setTipo(''); }} className="w-52"><option value="">Todas las etapas</option>{ETAPAS.map((e) => <option key={e} value={e}>{ETAPA_CORTA[e]}</option>)}</Selector>
        <Selector value={tipo} onChange={(e) => setTipo(e.target.value)} className="w-72"><option value="">Todos los tipos</option>{TIPOS_DOCUMENTO.filter((t) => !etapa || t.etapa === etapa).map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}</Selector>
        <Selector value={estado} onChange={(e) => setEstado(e.target.value)} className="w-44"><option value="">Todos los estados</option>{Object.entries(DOC_TXT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Selector>
      </div>
      <Tarjeta cuerpo="p-0" titulo={`${miles(filas.length)} documentos`}>
        <div className="max-h-[560px] overflow-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-fondo text-left text-xs text-tinta-suave"><tr>{['Fecha', 'Caso', 'Documento', 'Etapa', 'Cargó', 'Estado', ''].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {filas.slice(0, ver).map(({ caso, doc }) => (
                <tr key={caso.codigo + doc.id} className="border-t border-borde-suave">
                  <td className="whitespace-nowrap px-3 py-1.5 text-xs tabular-nums">{fmt(doc.fechaCarga.slice(0, 10))}</td>
                  <td className="px-3 py-1.5"><RefCaso c={caso} href={`/inmuebles/caso?id=${caso.codigo}&tab=docs`} /><div className="max-w-[200px] truncate text-[11px] text-tinta-tenue">{caso.locatario}</div></td>
                  <td className="px-3 py-1.5 text-xs">{TIPO_DOC[doc.tipo]?.nombre ?? doc.tipo}<div className="text-[11px] text-tinta-tenue">{doc.nombreArchivo}</div></td>
                  <td className="px-3 py-1.5 text-xs">{TIPO_DOC[doc.tipo] ? ETAPA_CORTA[TIPO_DOC[doc.tipo].etapa] : ''}</td>
                  <td className="px-3 py-1.5 text-xs">{doc.origen === 'PORTAL' ? 'Locatario (portal)' : nombreUsuario(doc.cargadoPor)}</td>
                  <td className="px-3 py-1.5"><Pildora className={DOC_ESTILO[doc.estado]}>{DOC_TXT[doc.estado]}</Pildora></td>
                  <td className="px-3 py-1.5 text-right"><span className="text-xs"><EnlacesArchivo doc={doc} codigo={caso.codigo} /></span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {filas.length > ver && <button onClick={() => setVer(ver + 200)} className="w-full border-t border-borde-suave py-2.5 text-xs font-medium text-primario hover:bg-fondo">Ver más ({filas.length - ver})</button>}
        </div>
      </Tarjeta>
    </div>
  );
}

/** Mapa de dónde se carga y dónde se revisa cada documento del proceso. */
function Mapa() {
  return (
    <Tarjeta cuerpo="p-0" titulo="Mapa documental del proceso">
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-fondo text-left text-xs text-tinta-suave"><tr>{['Etapa', 'Documento', 'Se carga en', 'Carga', 'Revisa', 'Checklist'].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {TIPOS_DOCUMENTO.filter((t) => t.id !== 'otro').map((t) => (
              <tr key={t.id} className="border-t border-borde-suave align-top">
                <td className="whitespace-nowrap px-3 py-2 text-xs">{ETAPA_CORTA[t.etapa]}</td>
                <td className="px-3 py-2"><div className="font-medium">{t.nombre}</div><div className="text-[11px] text-tinta-tenue">{t.obligatorio ? 'Obligatorio' : 'Opcional'}{t.vigencia && ` · vigencia: ${t.vigencia}`}{t.soloTercero && ' · solo transferencia a tercero'}{t.soloPersonaJuridica && ' · si es persona jurídica'}{t.antesDe && ` · antes de ${t.antesDe.map((a) => ACT[a].nombre).join(' / ')}`}</div></td>
                <td className="px-3 py-2 text-xs">{t.actividades.map((a) => ACT[a].nombre).join(', ')}</td>
                <td className="px-3 py-2 text-xs">{t.carga.map((c) => (c === 'LOCATARIO' ? 'Locatario (portal)' : EQUIPO_NOMBRE[c])).join(', ')}</td>
                <td className="px-3 py-2 text-xs">{t.revisa ? EQUIPO_NOMBRE[t.revisa] : <span className="text-tinta-tenue">Soporte sin revisión</span>}</td>
                <td className="px-3 py-2 text-xs">{t.criterios.length ? <ul className="list-disc pl-4">{t.criterios.map((c) => <li key={c}>{c}</li>)}</ul> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Tarjeta>
  );
}

function Documentos() {
  const { usuario, casos } = useDatos();
  const sp = useSearchParams();
  const revisa = TIPOS_DOCUMENTO.some((t) => t.revisa && (usuario?.rol === 'COORDINADOR' || usuario?.rol === 'ABOGADO' || usuario?.grupo === t.revisa));
  const [tab, setTab] = useState<Tab | 'mapa'>((sp.get('tab') as Tab) || (revisa ? 'revisar' : 'cargar'));
  const nRev = useMemo(() => casos.filter(requiereSeguimiento).reduce((s, c) => s + TIPOS_DOCUMENTO.filter((t) => ultimoDoc(c, t.id)?.estado === 'POR REVISAR' && puedeRevisar(t, usuario)).length, 0), [casos, usuario]);
  return (
    <>
      <Encabezado titulo="Documentos" />
      <Pestanas className="mb-5" activa={tab} onCambio={setTab} items={[
        ...(revisa ? [{ id: 'revisar' as const, t: 'Por revisar', n: nRev || undefined, icono: 'check' }] : []),
        { id: 'cargar' as const, t: 'Por cargar', icono: 'upload' },
        { id: 'repositorio' as const, t: 'Repositorio', icono: 'search' },
        { id: 'mapa' as const, t: 'Mapa documental', icono: 'layers' },
      ]} />
      {tab === 'revisar' && <PorRevisar />}
      {tab === 'cargar' && <PorCargar />}
      {tab === 'repositorio' && <Repositorio />}
      {tab === 'mapa' && <Mapa />}
    </>
  );
}

export default function PaginaDocumentos() {
  return <Suspense fallback={null}><Documentos /></Suspense>;
}

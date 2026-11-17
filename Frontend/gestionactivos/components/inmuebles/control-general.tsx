'use client';
import { CeldaComentario } from './casos';
import { prgActual } from '@/lib/inmuebles/dominio/motor';
import { useMemo, useState } from 'react';
import { Barras, Lineas, SERIE } from './graficos';
import Link from 'next/link';
import { avisar, Boton, Campo, cx, Entrada, Kpi, Modal, num, pct, pesos, QuitarFiltros, Selector, Tarjeta, Vacio, miles } from './ui';
import { HistorialConfig } from './config-editores';
import { IVA, tarifaPara } from '@/lib/inmuebles/datos/catalogos';
import { descargarXlsx } from '@/lib/inmuebles/datos/excel';
import { ACT, ACTIVIDADES, ETAPA_CORTA, ETAPAS } from '@/lib/inmuebles/dominio/actividades';
import { aDia, deDia, diasHabiles, esHabil, fmt, fmtCorto } from '@/lib/inmuebles/dominio/calendario';
import { cortesSemanales } from '@/lib/inmuebles/dominio/evolucion';
import { gestionesUnicas, numContratos, requiereSeguimiento, META_CONTRACTUAL } from '@/lib/inmuebles/dominio/indicadores';
import type { Caso } from '@/lib/inmuebles/dominio/tipos';
import { useDatos } from '@/components/inmuebles/store';
import { colaboradores, pasaFiltro, type Filtro } from './filtro-supervision';

/** Cumplimiento del ANS interno de cada actividad (tramos cerrados dentro de sus días hábiles). */
export function ANSActividad({ personas, casos: casosIn }: { personas?: Set<string>; casos?: Caso[] }) {
  const { casos: todos } = useDatos();
  const casos = casosIn ?? todos;
  // Con filtro de colaborador/equipo se miden solo los tramos que tuvo esa persona (o ese equipo).
  const filas = useMemo(() => ACTIVIDADES.filter((a) => a.ansDias != null).map((a) => {
    const t = casos.flatMap((c) => c.historial.filter((h) => h.actividadId === a.id && h.salida && (!personas || personas.has(h.analistaId ?? ''))));
    const dias = t.map((h) => diasHabiles(h.entrada, h.salida!)).sort((x, y) => x - y);
    const ok = dias.filter((d) => d <= a.ansDias!).length;
    return { a, n: t.length, ok, p: t.length ? ok / t.length : null, med: dias.length ? dias[Math.floor(dias.length / 2)] : null };
  }).filter((x) => !personas || x.n > 0), [casos, personas]);
  return (
    <Tarjeta titulo="ANS por actividad" sub={personas ? 'Veces que resolvió cada actividad dentro de su plazo (días hábiles).' : 'Porcentaje de veces que cada actividad se resolvió dentro de su plazo (días hábiles).'} cuerpo="p-0">
      <div className="border-b border-borde-suave bg-primario-suave/40 px-4 py-2.5 text-xs text-tinta-suave">
        <b className="text-tinta">Cómo se lee:</b> cada vez que un caso pasa por una actividad queda un «tramo» (entró y salió).
        <b className="text-tinta"> Plazo</b> = ANS del Anexo Operativo en días hábiles. <b className="text-tinta">Veces</b> = tramos ya cerrados.
        <b className="text-tinta"> Mediana real</b> = días hábiles que tardó el caso típico (la mitad tardó menos, la mitad más).
        <b className="text-tinta"> Cumplimiento</b> = % de tramos que salieron dentro del plazo (verde ≥ 80 %, ámbar 60–79 %, rojo &lt; 60 %). Ej.: «Segundo contacto · plazo 5 d · mediana 4 d · 67 %» = de cada 3 veces, 2 salieron a tiempo.
      </div>
      <table className="w-full text-sm">
        <thead className="bg-fondo text-xs text-tinta-suave"><tr>{['Etapa', 'Actividad', 'Plazo', 'Veces', 'Mediana real', 'Cumplimiento'].map((h, i) => <th key={h} className={cx('px-4 py-2 font-medium', i > 1 ? 'text-right' : 'text-left')}>{h}</th>)}</tr></thead>
        <tbody>
          {filas.map(({ a, n, p, med }) => (
            <tr key={a.id} className="border-t border-borde-suave">
              <td className="px-4 py-2 text-xs text-tinta-suave">{ETAPA_CORTA[a.etapa]}</td><td className="px-4 py-2">{a.nombre}</td>
              <td className="px-4 py-2 text-right tabular-nums">{a.ansDias} d</td><td className="px-4 py-2 text-right tabular-nums">{num(n)}</td><td className="px-4 py-2 text-right tabular-nums">{med ?? '—'} d</td>
              <td className="px-4 py-2 text-right"><span className={cx('rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums', p == null ? 'text-tinta-tenue' : p >= 0.8 ? 'bg-green-50 text-green-700' : p >= 0.6 ? 'bg-amber-50 text-amber-800' : 'bg-red-50 text-red-700')}>{p == null ? '—' : pct(p)}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Tarjeta>
  );
}

/** Colaboradores: productividad por semana y ANS por actividad, de todo el equipo o de quien se filtre. */
export function Equipo({ f, setF }: { f: Filtro; setF: (f: Filtro) => void }) {
  const { casos: todos, usuarios, hoy, diag } = useDatos();
  // Estado y alerta del filtro aplican a los casos que se miden aquí.
  const casos = useMemo(() => (f.estado || f.alerta ? todos.filter(pasaFiltro({ ...f, colab: '', equipo: '' }, usuarios, diag)) : todos), [todos, f, usuarios, diag]);
  const cortes = cortesSemanales(8, hoy);
  const equipo = colaboradores(usuarios, f).filter((u) => u.activo || f.colab === u.id);
  const ids = useMemo(() => (f.colab || f.equipo ? new Set(equipo.map((u) => u.id)) : undefined), [f, equipo.map((u) => u.id).join()]);
  const datos = useMemo(() => {
    const v: Record<string, number[]> = {};
    for (const u of equipo) v[u.id] = cortes.map(() => 0);
    for (const g of gestionesUnicas(casos)) {
      if (!v[g.usuarioId] || g.origen === 'MIGRACION') continue;
      const d = aDia(g.fecha.slice(0, 10));
      const i = cortes.findIndex((k, j) => d <= aDia(k) && (j === 0 ? d > aDia(k) - 7 : d > aDia(cortes[j - 1])));
      if (i >= 0) v[g.usuarioId][i]++;
    }
    return v;
  }, [casos, cortes.join(), equipo.map((u) => u.id).join()]);
  const total = (id: string) => (datos[id] ?? []).reduce((a, b) => a + b, 0);
  return (
    <div className="space-y-5">
      <AlertasEquipo f={f} setF={setF} casos={casos} />
      {!f.colab && (
        <div className="flex flex-wrap gap-2">
          {equipo.map((u) => <button key={u.id} onClick={() => setF({ ...f, colab: u.id })} className="rounded-full bg-white px-3 py-1.5 text-xs font-medium text-tinta-suave ring-1 ring-borde hover:text-primario hover:ring-primario">{u.nombre.split(' ').slice(0, 2).join(' ')} <span className="tabular-nums text-tinta-tenue">· {total(u.id)}</span></button>)}
        </div>
      )}
      <Tarjeta titulo="Gestiones registradas por semana" sub={f.colab ? 'Últimas 8 semanas.' : 'Últimas 8 semanas, por persona. Clic en un nombre de arriba para verlo solo.'}>
        <Barras categorias={cortes} etiquetasX={cortes.map((c) => fmtCorto(c).replace(/ \d{4}$/, ''))} series={equipo.map((u, i) => ({ id: u.id, nombre: u.nombre.split(' ').slice(0, 2).join(' '), color: SERIE[i % SERIE.length] }))} valores={datos} apilado mostrarTotales alto={240} />
      </Tarjeta>
      <ANSActividad personas={ids} casos={casos} />
    </div>
  );
}

/**
 * Alertas para la coordinación sobre el equipo:
 *  1) quién tiene baja gestión (gestiones de los últimos 5 días hábiles frente a su propio promedio y al del equipo),
 *  2) casos que requieren atención urgente, del más antiguo al más nuevo,
 *  3) casos que ya debían escalarse al banco (y desde cuándo),
 *  4) casos que al ritmo actual pasarían los 90 días (pronóstico).
 */
function AlertasEquipo({ f, setF, casos }: { f: Filtro; setF: (f: Filtro) => void; casos: Caso[] }) {
  const { usuarios, diag, derivados, hoy } = useDatos();
  const [ver, setVer] = useState<'urgentes' | 'escalar' | 'pronostico'>('urgentes');
  const equipo = colaboradores(usuarios, f).filter((u) => u.activo);
  const dias = useMemo(() => { const out: string[] = []; for (let d = aDia(hoy); out.length < 25; d--) { const iso = deDia(d); if (esHabil(iso)) out.push(iso); } return out; }, [hoy]);
  const ult5 = new Set(dias.slice(0, 5)), prev20 = new Set(dias.slice(5));
  const prod = equipo.map((u) => {
    let a = 0, b = 0;
    for (const g of gestionesUnicas(casos)) { if (g.usuarioId !== u.id || g.origen === 'MIGRACION' || g.origen === 'SISTEMA') continue; const d = g.fechaReal ?? g.fecha.slice(0, 10); if (ult5.has(d)) a++; else if (prev20.has(d)) b++; }
    const activos = casos.filter((c) => c.analistaId === u.id && requiereSeguimiento(c));
    return { u, ult: a, prom: b / 4, activos: numContratos(activos), venc: numContratos(activos.filter((c) => diag.get(c.codigo)?.nivel === 'vencido')) };
  });
  const promEquipo = prod.reduce((s, x) => s + x.ult, 0) / Math.max(1, prod.length);
  const baja = prod.filter((x) => x.activos > 0 && (x.ult < x.prom * 0.6 || x.ult < promEquipo * 0.5)).sort((a, b) => a.ult / Math.max(1, a.prom) - b.ult / Math.max(1, b.prom));
  const propios = casos.filter((c) => requiereSeguimiento(c) && (!f.colab || c.analistaId === f.colab) && (!f.equipo || usuarios.find((u) => u.id === c.analistaId)?.grupo === f.equipo));
  const edad = (c: Caso) => derivados.get(c.codigo)?.ans.diasCalendario ?? 0;
  const urgentes = propios.filter((c) => diag.get(c.codigo)?.senales.some((s) => s.gravedad === 'critica')).sort((a, b) => edad(b) - edad(a));
  const escalar = propios.filter((c) => diag.get(c.codigo)?.senales.some((s) => s.id === 'escalar')).sort((a, b) => edad(b) - edad(a));
  const pron = propios.filter((c) => derivados.get(c.codigo)?.pronostico?.riesgo === 'alto' && edad(c) <= META_CONTRACTUAL).sort((a, b) => (derivados.get(b.codigo)!.pronostico!.ansProbable) - (derivados.get(a.codigo)!.pronostico!.ansProbable));
  const lista = ver === 'urgentes' ? urgentes : ver === 'escalar' ? escalar : pron;
  const motivo = (c: Caso) => ver === 'pronostico' ? `Radicaría hacia el ${fmt(derivados.get(c.codigo)!.pronostico!.radicacionProbable)} (día ${derivados.get(c.codigo)!.pronostico!.ansProbable} del ANS)` : (diag.get(c.codigo)!.senales.find((s) => (ver === 'escalar' ? s.id === 'escalar' : s.gravedad === 'critica'))?.texto ?? '');
  return (
    <Tarjeta titulo="Alertas del equipo para la coordinación">
      <div className="space-y-4">
        <div>
          <div className="mb-1.5 text-xs font-semibold text-tinta-suave">Baja gestión (últimos 5 días hábiles)</div>
          {baja.length ? (
            <ul className="space-y-1.5">{baja.map((x) => (
              <li key={x.u.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-sm">
                <span className="text-lg" aria-hidden>⚠️</span>
                <button onClick={() => setF({ ...f, colab: x.u.id })} className="font-medium text-primario hover:underline">{x.u.nombre}</button>
                <span className="text-tinta-suave">registró <b className="text-tinta">{x.ult}</b> gestiones en 5 días; su promedio era {num(x.prom, 1)} por semana (equipo: {num(promEquipo, 1)}). Tiene {x.activos} contratos activos y <b className="text-rojo">{x.venc} vencidos</b>.</span>
              </li>
            ))}</ul>
          ) : <p className="text-sm text-green-700">✅ Nadie del equipo bajó su ritmo de gestión esta semana.</p>}
        </div>
        <div>
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-tinta-suave">Casos que requieren atención</span>
            {([['urgentes', `Urgentes (${urgentes.length})`], ['escalar', `Debían escalarse al banco (${escalar.length})`], ['pronostico', `Pasarían los ${META_CONTRACTUAL} días (${pron.length})`]] as const).map(([k, t]) => <button key={k} onClick={() => setVer(k)} className={cx('rounded-full px-3 py-1 text-xs font-medium', ver === k ? 'bg-tinta text-white' : 'bg-fondo text-tinta-suave hover:text-tinta')}>{t}</button>)}
            <span className="ml-auto text-[11px] text-tinta-tenue">Del más antiguo al más nuevo</span>
          </div>
          {lista.length ? (
            <div className="max-h-[320px] overflow-auto rounded-lg border border-borde-suave">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-fondo text-left text-xs text-tinta-suave"><tr>{['Contrato', 'Gestiona', 'Actividad', 'Días ANS', 'Por qué', 'Último comentario'].map((h) => <th key={h} className="px-3 py-1.5 font-medium">{h}</th>)}</tr></thead>
                <tbody>{lista.slice(0, 60).map((c) => (
                  <tr key={c.codigo} className="border-t border-borde-suave">
                    <td className="px-3 py-1.5"><Link href={`/inmuebles/caso?id=${c.codigo}`} className="font-semibold text-primario hover:underline">{c.contratos[0] ?? c.codigo}</Link><div className="text-[10px] text-tinta-tenue">{prgActual(c)}</div></td>
                    <td className="px-3 py-1.5 text-xs">{usuarios.find((u) => u.id === c.analistaId)?.nombre ?? '—'}</td>
                    <td className="px-3 py-1.5 text-xs">{ACTIVIDADES.find((a) => a.id === c.actividadId)?.nombre}</td>
                    <td className={cx('px-3 py-1.5 tabular-nums', edad(c) > META_CONTRACTUAL && 'font-semibold text-rojo')}>{edad(c)}</td>
                    <td className="px-3 py-1.5 text-xs text-tinta-suave">{motivo(c)}</td><td className="px-3 py-1.5"><CeldaComentario c={c} /></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="text-sm text-tinta-suave">Sin casos en esta categoría.</p>}
          {ver === 'escalar' && escalar.length > 0 && <p className="mt-1.5 text-xs text-tinta-suave">Regla (Anexo Operativo): si después de una semana del correo inicial no hay contacto efectivo, se escala a finainmu@bancolombia.com.co pidiendo datos actualizados. La analista lo marca en la gestión con «Escalé al banco».</p>}
        </div>
      </div>
    </Tarjeta>
  );
}

export function Portal() {
  const { consultas, casos, hoy } = useDatos();
  const [anio, setAnio] = useState('');
  const [mes, setMes] = useState('');
  const porContrato = useMemo(() => { const m = new Map<string, Caso>(); for (const c of casos) for (const k of c.contratos) m.set(k, c); return m; }, [casos]);
  const anios = [...new Set(consultas.map((c) => c.fecha.slice(0, 4)))].sort();
  const del = consultas.filter((c) => (!anio || c.fecha.startsWith(anio)) && (!mes || c.fecha.slice(5, 7) === mes));
  const docsPortal = casos.flatMap((c) => c.documentos.filter((d) => d.origen === 'PORTAL' && (!anio || d.fechaCarga.startsWith(anio)) && (!mes || d.fechaCarga.slice(5, 7) === mes)));
  const ok = del.filter((c) => c.exito);
  // Tendencia: por día si hay mes elegido; por mes si hay año; si no, los últimos 12 meses.
  const claves = mes && anio
    ? Array.from({ length: new Date(Number(anio), Number(mes), 0).getDate() }, (_, i) => `${anio}-${mes}-${String(i + 1).padStart(2, '0')}`)
    : anio ? NOMBRE_MES.map((_, i) => `${anio}-${String(i + 1).padStart(2, '0')}`)
      : Array.from({ length: 12 }, (_, i) => { const [y, m] = hoy.split('-').map(Number); const d = new Date(y, m - 12 + i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  const cuenta = (pred: (c: (typeof consultas)[number]) => boolean) => claves.map((k) => del.filter((c) => c.fecha.startsWith(k) && pred(c)).length);
  const etiquetas = claves.map((k) => (k.length === 10 ? k.slice(8) : `${NOMBRE_MES[Number(k.slice(5, 7)) - 1]}${anio ? '' : ` ${k.slice(2, 4)}`}`));
  const recientes = [...del].reverse().slice(0, 60);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Selector value={anio} onChange={(e) => { setAnio(e.target.value); if (!e.target.value) setMes(''); }} className="w-36"><option value="">Últimos 12 meses</option>{anios.map((a) => <option key={a}>{a}</option>)}</Selector>
        <Selector value={mes} disabled={!anio} onChange={(e) => setMes(e.target.value)} className="w-40"><option value="">Todo el año</option>{NOMBRE_MES.map((m, i) => <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>)}</Selector>
        <QuitarFiltros activo={!!anio || !!mes} onClick={() => { setAnio(''); setMes(''); }} />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi etiqueta="Consultas al portal" valor={num(del.length)} icono="eye" />
        <Kpi etiqueta="Exitosas" valor={num(ok.length)} tono="verde" sub={del.length ? pct(ok.length / del.length) : undefined} />
        <Kpi etiqueta="Fallidas" valor={num(del.length - ok.length)} tono="rojo" />
        <Kpi etiqueta="Documentos cargados por locatarios" valor={num(docsPortal.length)} icono="upload" />
      </div>
      <Tarjeta titulo="Tendencia de consultas" sub={mes ? 'Por día del mes elegido.' : anio ? 'Por mes del año elegido.' : 'Últimos 12 meses.'}>
        <Lineas categorias={claves} etiquetasX={etiquetas} series={[
          { id: 'tot', nombre: 'Consultas', color: '#7d6645', valores: cuenta(() => true) },
          { id: 'ok', nombre: 'Exitosas', color: SERIE[2], valores: cuenta((c) => c.exito) },
          { id: 'mal', nombre: 'Fallidas', color: SERIE[7], valores: cuenta((c) => !c.exito), punteada: true },
        ]} alto={240} />
      </Tarjeta>
      <Tarjeta titulo="Últimas consultas" cuerpo="p-0">
        {recientes.length ? (
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-fondo text-left text-xs text-tinta-suave"><tr>{['Fecha', 'Contrato', 'Locatario', 'Resultado', 'Estado consultado'].map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>{recientes.map((c, i) => {
                const caso = porContrato.get(c.contrato);
                return (
                  <tr key={i} className="border-t border-borde-suave">
                    <td className="whitespace-nowrap px-4 py-2 tabular-nums">{fmt(c.fecha.slice(0, 10))} {c.fecha.slice(11, 16)}</td>
                    <td className="px-4 py-2 tabular-nums">{caso ? <Link href={`/inmuebles/caso?id=${caso.codigo}`} className="font-medium text-primario hover:underline">{c.contrato}</Link> : <span className="text-tinta-suave" title="No corresponde a ningún caso">{c.contrato || '—'}</span>}</td>
                    <td className="max-w-[260px] truncate px-4 py-2">{caso?.locatario ?? <span className="text-tinta-tenue">—</span>}</td>
                    <td className="px-4 py-2"><span className={cx('rounded-md px-2 py-0.5 text-xs font-medium', c.exito ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700')}>{c.exito ? 'Exitosa' : 'Fallida'}</span></td>
                    <td className="px-4 py-2 text-tinta-suave">{c.estado}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        ) : <Vacio titulo="Sin consultas en este periodo" texto="Cambia el año o el mes, o entra al portal del locatario y haz una consulta." icono="eye" />}
      </Tarjeta>
    </div>
  );
}

/**
 * Facturación (permiso de coordinación): los casos se facturan cuando llegan a «Seguimiento registro EP».
 * Tarifa día a día por caso antes de IVA (2026: $1.261.200; cambia cada año con el IPC).
 */
export function Facturacion() {
  const { casos, actualizarDatos, hoy } = useDatos();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [fecha, setFecha] = useState(hoy);
  const [factura, setFactura] = useState('');
  const [mes, setMes] = useState('');
  const causados = casos.filter((c) => c.estado !== 'DESISTIDO' && c.hitos.ingresoRegistro);
  const pendientes = causados.filter((c) => !c.facturado && (!mes || c.hitos.ingresoRegistro!.startsWith(mes))).sort((a, b) => a.hitos.ingresoRegistro!.localeCompare(b.hitos.ingresoRegistro!));
  const valor = (c: (typeof casos)[number]) => c.honorarios ?? tarifaPara(c.hitos.ingresoRegistro!);
  const suma = (l: typeof casos) => l.reduce((s, c) => s + valor(c), 0);
  const elegidos = pendientes.filter((c) => sel.has(c.codigo));
  const facturadosMes = causados.filter((c) => c.facturado && c.fechaFacturacion?.startsWith(hoy.slice(0, 7)));
  const meses = [...new Set(causados.filter((c) => !c.facturado).map((c) => c.hitos.ingresoRegistro!.slice(0, 7)))].sort().reverse();
  const marcar = async () => {
    if (!elegidos.length) return avisar('Selecciona los casos a facturar.', 'error');
    if (!factura.trim()) return avisar('Escribe el número de la factura.', 'error');
    for (const c of elegidos) if (!(await actualizarDatos(c.codigo, { facturado: true, fechaFacturacion: fecha, numeroFactura: factura.trim(), honorarios: valor(c) }, `facturado en ${factura.trim()}`))) return;
    avisar(`${elegidos.length} casos marcados como facturados (${factura.trim()}).`); setSel(new Set()); setFactura('');
  };
  const prefactura = () => descargarXlsx(`prefactura_${hoy}.xlsx`, [{ nombre: 'Prefactura', filas: [['Contrato', 'PRG', 'Matrícula', 'Locatario', 'Ingreso a registro', 'Valor sin IVA', 'IVA', 'Valor con IVA'], ...(elegidos.length ? elegidos : pendientes).map((c) => [c.contratos.join(' - '), prgActual(c), c.matricula, c.locatario, c.hitos.ingresoRegistro!, valor(c), Math.round(valor(c) * IVA), Math.round(valor(c) * (1 + IVA))])] }]);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi etiqueta="Por facturar" valor={num(pendientes.length)} icono="flag" tono="ambar" />
        <Kpi etiqueta="Valor sin IVA" valor={pesos(suma(pendientes))} icono="chart" />
        <Kpi etiqueta="Valor con IVA (19 %)" valor={pesos(Math.round(suma(pendientes) * (1 + IVA)))} icono="chart" tono="azul" />
        <Kpi etiqueta="Facturados este mes" valor={num(facturadosMes.length)} tono="verde" icono="check" sub={pesos(suma(facturadosMes))} />
      </div>
      <MetaFacturacion />
      <ProyeccionFacturacion />
      <Tarjeta titulo="Casos por facturar" sub={`Tarifa por caso antes de IVA: ${pesos(tarifaPara(hoy))} (${hoy.slice(0, 4)}; se ajusta cada año con el IPC en Parámetros). Se factura al llegar a «Seguimiento registro EP».`} acciones={<div className="flex items-center gap-2"><Selector value={mes} onChange={(e) => setMes(e.target.value)} className="w-44"><option value="">Todos los meses</option>{meses.map((m) => <option key={m} value={m}>{m}</option>)}</Selector><QuitarFiltros activo={!!mes} onClick={() => setMes('')} /><Boton v="secundario" icono="download" onClick={prefactura}>Prefactura Excel</Boton></div>} cuerpo="p-0">
        {pendientes.length ? (
          <div className="max-h-[440px] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-fondo text-left text-xs text-tinta-suave"><tr><th className="px-3 py-2"><input type="checkbox" checked={elegidos.length === pendientes.length} onChange={(e) => setSel(e.target.checked ? new Set(pendientes.map((c) => c.codigo)) : new Set())} /></th>{['Contrato', 'PRG', 'Matrícula', 'Locatario', 'Actividad', 'Ingreso a registro', 'Sin IVA', 'Con IVA'].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>{pendientes.map((c) => <tr key={c.codigo} className="border-t border-borde-suave"><td className="px-3 py-1.5"><input type="checkbox" checked={sel.has(c.codigo)} onChange={() => { const s = new Set(sel); s.has(c.codigo) ? s.delete(c.codigo) : s.add(c.codigo); setSel(s); }} /></td><td className="px-3 py-1.5"><Link href={`/inmuebles/caso?id=${c.codigo}`} className="font-semibold text-primario hover:underline">{c.contratos.join(' - ') || c.codigo}</Link></td><td className="whitespace-nowrap px-3 py-1.5 text-xs">{prgActual(c)}</td><td className="whitespace-nowrap px-3 py-1.5">{c.matricula}</td><td className="max-w-[220px] truncate px-3 py-1.5">{c.locatario}</td><td className="px-3 py-1.5 text-xs">{ACTIVIDADES.find((a) => a.id === c.actividadId)?.nombre}</td><td className="px-3 py-1.5 tabular-nums">{fmt(c.hitos.ingresoRegistro)}</td><td className="px-3 py-1.5 tabular-nums">{pesos(valor(c))}</td><td className="px-3 py-1.5 tabular-nums">{pesos(Math.round(valor(c) * (1 + IVA)))}</td></tr>)}</tbody>
            </table>
          </div>
        ) : <Vacio titulo="No hay casos por facturar" icono="check" />}
        <div className="flex flex-wrap items-end gap-3 border-t border-borde-suave px-4 py-3">
          <span className="text-sm">{elegidos.length} seleccionados · <b>{pesos(suma(elegidos))}</b> sin IVA</span>
          <label className="text-xs text-tinta-suave">Fecha de factura<Entrada type="date" value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} className="mt-1 w-40" /></label>
          <label className="text-xs text-tinta-suave">N.º de factura<Entrada value={factura} onChange={(e) => setFactura(e.target.value)} placeholder="GPA 27001" className="mt-1 w-40" /></label>
          <Boton icono="check" disabled={!elegidos.length} onClick={marcar}>Marcar como facturados</Boton>
        </div>
      </Tarjeta>
      <CasosFacturados />
    </div>
  );
}

const NOMBRE_MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const soloDigitos = (s: string) => s.replace(/\D/g, '');
const conMiles = (s: string) => (s ? miles(Number(s)) : '');

/**
 * Meta de facturación que fija la dirección, mes a mes: frente a lo facturado (de los casos marcados o digitado a mano
 * cuando se factura por fuera) y frente a lo que falta por llegar según la maduración de los casos.
 */
function MetaFacturacion() {
  const { casos, derivados, hoy, metasFactura, guardarConfig } = useDatos();
  const mesHoy = hoy.slice(0, 7);
  const [anio, setAnio] = useState(hoy.slice(0, 4));
  const [borrador, setBorrador] = useState<Record<string, { meta?: string; facturado?: string }>>({});
  const anios = [...new Set([String(Number(hoy.slice(0, 4)) - 1), hoy.slice(0, 4), String(Number(hoy.slice(0, 4)) + 1), ...Object.keys(metasFactura).map((m) => m.slice(0, 4)), ...casos.flatMap((c) => (c.fechaFacturacion ? [c.fechaFacturacion.slice(0, 4)] : []))])].sort();
  const filas = useMemo(() => NOMBRE_MES.map((nombre, i) => {
    const mes = `${anio}-${String(i + 1).padStart(2, '0')}`;
    let plataforma = 0, causado = 0, proyectado = 0;
    for (const c of casos) {
      if (c.estado === 'DESISTIDO') continue;
      if (c.facturado && c.fechaFacturacion) { if (c.fechaFacturacion.startsWith(mes)) plataforma += c.honorarios ?? tarifaPara(c.fechaFacturacion); }
      else if (c.hitos.ingresoRegistro) {
        // Lo causado sin facturar se puede facturar ya: cuenta en el mes actual aunque haya llegado antes.
        const m = c.hitos.ingresoRegistro.slice(0, 7);
        if (mes === mesHoy ? m <= mesHoy : mes > mesHoy && m === mes) causado += c.honorarios ?? tarifaPara(c.hitos.ingresoRegistro);
      } else {
        const f = derivados.get(c.codigo)?.pronostico?.facturacionProbable;
        if (f?.startsWith(mes)) proyectado += tarifaPara(f);
      }
    }
    const guardado = metasFactura[mes] ?? {};
    const facturado = guardado.facturado ?? plataforma;
    const meta = guardado.meta ?? null;
    const esperado = facturado + causado + proyectado;
    return { mes, nombre, plataforma, manual: guardado.facturado, facturado, causado, proyectado, meta, esperado, cumple: meta ? facturado / meta : null, falta: meta != null ? meta - esperado : null };
  }), [casos, derivados, anio, metasFactura, mesHoy]);
  const valorDe = (mes: string, k: 'meta' | 'facturado', guardado?: number | null) => borrador[mes]?.[k] ?? (guardado == null ? '' : String(guardado));
  const cambiar = (mes: string, k: 'meta' | 'facturado', v: string) => setBorrador((b) => ({ ...b, [mes]: { ...b[mes], [k]: soloDigitos(v) } }));
  const cambios = filas.filter((f) => (borrador[f.mes]?.meta !== undefined && borrador[f.mes].meta !== (f.meta == null ? '' : String(f.meta))) || (borrador[f.mes]?.facturado !== undefined && borrador[f.mes].facturado !== (f.manual == null ? '' : String(f.manual))));
  const guardar = async () => {
    for (const f of cambios) {
      const b = borrador[f.mes];
      const meta = b.meta === undefined ? undefined : b.meta === '' ? null : Number(b.meta);
      const facturado = b.facturado === undefined ? undefined : b.facturado === '' ? null : Number(b.facturado);
      const partes = [meta !== undefined ? `meta ${meta == null ? 'sin fijar' : pesos(meta)}` : '', facturado !== undefined ? `facturado ${facturado == null ? 'según los casos' : pesos(facturado)}` : ''].filter(Boolean).join(' · ');
      if (!(await guardarConfig({ c: 'factura-mes', mes: f.mes, meta, facturado }, 'facturacion', `${f.nombre} ${anio}: ${partes}.`))) return;
    }
    avisar(`${cambios.length === 1 ? 'Mes guardado' : `${cambios.length} meses guardados`}.`);
    setBorrador({});
  };
  const actual = filas.find((f) => f.mes === mesHoy);
  const total = (k: 'facturado' | 'causado' | 'proyectado' | 'esperado') => filas.reduce((s, f) => s + f[k], 0);
  const metaAnio = filas.reduce((s, f) => s + (f.meta ?? 0), 0);
  return (
    <Tarjeta titulo="Meta de facturación" acciones={
      <div className="flex items-center gap-2">
        <Selector aria-label="Año" value={anio} onChange={(e) => setAnio(e.target.value)} className="w-28">{anios.map((a) => <option key={a}>{a}</option>)}</Selector>
        <Boton icono="check" disabled={!cambios.length} onClick={guardar}>Guardar{cambios.length ? ` (${cambios.length})` : ''}</Boton>
      </div>} cuerpo="p-0">
      {actual && (
        <div className="grid grid-cols-2 gap-3 border-b border-borde-suave p-4 md:grid-cols-4">
          <Kpi etiqueta={`Meta de ${actual.nombre}`} valor={actual.meta != null ? pesos(actual.meta) : 'Sin fijar'} icono="flag" />
          <Kpi etiqueta="Facturado del mes" valor={pesos(actual.facturado)} tono="verde" icono="check" sub={actual.cumple != null ? `${pct(actual.cumple)} de cumplimiento` : undefined} />
          <Kpi etiqueta="Por facturar y proyectado" valor={pesos(actual.causado + actual.proyectado)} tono="azul" icono="chart" />
          <Kpi etiqueta={actual.falta == null ? 'Esperado al cierre' : actual.falta > 0 ? 'Faltaría para la meta' : 'Se alcanza la meta'} valor={actual.falta == null ? pesos(actual.esperado) : pesos(Math.abs(actual.falta))} tono={actual.falta != null && actual.falta > 0 ? 'ambar' : 'verde'} icono="layers" sub={actual.falta != null && actual.falta <= 0 ? 'de más, según lo esperado' : undefined} />
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-fondo text-left text-xs text-tinta-suave"><tr>{['Mes', 'Meta del mes', 'Facturado', 'Cumplimiento', 'Causado por facturar', 'Proyectado (maduración)', 'Esperado', 'Frente a la meta'].map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.mes} className={cx('border-t border-borde-suave', f.mes === mesHoy && 'bg-primario-suave/30')}>
                <td className="px-3 py-1.5 font-medium">{f.nombre}</td>
                <td className="px-3 py-1.5"><Entrada aria-label={`Meta de ${f.nombre}`} inputMode="numeric" className="h-8 w-36" placeholder="$" value={conMiles(valorDe(f.mes, 'meta', f.meta))} onChange={(e) => cambiar(f.mes, 'meta', e.target.value)} /></td>
                <td className="px-3 py-1.5"><Entrada aria-label={`Facturado de ${f.nombre}`} inputMode="numeric" className="h-8 w-36" placeholder={conMiles(String(f.plataforma)) || '0'} value={conMiles(valorDe(f.mes, 'facturado', f.manual))} onChange={(e) => cambiar(f.mes, 'facturado', e.target.value)} /></td>
                <td className={cx('px-3 py-1.5 tabular-nums font-medium', f.cumple != null && (f.cumple >= 1 ? 'text-verde' : f.mes < mesHoy ? 'text-rojo' : ''))}>{f.cumple != null ? pct(f.cumple) : '—'}</td>
                <td className="px-3 py-1.5 tabular-nums">{pesos(f.causado)}</td>
                <td className="px-3 py-1.5 tabular-nums">{pesos(f.proyectado)}</td>
                <td className="px-3 py-1.5 tabular-nums">{pesos(f.esperado)}</td>
                <td className="px-3 py-1.5 text-xs">{f.falta == null ? '—' : f.falta > 0 ? <span className="text-rojo">Faltan {pesos(f.falta)}</span> : <span className="text-verde">Alcanza</span>}</td>
              </tr>
            ))}
            <tr className="border-t-2 border-borde font-semibold"><td className="px-3 py-2">Total {anio}</td><td className="px-3 py-2 tabular-nums">{pesos(metaAnio)}</td><td className="px-3 py-2 tabular-nums">{pesos(total('facturado'))}</td><td className="px-3 py-2 tabular-nums">{metaAnio ? pct(total('facturado') / metaAnio) : '—'}</td><td className="px-3 py-2 tabular-nums">{pesos(total('causado'))}</td><td className="px-3 py-2 tabular-nums">{pesos(total('proyectado'))}</td><td className="px-3 py-2 tabular-nums">{pesos(total('esperado'))}</td><td /></tr>
          </tbody>
        </table>
      </div>
      <div className="flex justify-end border-t border-borde-suave px-4 py-3"><Boton icono="check" disabled={!cambios.length} onClick={guardar}>Guardar{cambios.length ? ` (${cambios.length})` : ''}</Boton></div>
      <HistorialConfig area="facturacion" />
    </Tarjeta>
  );
}

/** Lo ya facturado, por mes: se puede corregir fecha, factura y valor, o devolverlo a «por facturar». */
function CasosFacturados() {
  const { casos, actualizarDatos, hoy } = useDatos();
  const [mes, setMes] = useState(hoy.slice(0, 7));
  const [editar, setEditar] = useState<{ c: Caso; fecha: string; numero: string; valor: string } | null>(null);
  const facturados = casos.filter((c) => c.facturado && c.fechaFacturacion);
  const meses = [...new Set([hoy.slice(0, 7), ...facturados.map((c) => c.fechaFacturacion!.slice(0, 7))])].sort().reverse();
  const lista = facturados.filter((c) => c.fechaFacturacion!.startsWith(mes));
  const guardar = async () => {
    if (!editar) return;
    if (!editar.numero.trim() || !editar.fecha || !editar.valor) return avisar('Completa fecha, número de factura y valor.', 'error');
    if (!(await actualizarDatos(editar.c.codigo, { fechaFacturacion: editar.fecha, numeroFactura: editar.numero.trim(), honorarios: Number(editar.valor) }, `factura corregida: ${editar.numero.trim()}`))) return;
    avisar('Facturación guardada.'); setEditar(null);
  };
  const devolver = async () => {
    if (!editar) return;
    if (!(await actualizarDatos(editar.c.codigo, { facturado: false, numeroFactura: '' }, 'devuelto a por facturar'))) return;
    avisar('El caso volvió a «Casos por facturar».'); setEditar(null);
  };
  return (
    <Tarjeta titulo="Casos facturados" acciones={<Selector aria-label="Mes" value={mes} onChange={(e) => setMes(e.target.value)} className="w-36">{meses.map((m) => <option key={m} value={m}>{NOMBRE_MES[Number(m.slice(5)) - 1]} {m.slice(0, 4)}</option>)}</Selector>} cuerpo="p-0">
      {lista.length ? (
        <div className="max-h-[380px] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-fondo text-left text-xs text-tinta-suave"><tr>{['Contrato', 'PRG', 'Locatario', 'Fecha de factura', 'N.º de factura', 'Sin IVA', ''].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>{lista.map((c) => <tr key={c.codigo} className="border-t border-borde-suave"><td className="px-3 py-1.5"><Link href={`/inmuebles/caso?id=${c.codigo}`} className="font-semibold text-primario hover:underline">{c.contratos.join(' - ') || c.codigo}</Link></td><td className="whitespace-nowrap px-3 py-1.5 text-xs">{prgActual(c)}</td><td className="max-w-[220px] truncate px-3 py-1.5">{c.locatario}</td><td className="px-3 py-1.5 tabular-nums">{fmt(c.fechaFacturacion)}</td><td className="px-3 py-1.5">{c.numeroFactura}</td><td className="px-3 py-1.5 tabular-nums">{pesos(c.honorarios ?? tarifaPara(c.fechaFacturacion!))}</td><td className="px-3 py-1.5 text-right"><Boton v="fantasma" className="h-7 px-2 text-xs" icono="edit" onClick={() => setEditar({ c, fecha: c.fechaFacturacion!, numero: c.numeroFactura ?? '', valor: String(c.honorarios ?? tarifaPara(c.fechaFacturacion!)) })}>Editar</Boton></td></tr>)}</tbody>
          </table>
        </div>
      ) : <Vacio titulo="Sin casos facturados en este mes" icono="check" />}
      {editar && (
        <Modal abierto onCerrar={() => setEditar(null)} titulo={`Editar factura · contrato ${editar.c.contratos[0] ?? editar.c.codigo}`} pie={<><Boton v="peligro" className="mr-auto" onClick={devolver}>Devolver a por facturar</Boton><Boton v="secundario" onClick={() => setEditar(null)}>Cancelar</Boton><Boton icono="check" onClick={guardar}>Guardar</Boton></>}>
          <div className="space-y-3">
            <Campo etiqueta="Fecha de factura" req><Entrada type="date" value={editar.fecha} max={hoy} onChange={(e) => setEditar({ ...editar, fecha: e.target.value })} /></Campo>
            <Campo etiqueta="N.º de factura" req><Entrada value={editar.numero} onChange={(e) => setEditar({ ...editar, numero: e.target.value })} /></Campo>
            <Campo etiqueta="Valor sin IVA" req><Entrada inputMode="numeric" value={conMiles(editar.valor)} onChange={(e) => setEditar({ ...editar, valor: soloDigitos(e.target.value) })} /></Campo>
          </div>
        </Modal>
      )}
    </Tarjeta>
  );
}

/**
 * Proyección de facturación por mes o por año según la maduración de los contratos: lo facturado (real), lo causado
 * sin facturar y lo que se espera facturar (pronóstico de llegada a «Seguimiento registro EP» de cada caso activo,
 * apilado por la etapa en la que está hoy). Valores sin IVA con la tarifa del año.
 */
function ProyeccionFacturacion() {
  const { casos, derivados, hoy, cortesFactura, fijarCorteFactura } = useDatos();
  const [etapaF, setEtapaF] = useState('');
  const [actF, setActF] = useState('');
  const [escala, setEscala] = useState<'mes' | 'anio'>('mes');
  const [anio, setAnio] = useState(hoy.slice(0, 4));
  const [mesSel, setMesSel] = useState('');
  const [verValor, setVerValor] = useState(true);
  const etapasProy = ETAPAS.filter((e) => ETAPAS.indexOf(e) < 3);
  const datos = useMemo(() => {
    const filas: { clave: string; tipo: string; caso: Caso; valor: number }[] = [];
    for (const c of casos) {
      if (c.estado === 'DESISTIDO') continue;
      if (c.facturado && c.fechaFacturacion) filas.push({ clave: c.fechaFacturacion.slice(0, 7), tipo: 'facturado', caso: c, valor: c.honorarios ?? tarifaPara(c.fechaFacturacion) });
      else if (c.hitos.ingresoRegistro) filas.push({ clave: c.hitos.ingresoRegistro.slice(0, 7), tipo: 'causado', caso: c, valor: c.honorarios ?? tarifaPara(c.hitos.ingresoRegistro) });
      else {
        const f = derivados.get(c.codigo)?.pronostico?.facturacionProbable;
        if (f) filas.push({ clave: f.slice(0, 7), tipo: 'proy:' + ACT[c.actividadId].etapa, caso: c, valor: tarifaPara(f) });
      }
    }
    return filas;
  }, [casos, derivados]);
  const pasaFiltro = (x: { caso: Caso }) => (!etapaF || ACT[x.caso.actividadId].etapa === etapaF) && (!actF || x.caso.actividadId === actF);
  // Contrarreloj del mes: lo proyectado frente a la fecha máxima de radicación de facturas. Primero los contratos con
  // más de un PRG, porque el banco paga por PRG.
  const mesHoy = hoy.slice(0, 7);
  const corte = cortesFactura[mesHoy] ?? '';
  const prgPorContrato = useMemo(() => { const m = new Map<string, number>(); for (const c of casos) if (c.estado !== 'DESISTIDO' && c.contratos[0]) m.set(c.contratos[0], (m.get(c.contratos[0]) ?? 0) + 1); return m; }, [casos]);
  const proyMes = datos.filter((x) => x.tipo.startsWith('proy:') && x.clave === mesHoy).map((x) => ({ ...x, fecha: derivados.get(x.caso.codigo)!.pronostico!.facturacionProbable!, prg: prgPorContrato.get(x.caso.contratos[0] ?? '') ?? 1 })).filter(pasaFiltro).sort((a, b) => b.prg - a.prg || a.fecha.localeCompare(b.fecha));
  const llegan = corte ? proyMes.filter((x) => x.fecha <= corte) : proyMes;
  const faltanDias = corte ? diasHabiles(hoy, corte) : null;
  const anios = [...new Set(datos.map((x) => x.clave.slice(0, 4)))].sort();
  const categorias = escala === 'mes' ? NOMBRE_MES.map((_, i) => `${anio}-${String(i + 1).padStart(2, '0')}`) : anios;
  const enCat = (x: (typeof datos)[number], k: string) => (escala === 'mes' ? x.clave === k : x.clave.startsWith(k));
  const series = [
    { id: 'facturado', nombre: 'Facturado', color: '#7d6645' },
    { id: 'causado', nombre: 'Causado por facturar', color: '#c9b37a' },
    ...etapasProy.map((e, i) => ({ id: 'proy:' + e, nombre: `Proyectado · hoy en ${ETAPA_CORTA[e]}`, color: SERIE[[0, 2, 5][i] ?? i] })),
  ];
  const medida = (xs: typeof datos) => (verValor ? xs.reduce((s, x) => s + x.valor, 0) : xs.length);
  const valores = Object.fromEntries(series.map((s) => [s.id, categorias.map((k) => medida(datos.filter((x) => x.tipo === s.id && enCat(x, k) && (!s.id.startsWith('proy:') || pasaFiltro(x)))))]));
  const detalle = mesSel ? datos.filter((x) => x.clave === mesSel && (!x.tipo.startsWith('proy:') || pasaFiltro(x))) : [];
  const totalAnio = (tipo: (t: string) => boolean) => medida(datos.filter((x) => x.clave.startsWith(anio) && tipo(x.tipo) && (!x.tipo.startsWith('proy:') || pasaFiltro(x))));
  const fmtV = (n: number) => (verValor ? pesos(n) : num(n));
  return (
    <Tarjeta titulo="Proyección de facturación" acciones={
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg bg-fondo p-0.5 text-xs">{([['mes', 'Por mes'], ['anio', 'Por año']] as const).map(([k, t]) => <button key={k} type="button" onClick={() => { setEscala(k); setMesSel(''); }} className={cx('rounded-md px-2.5 py-1 font-medium', escala === k ? 'bg-white text-tinta shadow-sm' : 'text-tinta-suave')}>{t}</button>)}</div>
        {escala === 'mes' && <Selector value={anio} onChange={(e) => { setAnio(e.target.value); setMesSel(''); }} className="w-28">{anios.map((a) => <option key={a}>{a}</option>)}</Selector>}
        {escala === 'mes' && <Selector value={mesSel} onChange={(e) => setMesSel(e.target.value)} className="w-36"><option value="">Todos los meses</option>{categorias.map((k, i) => <option key={k} value={k}>{NOMBRE_MES[i]} {anio}</option>)}</Selector>}
        <div className="flex rounded-lg bg-fondo p-0.5 text-xs">{([[true, 'Pesos'], [false, 'Casos']] as const).map(([k, t]) => <button key={t} type="button" onClick={() => setVerValor(k)} className={cx('rounded-md px-2.5 py-1 font-medium', verValor === k ? 'bg-white text-tinta shadow-sm' : 'text-tinta-suave')}>{t}</button>)}</div>
        <Selector aria-label="Etapa" value={etapaF} onChange={(e) => { setEtapaF(e.target.value); setActF(''); }} className="w-44"><option value="">Todas las etapas</option>{etapasProy.map((e) => <option key={e} value={e}>{ETAPA_CORTA[e]}</option>)}</Selector>
        <Selector aria-label="Actividad" value={actF} onChange={(e) => setActF(e.target.value)} className="w-52"><option value="">Todas las actividades</option>{ACTIVIDADES.filter((a) => etapasProy.includes(a.etapa) && (!etapaF || a.etapa === etapaF)).map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}</Selector>
        <QuitarFiltros activo={escala !== 'mes' || anio !== hoy.slice(0, 4) || !!mesSel || !verValor || !!etapaF || !!actF} onClick={() => { setEscala('mes'); setAnio(hoy.slice(0, 4)); setMesSel(''); setVerValor(true); setEtapaF(''); setActF(''); }} />
      </div>}>
      <div className="mb-4 rounded-xl border border-primario/30 bg-primario-suave/30 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="font-semibold">Contrarreloj de {NOMBRE_MES[Number(mesHoy.slice(5)) - 1]}</div>
          <label className="flex items-center gap-2 text-xs text-tinta-suave">Fecha máxima para radicar facturas<Entrada type="date" value={corte} min={hoy} onChange={(e) => fijarCorteFactura(mesHoy, e.target.value)} className="w-40" /></label>
          {faltanDias != null && <span className={cx('rounded-md px-2 py-0.5 text-xs font-semibold', faltanDias <= 3 ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800')}>Quedan {faltanDias} días hábiles</span>}
          <span className="ml-auto text-sm">{corte ? <>Llegarían a tiempo <b>{llegan.length}</b> de <b>{proyMes.length}</b> proyectados · <b>{pesos(llegan.reduce((s, x) => s + x.valor, 0))}</b></> : <>Proyectados este mes: <b>{proyMes.length}</b> · <b>{pesos(proyMes.reduce((s, x) => s + x.valor, 0))}</b>. Escribe la fecha máxima para ver si se alcanza.</>}</span>
        </div>
        {proyMes.length > 0 && <div className="mt-3 max-h-56 overflow-auto rounded-lg border border-borde bg-white"><table className="w-full text-xs"><thead className="sticky top-0 bg-fondo text-left text-tinta-suave"><tr>{['Contrato', 'PRG', 'PRG del contrato', 'Locatario', 'Actividad', 'Llegaría el', '', 'Último comentario'].map((h) => <th key={h} className="px-3 py-1.5 font-medium">{h}</th>)}</tr></thead><tbody>{proyMes.map((x) => <tr key={x.caso.codigo} className="border-t border-borde-suave"><td className="px-3 py-1.5"><Link href={`/inmuebles/caso?id=${x.caso.codigo}`} className="font-semibold text-primario hover:underline">{x.caso.contratos[0] ?? x.caso.codigo}</Link></td><td className="whitespace-nowrap px-3 py-1.5">{prgActual(x.caso)}</td><td className={cx('px-3 py-1.5 tabular-nums', x.prg > 1 && 'font-semibold text-primario')}>{x.prg}</td><td className="max-w-[220px] truncate px-3 py-1.5">{x.caso.locatario}</td><td className="px-3 py-1.5">{ACT[x.caso.actividadId].nombre}</td><td className="px-3 py-1.5 tabular-nums">{fmt(x.fecha)}</td><td className="px-3 py-1.5">{corte && x.fecha > corte ? <span className="font-medium text-rojo">No alcanza</span> : ''}</td><td className="px-3 py-1.5"><CeldaComentario c={x.caso} /></td></tr>)}</tbody></table></div>}
      </div>
      {escala === 'mes' && (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi etiqueta={`Facturado ${anio}`} valor={fmtV(totalAnio((t) => t === 'facturado'))} tono="verde" icono="check" />
          <Kpi etiqueta="Causado por facturar" valor={fmtV(totalAnio((t) => t === 'causado'))} tono="ambar" icono="flag" />
          <Kpi etiqueta={`Proyectado ${anio}`} valor={fmtV(totalAnio((t) => t.startsWith('proy:')))} tono="azul" icono="chart" />
          <Kpi etiqueta={`Total esperado ${anio}`} valor={fmtV(totalAnio(() => true))} icono="layers" />
        </div>
      )}
      <Barras categorias={categorias} etiquetasX={escala === 'mes' ? NOMBRE_MES : undefined} series={series} valores={valores} apilado mostrarTotales alto={260} formato={(n) => (verValor ? `$${Math.round(n / 1e6)} M` : num(n))} />
      {escala === 'mes' && <p className="mt-2 text-[11px] text-tinta-tenue">Elige un mes en el filtro para ver qué contratos lo componen.</p>}
      {mesSel && (
        <div className="mt-3 max-h-72 overflow-auto rounded-lg border border-borde-suave">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-fondo text-left text-tinta-suave"><tr>{['Tipo', 'Contrato', 'Locatario', 'Etapa hoy', 'Actividad', 'Valor sin IVA', 'Último comentario'].map((h) => <th key={h} className="px-3 py-1.5 font-medium">{h}</th>)}</tr></thead>
            <tbody>{detalle.map((x) => <tr key={x.caso.codigo + x.tipo} className="border-t border-borde-suave"><td className="px-3 py-1.5">{x.tipo === 'facturado' ? 'Facturado' : x.tipo === 'causado' ? 'Causado' : 'Proyectado'}</td><td className="px-3 py-1.5"><Link href={`/inmuebles/caso?id=${x.caso.codigo}`} className="text-primario hover:underline">{x.caso.contratos[0] ?? x.caso.codigo}</Link></td><td className="px-3 py-1.5">{x.caso.locatario}</td><td className="px-3 py-1.5">{ETAPA_CORTA[ACT[x.caso.actividadId].etapa]}</td><td className="px-3 py-1.5">{ACT[x.caso.actividadId].nombre}</td><td className="px-3 py-1.5 tabular-nums">{pesos(x.valor)}</td><td className="px-3 py-1.5"><CeldaComentario c={x.caso} /></td></tr>)}</tbody>
          </table>
        </div>
      )}
    </Tarjeta>
  );
}
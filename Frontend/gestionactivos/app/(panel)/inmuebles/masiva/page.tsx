'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useMemo, useState } from 'react';
import { TablaCasos } from '@/components/inmuebles/casos';
import { correoDe } from '@/components/inmuebles/notificaciones';
import { TipificarDocs, TipificarEscalado, TipificarIlocalizado } from '@/components/inmuebles/tipificaciones';
import { PLANTILLA_AL_ENTRAR } from '@/lib/inmuebles/dominio/notificaciones';
import { errorEscalamiento, escalamientoSugerido, faltantesDeVarios, observacionAutomatica, type Escalamiento } from '@/lib/inmuebles/dominio/tipificacion';
import { Visibilidad } from '@/components/inmuebles/ficha';
import { Encabezado } from '@/components/inmuebles/shell';
import { Area, avisar, Boton, Campo, cx, Entrada, Icon, Selector, Tarjeta, Vacio } from '@/components/inmuebles/ui';
import { ACT, ACTIVIDADES, actividadesPermitidas, esEscalado, ETAPA_CORTA, RESPONSABLE_NOMBRE } from '@/lib/inmuebles/dominio/actividades';
import { aDia, deDia, fmt, sumarHabiles } from '@/lib/inmuebles/dominio/calendario';
import { requiereSeguimiento } from '@/lib/inmuebles/dominio/indicadores';
import { MAX_DIAS_AGENDA, nuevoId, prgActual, ultimaFechaBizagi } from '@/lib/inmuebles/dominio/motor';
import { agendaDeLlamada, clasificarLlamada } from '@/lib/inmuebles/dominio/clasificacion';
import { esSinContacto, intentosSinContactoEfectivo, RESULTADOS_CONTACTO } from '@/lib/inmuebles/dominio/contactabilidad';
import type { Caso, Estado, ResultadoContacto } from '@/lib/inmuebles/dominio/tipos';
import { useDatos } from '@/components/inmuebles/store';

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, '');
const RESULTADOS_LLAMADA = RESULTADOS_CONTACTO;

/** Actividades a las que pueden pasar TODOS los casos elegidos (misma regla que la ficha: su etapa + la puerta a la siguiente). */
const permitidasComunes = (casos: Caso[]) => {
  if (!casos.length) return [];
  const sets = casos.map((c) => { const p = actividadesPermitidas(c.actividadId); return new Set([c.actividadId, ...p.etapa, ...p.siguienteEtapa]); });
  return ACTIVIDADES.filter((a) => sets.every((s) => s.has(a.id))).map((a) => a.id);
};

function Masiva() {
  const { casos, puedeVer, gestionar, hoy, diag, usuario } = useDatos();
  const sp = useSearchParams();
  const esCoord = usuario?.rol === 'COORDINADOR';
  const [texto, setTexto] = useState(() => (sp.get('codigos') ?? '').split(',').filter(Boolean).join('\n'));
  const [buscado, setBuscado] = useState(texto);
  const [sel, setSel] = useState<Set<string>>(() => new Set((sp.get('codigos') ?? '').split(',').filter(Boolean)));
  // Qué se cambia
  const [cAct, setCAct] = useState(true);
  const [cEstado, setCEstado] = useState(false);
  const [docsSel, setDocsSel] = useState<string[] | null>(null);
  const [escSel, setEscSel] = useState<Escalamiento | null>(null);
  const [ilocSel, setIlocSel] = useState<ResultadoContacto | ''>('');
  const [notificarLote, setNotificarLote] = useState(true);
  const [act, setAct] = useState('');
  const [estado, setEstado] = useState<Estado | ''>('');
  const [motivo, setMotivo] = useState('');
  const [comentario, setComentario] = useState('');
  const [interno, setInterno] = useState(false);
  const [registrarLlamada, setRegistrarLlamada] = useState(false);
  const [resultadoLlamada, setResultadoLlamada] = useState<ResultadoContacto | ''>('');
  const [fechaCompromiso, setFechaCompromiso] = useState('');
  const [agendar, setAgendar] = useState(false);
  const [fechaAg, setFechaAg] = useState('');
  const [franjaAg, setFranjaAg] = useState('Mañana');
  const [cancelarAg, setCancelarAg] = useState(false);
  const [escalado, setEscalado] = useState(false);
  const fecha = hoy; // la fecha de la gestión es la del día en que se guarda
  const [fechaBizagi, setFechaBizagi] = useState<string | null>(null);
  const [todas, setTodas] = useState(false);
  const [resultado, setResultado] = useState<{ ok: string[]; errores: { codigo: string; error: string }[]; act: string } | null>(null);

  const visibles = useMemo(() => casos.filter((c) => puedeVer(c) && requiereSeguimiento(c) && (esCoord || c.analistaId === usuario?.id || c.historial.some((t) => t.analistaId === usuario?.id))), [casos, puedeVer, esCoord, usuario]);
  const buscarClaves = (claves: string[]) => {
    const sin: string[] = [];
    const set = new Map<string, Caso>();
    for (const k of claves) {
      const n = norm(k);
      const m = visibles.filter((c) => norm(c.codigo) === n || c.contratos.some((x) => norm(x) === n) || norm(c.matricula) === n || c.prgs.some((p) => norm(p.prg) === n) || norm(c.documento) === n);
      if (!m.length) sin.push(k);
      for (const c of m) set.set(c.codigo, c);
    }
    return { encontrados: [...set.values()], sinCoincidencia: sin };
  };
  const { encontrados, sinCoincidencia } = useMemo(() => buscarClaves(buscado.split(/[\n,;\t]+/).map((x) => x.trim()).filter(Boolean)), [buscado, visibles]);

  // Vista previa: contratos con más de un PRG (casos) entre los tuyos: son los candidatos naturales a gestión masiva.
  const multiPrg = useMemo(() => {
    const m = new Map<string, Caso[]>();
    for (const c of visibles) if (c.analistaId === usuario?.id || esCoord) for (const k of c.contratos) m.set(k, [...(m.get(k) ?? []), c]);
    return [...m.entries()].filter(([, l]) => l.length > 1).map(([k, l]) => ({ contrato: k, casos: l, acts: [...new Set(l.map((c) => c.actividadId))], venc: l.filter((c) => diag.get(c.codigo)?.nivel === 'vencido').length }))
      .sort((a, b) => b.venc - a.venc || b.casos.length - a.casos.length);
  }, [visibles, usuario, esCoord, diag]);
  const [verMulti, setVerMulti] = useState(12);
  const agregarContratos = (ks: string[]) => {
    const nuevos = [...new Set([...buscado.split(/[\n,;\t]+/).map((x) => x.trim()).filter(Boolean), ...ks])];
    const t = nuevos.join('\n'); setTexto(t); setBuscado(t); setResultado(null);
    const { encontrados: e } = buscarClaves(ks);
    setSel((s) => new Set([...s, ...e.map((c) => c.codigo)]));
  };

  const elegidos = encontrados.filter((c) => sel.has(c.codigo));
  const actividades = [...new Set(elegidos.map((c) => c.actividadId))];
  const permitidas = permitidasComunes(elegidos);
  // «Mutación catastral radicada» pide el número de radicado de cada caso: se hace en la ficha, no en masivo.
  const opciones = (esCoord && todas ? ACTIVIDADES.map((a) => a.id) : permitidas).filter((id) => id !== 'mutacion-radicada');
  const loteContacto = elegidos.length > 0 && elegidos.every((c) => ACT[c.actividadId].grupo === 'CONTACTO');
  const requiereFechaContacto = ['PIDE_RELLAMADA', 'COMPROMISO_DOCUMENTOS', 'SOLICITA_PLAZO_MAYOR_5'].includes(resultadoLlamada);
  // La actividad la clasifica la plataforma caso por caso, igual que en la ficha; la marcación manual queda como opción.
  const alCambiarResultado = (r: ResultadoContacto | '') => { setResultadoLlamada(r); if (r) { setCAct(false); setAct(''); } };
  const manualAct = cAct && act ? act : '';
  const clasifDe = (c: Caso) => (registrarLlamada && resultadoLlamada && !manualAct ? clasificarLlamada(c, resultadoLlamada, fechaCompromiso || undefined, hoy) : null);
  const actDe = (c: Caso) => manualAct || clasifDe(c)?.actividad || '';
  const previos = [...new Set(elegidos.map((c) => clasifDe(c)?.texto).filter((t): t is string => !!t))];
  const minBizagi = elegidos.reduce((m, c) => (ultimaFechaBizagi(c) > m ? ultimaFechaBizagi(c) : m), '');
  const fB = cAct && act ? fechaBizagi ?? fecha : null;
  const buscar = () => { setBuscado(texto); setResultado(null); setSel(new Set()); };

  // Las tipificaciones son las mismas de la ficha individual.
  const pideDocs = cAct && act === 'docs-incompletos';
  const docsFinal = docsSel ?? faltantesDeVarios(elegidos);
  const pideEsc = esEscalado(manualAct) || escalado || elegidos.some((c) => esEscalado(actDe(c)));
  const pideIloc = cAct && act === 'ilocalizado';
  const ilocFinal = ilocSel ?? '';
  const sugeridos = elegidos.map(escalamientoSugerido);
  const escSugerido: Escalamiento | null = elegidos.map(clasifDe).find((x) => x?.escalamiento)?.escalamiento ?? (sugeridos.every((s) => s?.motivo === sugeridos[0]?.motivo) ? sugeridos[0] ?? null : null);
  const escFinal = escSel ?? escSugerido;
  const plantillaLote = manualAct ? PLANTILLA_AL_ENTRAR[manualAct] ?? null : [...new Set(elegidos.map((c) => PLANTILLA_AL_ENTRAR[actDe(c)]).filter(Boolean))][0] ?? null;
  const agendaDe = (c: Caso) => (registrarLlamada && resultadoLlamada ? agendaDeLlamada(c, resultadoLlamada, fechaCompromiso || undefined, fecha) : null);
  const observacionDe = (c: Caso | null, adicional: string) => observacionAutomatica({
    actividad: (c ? actDe(c) : manualAct) || null, docsFaltantes: pideDocs ? docsFinal : undefined, escalamiento: (c ? esEscalado(actDe(c)) || escalado : pideEsc) ? escFinal : null, ilocalizado: pideIloc ? ilocFinal : null,
    llamada: registrarLlamada && resultadoLlamada ? { resultado: resultadoLlamada, intento: c ? intentosSinContactoEfectivo(c) + 1 : 1, fechaCompromiso: requiereFechaContacto ? fechaCompromiso : undefined } : null,
    agenda: agendar && fechaAg ? { fecha: fechaAg, franja: franjaAg } : c && agendaDe(c) ? agendaDe(c) : null, cancelarAgenda: cancelarAg,
    seguimiento: c && (registrarLlamada || actDe(c)) ? clasifDe(c)?.proxima ?? (ACT[actDe(c) || c.actividadId].seguimiento != null ? sumarHabiles(fecha, ACT[actDe(c) || c.actividadId].seguimiento!) : null) : null,
    estado: cEstado && estado ? estado : null, motivo, plantilla: (c ? PLANTILLA_AL_ENTRAR[actDe(c)] : plantillaLote) && notificarLote ? `Plantilla ${c ? PLANTILLA_AL_ENTRAR[actDe(c)] : plantillaLote}` : null, adicional,
  });
  const errorTip = pideDocs && !docsFinal.length ? 'Selecciona cuál documento hace falta.' : pideEsc ? errorEscalamiento(escFinal, hoy) : pideIloc && !ilocFinal ? 'Selecciona por qué quedan ilocalizados.' : null;
  const hayAccion = !!observacionDe(null, comentario);
  const listo = elegidos.length > 0 && hayAccion && !errorTip && (!registrarLlamada || (!!resultadoLlamada && (!requiereFechaContacto || !!fechaCompromiso))) && (!agendar || !!fechaAg) && (!cEstado || !estado || estado === 'EN TRÁMITE' || !!motivo.trim());

  const aplicar = async () => {
    if (!elegidos.length) return avisar('Selecciona al menos un caso.', 'error');
    if (!listo) return avisar('Elige qué cambiar y completa los datos.', 'error');
    const idLote = nuevoId('lote');
    // Un solo correo por contrato, registrado en cada PRG.
    const correos = new Map<string, ReturnType<typeof correoDe> | null>();
    const correoLote = (c: Caso) => {
      const pl = PLANTILLA_AL_ENTRAR[actDe(c)];
      if (!pl || !notificarLote) return undefined;
      const k = `${c.contratos[0] ?? c.codigo}-${pl}`;
      if (!correos.has(k)) { const co = correoDe(pl, pideDocs ? { ...c, docsIncompletos: docsFinal } : c); correos.set(k, co.para.length ? co : null); }
      const co = correos.get(k);
      return co ? { plantilla: co.plantilla, asunto: co.asunto, para: co.para, cc: co.cc, adjuntos: co.adjuntos, cuerpo: co.cuerpo, valores: co.valores, automatica: true } : undefined;
    };
    const r = await gestionar(elegidos.map((c) => c.codigo), (caso) => {
      const intento = intentosSinContactoEfectivo(caso) + 1;
      const autoReintento = registrarLlamada && resultadoLlamada && esSinContacto(resultadoLlamada) && intento < 3;
      const franjaAnterior = caso.llamadaAgendada?.franja ?? (intento % 2 ? 'Mañana' : 'Tarde');
      const agenda = agendar ? { fecha: fechaAg, franja: franjaAg, nota: comentario.trim() || 'Llamada agendada desde gestión masiva', tipo: 'CLIENTE_SOLICITO' as const }
        : autoReintento ? { fecha: sumarHabiles(fecha, intento === 1 ? 1 : 2), franja: intento === 1 ? 'Tarde' : 'Mañana', nota: `Reintento ${intento + 1} · alternar horario de llamada`, tipo: 'REINTENTO' as const }
        : registrarLlamada && resultadoLlamada === 'PIDE_RELLAMADA' && fechaCompromiso ? { fecha: fechaCompromiso, franja: franjaAg, nota: comentario.trim() || 'El locatario pidió que lo llamen nuevamente', tipo: 'CLIENTE_SOLICITO' as const } : null;
      const auto = clasifDe(caso);
      return {
        comentario: observacionDe(caso, comentario), nuevaActividadId: actDe(caso) || null, clasificacionAuto: !!auto?.actividad, proximaGestion: auto?.proxima,
        docsFaltantes: pideDocs ? docsFinal : undefined, escalamiento: esEscalado(actDe(caso)) || escalado ? escFinal : undefined, tipificacionIlocalizado: pideIloc ? ilocFinal : undefined, notificacion: correoLote(caso), nuevoEstado: cEstado && estado ? estado : null, motivo,
        interno, lote: idLote, fechaBizagi: fB,
        contacto: registrarLlamada && resultadoLlamada ? { resultado: resultadoLlamada, intento, franja: franjaAnterior, fechaCompromiso: requiereFechaContacto ? fechaCompromiso : undefined } : undefined,
        llamadaRealizada: registrarLlamada && !!caso.llamadaAgendada,
        cancelarLlamada: cancelarAg,
        agendarLlamada: agenda,
        escaladoBanco: escalado || undefined,
      };
    });
    setResultado({ ...r, act: cAct ? act : '' });
    if (r.ok.length) avisar(`Gestión aplicada a ${r.ok.length} ${r.ok.length === 1 ? 'caso' : 'casos'}.`);
    if (r.errores.length) avisar(`${r.errores.length} ${r.errores.length === 1 ? 'caso no se pudo' : 'casos no se pudieron'} gestionar. Revisa el detalle.`, 'error');
    setComentario(''); setAct(''); setEstado(''); setMotivo(''); setSel(new Set()); setFechaBizagi(null);
    setResultadoLlamada(''); setFechaCompromiso(''); setAgendar(false); setFechaAg(''); setCancelarAg(false); setEscalado(false); setRegistrarLlamada(false); setDocsSel(null); setEscSel(null);
  };

  const check = (v: boolean, set: (v: boolean) => void, t: string, d: string, dis = false) => (
    <label className={cx('flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2', v ? 'border-primario bg-primario-suave/50' : 'border-borde', dis && 'cursor-not-allowed opacity-50')}>
      <input type="checkbox" className="mt-0.5" checked={v} disabled={dis} onChange={(e) => set(e.target.checked)} />
      <span><span className="block text-sm font-medium">{t}</span><span className="block text-[11px] text-tinta-tenue">{d}</span></span>
    </label>
  );

  return (
    <>
      <Encabezado titulo="Gestión masiva" />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-5">
          <Tarjeta titulo="1. Busca los casos">
            <div className="flex flex-col gap-3 md:flex-row">
              <Area value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={'353507\n318-573080\nCOD415'} className="min-h-[96px] flex-1 font-mono text-sm" />
              <div className="flex shrink-0 flex-col gap-2"><Boton icono="search" onClick={buscar}>Buscar</Boton>{texto && <Boton v="fantasma" onClick={() => { setTexto(''); setBuscado(''); setSel(new Set()); }}>Limpiar</Boton>}</div>
            </div>
            {sinCoincidencia.length > 0 && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Sin coincidencia en tus casos activos: {sinCoincidencia.join(', ')}.</p>}
          </Tarjeta>
          {!encontrados.length && (
            <Tarjeta titulo={`Contratos con más de un PRG · ${multiPrg.length}`} acciones={multiPrg.length > 0 && <Boton v="fantasma" onClick={() => agregarContratos(multiPrg.slice(0, verMulti).map((m) => m.contrato))}>Agregar los visibles</Boton>} cuerpo="p-0">
              {multiPrg.length ? (
                <>
                  <table className="w-full text-sm">
                    <thead className="bg-fondo text-left text-xs text-tinta-suave"><tr>{['Contrato', 'Locatario', 'PRG / casos', 'Actividades', ''].map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}</tr></thead>
                    <tbody>{multiPrg.slice(0, verMulti).map((m) => (
                      <tr key={m.contrato} className="border-t border-borde-suave align-top">
                        <td className="px-4 py-2 font-medium tabular-nums">{m.contrato}</td>
                        <td className="px-4 py-2 text-xs">{m.casos[0].locatario}</td>
                        <td className="px-4 py-2 text-xs">{m.casos.length} casos · {m.casos.map((c) => prgActual(c)).join(', ')}{m.venc > 0 && <span className="ml-1 font-semibold text-rojo">· {m.venc} vencidos</span>}</td>
                        <td className="px-4 py-2 text-xs">{m.acts.map((a) => ACT[a].nombre).join(' · ')}{m.acts.length > 1 && <span className="block text-amber-700">Desincronizados: conviene igualarlos</span>}</td>
                        <td className="px-4 py-2 text-right"><Boton v="secundario" className="h-8 px-3 text-xs" onClick={() => agregarContratos([m.contrato])}>Elegir</Boton></td>
                      </tr>
                    ))}</tbody>
                  </table>
                  {multiPrg.length > verMulti && <button onClick={() => setVerMulti(verMulti + 20)} className="w-full border-t border-borde-suave py-2.5 text-sm font-medium text-primario hover:bg-fondo">Ver más ({multiPrg.length - verMulti})</button>}
                </>
              ) : <Vacio titulo="No tienes contratos con varios PRG activos" icono="check" />}
            </Tarjeta>
          )}
          <Tarjeta titulo={`2. Elige los casos${encontrados.length ? ` · ${sel.size} de ${encontrados.length} seleccionados` : ''}`} acciones={encontrados.length > 0 && <div className="flex gap-2"><Boton v="fantasma" onClick={() => setSel(new Set(encontrados.map((c) => c.codigo)))}>Seleccionar todos</Boton>{sel.size > 0 && <Boton v="fantasma" onClick={() => setSel(new Set())}>Quitar selección</Boton>}</div>} cuerpo="p-0">
            {encontrados.length ? (
              <>
                {actividades.length > 1 && <p className="flex items-center gap-2 border-b border-borde-suave bg-amber-50 px-4 py-2 text-sm text-amber-900"><Icon n="alert" className="h-4 w-4" />Los casos seleccionados están en {actividades.length} actividades distintas. Si cambias de actividad, todos quedarán en la misma.</p>}
                <TablaCasos casos={encontrados} seleccion={sel} onSeleccion={setSel} columnas={['codigo', 'prg', 'matricula', 'locatario', 'estado', 'actividad', 'responsable', 'analista', 'alerta']} porPagina={50} />
              </>
            ) : <Vacio titulo="Aún no hay casos" texto="Pega los contratos, matrículas o códigos y pulsa Buscar, o elige un contrato con varios PRG." icono="search" />}
          </Tarjeta>
        </div>
        <div className="xl:sticky xl:top-20 xl:self-start">
          <Tarjeta titulo="3. ¿Qué quieres cambiar?" sub={elegidos.length ? `Se aplicará a ${elegidos.length} ${elegidos.length === 1 ? 'caso' : 'casos'}.` : undefined}>
            <fieldset disabled={!elegidos.length} className="space-y-3">
              <div className="grid gap-2">
                {check(cAct, setCAct, 'Marcación manual de actividad', 'Solo si no la va a clasificar la plataforma según lo registrado')}
                {check(cEstado, setCEstado, 'Estado del caso', 'Suspender, reactivar o desistir')}
              </div>
              {loteContacto && <section className="space-y-3 rounded-xl border border-borde bg-fondo/60 p-3">
                <div><h3 className="text-sm font-semibold">Llamadas para los casos seleccionados</h3><p className="mt-0.5 text-[11px] text-tinta-tenue">Las mismas opciones de la ficha individual. Cada caso conserva su propio número de intento y agenda.</p></div>
                {check(registrarLlamada, setRegistrarLlamada, 'Registrar llamada realizada', 'Cierra la llamada pendiente y guarda el resultado en cada caso')}
                {registrarLlamada && <>
                  <Campo etiqueta="Tipificación de la llamada" req ayuda="Elige el resultado observable. Los detalles van en el comentario."><Selector value={resultadoLlamada} onChange={(e) => alCambiarResultado(e.target.value as ResultadoContacto | '')}><option value="">Selecciona el resultado</option>{['Contacto logrado', 'Sin contacto', 'Dato por actualizar'].map((grupo) => <optgroup key={grupo} label={grupo}>{RESULTADOS_LLAMADA.filter((r) => r.grupo === grupo).map((r) => <option key={r.id} value={r.id}>{r.etiqueta}</option>)}</optgroup>)}</Selector></Campo>
                  {requiereFechaContacto && <Campo etiqueta={resultadoLlamada === 'PIDE_RELLAMADA' ? 'Fecha solicitada para volver a llamar' : resultadoLlamada === 'SOLICITA_PLAZO_MAYOR_5' ? '¿Hasta qué fecha pide plazo?' : 'Fecha de compromiso de documentos'} req><Entrada type="date" min={hoy} value={fechaCompromiso} onChange={(e) => setFechaCompromiso(e.target.value)} /></Campo>}
                  {previos.length > 0 && <div className="rounded-lg bg-primario-suave/50 p-2 text-xs text-tinta"><b>Al guardar, según cada caso:</b><ul className="mt-0.5 list-disc pl-4">{previos.map((t) => <li key={t}>{t}</li>)}</ul></div>}
                </>}
                {check(agendar, setAgendar, 'Agendar o reprogramar llamada', 'La fecha y franja se aplicarán a cada caso elegido')}
                {agendar && <div className="grid grid-cols-2 gap-2"><Campo etiqueta="Fecha" req><Entrada type="date" min={hoy} max={deDia(aDia(hoy) + MAX_DIAS_AGENDA)} value={fechaAg} onChange={(e) => setFechaAg(e.target.value)} /></Campo><Campo etiqueta="Franja"><Selector value={franjaAg} onChange={(e) => setFranjaAg(e.target.value)}><option>Mañana</option><option>Tarde</option><option>Cualquier hora</option></Selector></Campo></div>}
                {elegidos.some((c) => !!c.llamadaAgendada) && check(cancelarAg, setCancelarAg, 'Cancelar llamada agendada', 'Marca cuando la llamada ya no se requiera')}
                {registrarLlamada && resultadoLlamada === 'SOLICITA_PLAZO_MAYOR_5' && check(escalado, setEscalado, 'Escalé al banco', 'Registra la validación del plazo que ya se realizó')}
                {actividades.length > 1 && <p className="text-[11px] text-amber-800">Los casos están en actividades diferentes. El resultado se registra para todos; confirma que la misma llamada aplica a cada uno.</p>}
              </section>}
              {cAct && (
                <Campo etiqueta="Nueva actividad" ayuda={elegidos.length && !permitidas.length ? 'Los casos están en etapas distintas: no hay una actividad común. Elige casos de la misma etapa.' : 'Las de la etapa de los casos y la que los pasa a la siguiente etapa.'}>
                  <Selector value={act} onChange={(e) => setAct(e.target.value)}>
                    <option value="">Elige la actividad…</option>
                    {opciones.filter((id) => !(actividades.length === 1 && id === actividades[0])).map((id) => <option key={id} value={id}>{ETAPA_CORTA[ACT[id].etapa]} · {ACT[id].nombre}</option>)}
                  </Selector>
                  {esCoord && <button type="button" onClick={() => setTodas(!todas)} className="mt-1 text-xs font-medium text-primario hover:underline">{todas ? 'Solo las permitidas' : 'Mostrar todas (corrección)'}</button>}
                </Campo>
              )}
              {pideDocs && <TipificarDocs casos={elegidos} valor={docsFinal} onCambio={setDocsSel} />}
              {pideIloc && <TipificarIlocalizado valor={ilocFinal} onCambio={setIlocSel} />}
              {pideEsc && <TipificarEscalado valor={escFinal} onCambio={setEscSel} hoy={hoy} sugerido={!escSel && !!escSugerido} enContacto={elegidos.every((c) => ACT[c.actividadId].etapa === 'CONTACTO CON EL LOCATARIO')} />}
              {plantillaLote && <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-borde p-2.5 text-sm"><input type="checkbox" checked={notificarLote} onChange={(e) => setNotificarLote(e.target.checked)} /><span>Enviar Plantilla {plantillaLote} <span className="text-xs text-tinta-tenue">· un correo por contrato</span></span></label>}
              {cAct && act && (
                <div className="rounded-lg bg-fondo p-3 text-xs text-tinta-suave">
                  Pasan a <b className="text-tinta">{ACT[act].nombre}</b> · responsable <b className="text-tinta">{RESPONSABLE_NOMBRE[ACT[act].responsable]}</b>{ACT[act].seguimiento != null && <> · próxima gestión <b className="text-tinta">{fmt(sumarHabiles(fecha, ACT[act].seguimiento!))}</b> (automática)</>}. Las fechas hito se registran solas.
                </div>
              )}
              {cEstado && (
                <>
                  <Campo etiqueta="Nuevo estado"><Selector value={estado} onChange={(e) => setEstado(e.target.value as Estado | '')}><option value="">Elige…</option><option value="SUSPENDIDO">Suspender</option><option value="EN TRÁMITE">Reactivar (en trámite)</option>{esCoord && <option value="DESISTIDO">Desistido (confirmado por el banco)</option>}</Selector></Campo>
                  {(estado === 'SUSPENDIDO' || estado === 'DESISTIDO') && <Campo etiqueta="Motivo" req><Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo>}
                </>
              )}
              {observacionDe(elegidos[0] ?? null, '') && <div className="rounded-lg bg-fondo p-2.5 text-xs"><div className="mb-0.5 font-semibold text-tinta-suave">Quedará en la trazabilidad de cada caso:</div>{observacionDe(elegidos[0] ?? null, '')}</div>}
              <Campo etiqueta={observacionDe(null, '') ? 'Agregar un comentario (opcional)' : 'Comentario'} req={!observacionDe(null, '')}><Area value={comentario} onChange={(e) => setComentario(e.target.value)} placeholder="Ej.: Se envía minuta a la notaría para los 3 PRG del contrato." /></Campo>
              <Visibilidad interno={interno} onCambio={setInterno} />
              {cAct && act && <div className="rounded-lg border border-borde p-3 text-sm"><div className="text-xs font-medium text-tinta-tenue">Fecha del movimiento en Bizagi</div><Entrada type="date" className="mt-1 w-44" value={fB ?? ''} max={hoy} min={minBizagi || undefined} onChange={(e) => setFechaBizagi(e.target.value || null)} /><p className="mt-1 text-[11px] text-tinta-tenue">La fecha de la gestión es la de hoy y se registra sola.</p></div>}
              
              <Boton className="w-full" icono="check" disabled={!listo} onClick={aplicar}>Aplicar a {elegidos.length || ''} {elegidos.length === 1 ? 'caso' : 'casos'}</Boton>
              {errorTip && elegidos.length > 0 && <p className="text-center text-[11px] text-ambar">{errorTip}</p>}
            </fieldset>
          </Tarjeta>
          {resultado && (
            <Tarjeta className="mt-4" titulo="Resultado">
              {resultado.ok.length > 0 && <p className="text-sm text-green-800"><Icon n="check" className="mr-1 inline h-4 w-4" />{resultado.ok.length} gestionados{resultado.act ? ` (ahora en ${ACT[resultado.act].nombre})` : ''}{resultado.ok[0]?.startsWith('COD') && <>: {resultado.ok.map((c, i) => <span key={c}>{i > 0 && ', '}<Link href={`/inmuebles/caso?id=${c}`} className="font-medium text-primario hover:underline">{c}</Link></span>)}</>}</p>}
              {resultado.errores.length > 0 && <ul className="mt-2 space-y-1 text-sm text-rojo">{resultado.errores.map((e, i) => <li key={i}><b>{e.codigo}:</b> {e.error}</li>)}</ul>}
            </Tarjeta>
          )}
          {elegidos.length > 0 && (
            <div className="mt-4 rounded-lg border border-borde bg-white p-3 text-xs text-tinta-suave">
              <b className="text-tinta">Situación de lo seleccionado:</b> {['vencido', 'hoy', 'pronto', 'al-dia'].map((n) => ({ n, c: elegidos.filter((c) => diag.get(c.codigo)?.nivel === n).length })).filter((x) => x.c).map((x) => `${x.c} ${x.n === 'vencido' ? 'vencidos' : x.n === 'hoy' ? 'para hoy' : x.n === 'pronto' ? 'próximos' : 'al día'}`).join(' · ')}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

export default function PaginaMasiva() {
  return <Suspense fallback={null}><Masiva /></Suspense>;
}

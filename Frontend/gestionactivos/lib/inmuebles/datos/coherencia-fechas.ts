/**
 * COHERENCIA DE FECHAS del cargue inicial. Hila las fechas de cada caso con su trazabilidad y propone cómo
 * ordenarlas, pero NO corrige nada por su cuenta: el caso se carga con las fechas de la base y la coordinación
 * aprueba, mantiene o cambia cada una. El valor original siempre se conserva.
 */
import { ACT } from '../dominio/actividades';
import type { Caso, DudaFecha, Hito, ResolucionFecha, Tramo } from '../dominio/tipos';

/** Orden en que deberían ocurrir los hitos de un caso. Los demás solo se comparan contra la asignación. */
export const ORDEN_HITOS: Hito[] = [
  'notificacionInicial', 'segundaNotificacion', 'contactoEfectivo', 'finEntregaDocs', 'finValidacionDocs', 'finElaboracionMinuta', 'envioMinutaNotaria', 'finEntregaMinutaNotaria', 'finVoboMinuta',
  'finFirmaLocatario', 'finFirmaBanco', 'finProtocolizacion', 'ingresoRegistro', 'finRegistro', 'notifClienteRegistro', 'envioBuenRegistro', 'solicitudMutacion', 'finMutacion',
];

/** Palabras con las que la trazabilidad suele nombrar cada hito. Solo sirven para sugerir: decide la coordinación. */
const CLAVES: Partial<Record<Hito, RegExp>> = {
  notificacionInicial: /notific|primer correo|correo inicial|se envia correo|envio correo|envio de correo/,
  segundaNotificacion: /segund[ao]\s+(notific|contacto|correo)|reiter/,
  contactoEfectivo: /contacto efectivo|se contacta|contesta|atiende|se habla|hablo con|manifiesta|indica que/,
  notifBancoContactabilidad: /(notific|escal|inform).{0,30}banco/,
  finEntregaDocs: /(envia|entrega|aporta|remite|allega|recib|adjunta|carga).{0,40}(document|soporte)|document.{0,30}(complet|recibid|aportad)/,
  finValidacionDocs: /valid.{0,30}document|document.{0,30}(valid|aprob)/,
  finElaboracionMinuta: /(elabor|proyect|termin).{0,30}minuta|minuta.{0,30}(elabor|proyect|termin|lista)/,
  envioMinutaNotaria: /(envi|remit|radic).{0,30}minuta|minuta.{0,30}(envi|remit|radic)/,
  finEntregaMinutaNotaria: /notar.{0,40}(entrega|devuelv|envi|remit).{0,30}(minuta|proyecto)|(recib|devuelt).{0,30}minuta/,
  finVoboMinuta: /vo\.?\s?bo|visto bueno/,
  finFirmaLocatario: /firm.{0,30}locatari|locatari.{0,30}firm/,
  finFirmaBanco: /firm.{0,30}(banco|apoderad)|(banco|apoderad).{0,30}firm/,
  finProtocolizacion: /protocoliz/,
  ingresoRegistro: /(radic|ingres).{0,30}(registro|orip)/,
  finRegistro: /registrad|registro.{0,20}(finaliz|exitos)|boleta/,
  notifClienteRegistro: /(notific|inform).{0,30}(cliente|locatari).{0,30}registro/,
  envioBuenRegistro: /buen registro/,
  solicitudMutacion: /(radic|solicit).{0,30}mutaci|mutaci.{0,30}(radic|solicit)/,
  finMutacion: /mutaci.{0,30}(finaliz|termin|aprob|exitos)/,
};

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** La secuencia más larga de hitos en orden: lo que queda por fuera es lo que no cuadra con el resto del caso. */
const secuenciaCoherente = (seq: [Hito, string][]) => {
  const largo = seq.map(() => 1), previo = seq.map(() => -1);
  seq.forEach(([, f], i) => { for (let j = 0; j < i; j++) if (seq[j][1] <= f && largo[j] + 1 > largo[i]) { largo[i] = largo[j] + 1; previo[i] = j; } });
  const buenos = new Set<Hito>();
  let k = largo.length ? largo.indexOf(Math.max(...largo)) : -1;
  while (k >= 0) { buenos.add(seq[k][0]); k = previo[k]; }
  return buenos;
};

/**
 * Revisa las fechas de un caso. Devuelve una duda por cada fecha que no cuadra, con su propuesta si la hay.
 * Un desistido solo se revisa hasta su fecha de desistimiento (`hastaDesistir`): no necesita el resto de la secuencia.
 */
export const revisarFechas = (fa: string, hitos: Caso['hitos'], traz: { fecha: string; texto: string }[], hoyIso: string, nombres: Partial<Record<Hito, string>> = {}, hastaDesistir?: string): DudaFecha[] => {
  const seq = ORDEN_HITOS.filter((h) => hitos[h] && hitos[h]! >= fa && (!hastaDesistir || hitos[h]! <= hastaDesistir)).map((h): [Hito, string] => [h, hitos[h]!]);
  const buenos = secuenciaCoherente(seq);
  const trazAntes = traz.some((g) => g.fecha < fa && g.fecha <= hoyIso);
  const dudas: DudaFecha[] = [];
  for (const [h, f] of Object.entries(hitos) as [Hito, string][]) {
    const antes = f < fa;
    const trasDesistir = !!hastaDesistir && f > hastaDesistir;
    if (!antes && !trasDesistir && !seq.some(([x]) => x === h && !buenos.has(x))) continue;
    // Ventana donde cabría la fecha: entre el último hito bien ubicado antes y el primero después.
    const pos = ORDEN_HITOS.indexOf(h);
    const anteriores = pos < 0 ? [] : ORDEN_HITOS.slice(0, pos).filter((x) => buenos.has(x)).map((x) => hitos[x]!);
    const siguientes = pos < 0 ? [] : ORDEN_HITOS.slice(pos + 1).filter((x) => buenos.has(x)).map((x) => hitos[x]!);
    const desde = anteriores.at(-1) ?? fa, hasta = siguientes[0] ?? hastaDesistir ?? hoyIso;
    const cabe = (x: string) => x >= desde && x <= hasta && x !== f;
    const duda: DudaFecha = { id: h, tipo: antes ? 'ANTES_ASIGNACION' : 'DESORDEN', hito: h, etiqueta: nombres[h] ?? h, original: f, desde, hasta, ...(antes && trazAntes ? { trazabilidadAntes: true } : {}) };
    const re = CLAVES[h];
    const hallada = re ? traz.find((g) => cabe(g.fecha) && re.test(norm(g.texto))) : undefined;
    const [y, m, d] = f.split('-');
    const invertida = `${y}-${d}-${m}`, conAnio = `${fa.slice(0, 4)}-${m}-${d}`;
    if (hallada) { duda.propuesta = hallada.fecha; duda.fuente = 'TRAZABILIDAD'; duda.evidencia = hallada.texto.slice(0, 280); }
    else if (Number(d) <= 12 && cabe(invertida)) { duda.propuesta = invertida; duda.fuente = 'DIA_MES'; }
    else if (y !== fa.slice(0, 4) && cabe(conAnio)) { duda.propuesta = conAnio; duda.fuente = 'ANIO'; }
    dudas.push(duda);
  }
  return dudas;
};

/** Hito con el que se ENTRA a cada actividad (para reconstruir el recorrido ordenado por fecha). */
const ENTRADA_POR_HITO: [Hito, string][] = [
  ['segundaNotificacion', 'segundo-contacto'], ['contactoEfectivo', 'contacto-ok'], ['finEntregaDocs', 'validacion-documentos'], ['notifBancoTransferencia', 'listas-control'],
  ['finElaboracionMinuta', 'seguimiento-entrega-minuta'], ['finEntregaMinutaNotaria', 'primer-vobo'], ['finVoboMinuta', 'coordinacion-firmas'], ['finFirmaLocatario', 'segundo-vobo'],
  ['finFirmaBanco', 'legalizacion-notaria'], ['finProtocolizacion', 'pago-rentas'], ['ingresoRegistro', 'registro-ep'], ['notifInadmision', 'novedades-registro'],
  ['finSubsanacion', 'registro-ep'], ['finRegistro', 'recuperacion-ep'], ['notifClienteRegistro', 'buen-registro'], ['envioBuenRegistro', 'pendiente-radicacion'],
  ['solicitudMutacion', 'mutacion-radicada'], ['finMutacion', 'mutacion-finalizada'],
];

/** Entradas a actividades ordenadas por fecha, desde la asignación hasta la actividad indicada. */
export const recorridoDesdeHitos = (fa: string, hitos: Caso['hitos'], actividadId: string): { f: string; a: string }[] => {
  const ordenActual = ACT[actividadId].orden;
  const eventos: { f: string; a: string }[] = [{ f: fa, a: 'contacto-inicial' }];
  for (const [h, a] of ENTRADA_POR_HITO) { const f = hitos[h]; if (f && ACT[a].orden <= ordenActual) eventos.push({ f: f < fa ? fa : f, a }); }
  eventos.sort((x, y) => x.f.localeCompare(y.f) || ACT[x.a].orden - ACT[y.a].orden);
  const secuencia: { f: string; a: string }[] = [];
  for (const e of eventos) if (secuencia[secuencia.length - 1]?.a !== e.a) secuencia.push(e);
  if (secuencia[secuencia.length - 1].a !== actividadId) secuencia.push({ f: secuencia[secuencia.length - 1].f, a: actividadId });
  return secuencia;
};

export type DecisionFecha = { id: string; accion: ResolucionFecha['accion']; fecha?: string };
const fmtIso = (f: string) => f.split('-').reverse().join('-');

/** Aplica lo que decidió la coordinación. Solo cambia la fecha lo aprobado; el valor original queda en la duda y en la gestión. */
export const resolverDudas = (caso: Caso, decisiones: DecisionFecha[], porId: string, fechaHora: string): Caso => {
  const c = structuredClone(caso);
  const cambios: string[] = [];
  for (const dec of decisiones) {
    const d = c.revisionFechas?.find((x) => x.id === dec.id);
    if (!d || d.resolucion) continue;
    const fecha = dec.accion === 'PROPUESTA' ? d.propuesta : dec.accion === 'MANUAL' ? dec.fecha : d.original;
    if (!fecha) continue;
    d.resolucion = { accion: dec.accion, fecha, porId, cuando: fechaHora };
    if (fecha !== d.original) { c.hitos[d.hito] = fecha; cambios.push(`${d.etiqueta}: ${fmtIso(d.original)} → ${fmtIso(fecha)}`); }
    else cambios.push(`${d.etiqueta}: se mantiene ${fmtIso(fecha)}`);
  }
  if (!cambios.length) return caso;
  // Solo se rehace lo que vino de la base; lo gestionado después del cargue no se toca.
  const base = c.historialBase ?? c.historial.length;
  const posteriores = c.historial.slice(base);
  const previo = c.historial.find((t) => t.analistaId && ACT[t.actividadId].grupo === 'CONTACTO')?.analistaId ?? null;
  const ultimo = c.historial[base - 1];
  const secuencia = recorridoDesdeHitos(c.fechaAsignacion, c.hitos, ultimo.actividadId);
  const rehechos: Tramo[] = secuencia.map((e, i) => ({
    actividadId: e.a, responsable: ACT[e.a].responsable, entrada: e.f, salida: secuencia[i + 1]?.f ?? posteriores[0]?.entrada ?? ultimo.salida, fechaBizagi: e.f,
    analistaId: i === secuencia.length - 1 ? ultimo.analistaId : ACT[e.a].grupo === 'CONTACTO' ? previo : null,
  }));
  c.historial = [...rehechos, ...posteriores];
  c.historialBase = rehechos.length;
  c.gestiones.push({ id: `${c.codigo}-rf${c.gestiones.length}`, fecha: fechaHora, usuarioId: 'sistema', comentario: `Revisión de fechas del cargue, aprobada por coordinación. ${cambios.join(' · ')}.`, actividadAnterior: null, actividadNueva: null, origen: 'SISTEMA' });
  return c;
};

/** Dudas sin decidir de un caso. */
export const dudasPendientes = (c: Caso) => (c.revisionFechas ?? []).filter((d) => !d.resolucion);

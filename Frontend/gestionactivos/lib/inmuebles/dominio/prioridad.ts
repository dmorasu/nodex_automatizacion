/**
 * Motor de prioridades: convierte el estado de cada caso en "qué hay que hacer, por qué y qué tan urgente".
 * Es la base de la cola de trabajo del analista, de las alertas de la campana y del panel de situación de la ficha.
 *
 * Reglas (en orden de peso):
 *  1. Seguimiento vencido (próxima gestión < hoy): +100 + 10 por cada día hábil de atraso.
 *  2. Primer contacto vencido / escalar al banco / caso crítico de contacto: +80.
 *  3. Seguimiento que vence hoy: +60.
 *  4. Documentos cargados por el locatario sin revisar: +50 (+5 por día de espera).
 *  5. ANS contractual en riesgo (desde TIEMPOS.riesgoAns sin radicar mutación): +40; vencido: +60.
 *  6. Estacionado más de lo normal en la actividad (más del percentil 75 histórico): +30.
 *  7. Casos del mismo contrato en actividades distintas (deberían ir juntos): +15.
 *  8. Próximo a vencer (1 a 3 días hábiles): +20.
 */
import { diasMutacion, franjaAtraso, TIEMPOS } from './parametros';
import { ACT, ETAPA_CORTA, GUIA, SIGUIENTES } from './actividades';
import { estadoEtapa, type NormaEtapa } from './plazos';
import { esSinContacto, intentosSinContactoEfectivo } from './contactabilidad';
import { aDia, diasHabiles, hoy as hoyFn, sumarHabiles } from './calendario';
import { tiposDelCaso, ultimoDoc } from './documentos';

const ultimaGestionGpa = (c: Caso) => { const g = [...c.gestiones].reverse().find((x) => x.origen !== 'PORTAL'); return g ? g.fechaReal ?? g.fecha.slice(0, 10) : c.fechaAsignacion; };
import { META_CONTRACTUAL } from './indicadores';
import type { AlertaActualizacion, Caso, Etapa, Grupo, Usuario } from './tipos';
import type { Pronostico } from './prediccion';

export type Nivel = 'vencido' | 'hoy' | 'pronto' | 'al-dia' | 'sin-seguimiento';
export type Gravedad = 'critica' | 'alta' | 'media' | 'info';

export interface Senal {
  id: string;
  gravedad: Gravedad;
  texto: string;
  /** Lo que conviene hacer por esta señal (si aplica). */
  accion?: string;
  peso: number;
}

export interface Diagnostico {
  codigo: string;
  nivel: Nivel;
  /** Frase corta para el encabezado: "Vencido hace 4 días hábiles". */
  titular: string;
  /** Qué hacer ahora (guía de la actividad). */
  queHacer: string;
  senales: Senal[];
  /** Actividades a las que normalmente pasa el caso desde la actual. */
  siguientes: string[];
  puntaje: number;
  diasAtraso: number;
}

export interface NormaActividad { mediana: number; p75: number; n: number }

/** Duración "normal" (días hábiles) de cada actividad, calculada con los tramos ya cerrados. */
export const normasPorActividad = (casos: Caso[]): Record<string, NormaActividad> => {
  const m: Record<string, number[]> = {};
  for (const c of casos) for (const t of c.historial) if (t.salida) (m[t.actividadId] ??= []).push(diasHabiles(t.entrada, t.salida));
  const out: Record<string, NormaActividad> = {};
  for (const [k, v] of Object.entries(m)) {
    v.sort((a, b) => a - b);
    const q = (p: number) => v[Math.min(v.length - 1, Math.floor(p * v.length))];
    out[k] = { mediana: q(0.5), p75: Math.max(1, q(0.75)), n: v.length };
  }
  return out;
};

interface Entrada {
  alerta: AlertaActualizacion;
  alertaContacto: string;
  proxima: string | null;
  estacionado: number;
  ans: { diasCalendario: number; cerradoANS: boolean };
  /** Pronóstico del motor predictivo (lib/dominio/prediccion.ts), si existe. */
  pronostico?: Pronostico | null;
}

const plural = (n: number, s: string, p = s + 's') => `${n} ${n === 1 ? s : p}`;

export const diagnosticar = (c: Caso, d: Entrada, normas: Record<string, NormaActividad>, relacionados: Caso[] = [], hoyIso = hoyFn(), normasEtapa?: Record<Etapa, NormaEtapa>): Diagnostico => {
  const a = ACT[c.actividadId];
  const senales: Senal[] = [];
  const cerrado = c.estado === 'DESISTIDO' || c.actividadId === 'mutacion-finalizada';
  let nivel: Nivel = 'sin-seguimiento';
  let titular = cerrado ? (c.estado === 'DESISTIDO' ? 'Caso desistido' : 'Caso cerrado: mutación finalizada') : 'Sin seguimiento programado';
  let diasAtraso = 0;

  if (!cerrado && d.proxima) {
    const dif = aDia(d.proxima) - aDia(hoyIso);
    if (dif < 0) {
      diasAtraso = diasHabiles(d.proxima, hoyIso);
      nivel = 'vencido';
      titular = `Vencido hace ${plural(Math.max(1, diasAtraso), 'día hábil', 'días hábiles')}`;
      senales.push({ id: 'vencido', gravedad: diasAtraso > 5 ? 'critica' : 'alta', texto: `La gestión debía hacerse a más tardar el ${fmtD(d.proxima)}.`, accion: 'Registra hoy la gestión.', peso: 100 + 10 * Math.min(diasAtraso, 20) });
    } else if (dif === 0) {
      nivel = 'hoy'; titular = 'Gestión para hoy';
      senales.push({ id: 'hoy', gravedad: 'alta', texto: 'La próxima gestión vence hoy.', accion: 'Regístrala antes de terminar el día.', peso: 60 });
    } else {
      const n = diasHabiles(hoyIso, d.proxima);
      nivel = n <= 3 ? 'pronto' : 'al-dia';
      titular = n <= 3 ? `Vence en ${plural(n, 'día hábil', 'días hábiles')} (${fmtD(d.proxima)})` : `Al día · próxima gestión ${fmtD(d.proxima)}`;
      if (n <= 3) senales.push({ id: 'pronto', gravedad: 'media', texto: `La próxima gestión es el ${fmtD(d.proxima)}.`, peso: 20 });
    }
  }
  if (c.estado === 'SUSPENDIDO') senales.push({ id: 'suspendido', gravedad: 'media', texto: `Caso suspendido${c.motivoEstado ? `: ${c.motivoEstado}` : ''}. Sigue contando tiempo y alertas.`, accion: 'Verifica con el banco si ya puede reactivarse.', peso: 10 });

  // Contacto (columna AW)
  const ac = d.alertaContacto;
  if (ac === 'Primer contacto vencido') senales.push({ id: 'primer-contacto', gravedad: 'critica', texto: `Primer contacto vencido: lleva ${diasHabiles(c.fechaAsignacion, hoyIso)} días hábiles desde la asignación (máximo ${TIEMPOS.primerContacto}).`, accion: 'Llama hoy, confirma recepción del correo enviado y registra el resultado.', peso: 80 });
  else if (ac === 'Hacer primer contacto') senales.push({ id: 'primer-contacto', gravedad: 'alta', texto: 'Hoy se cumple el plazo para el primer contacto.', accion: 'Llama al locatario y registra el resultado; el correo se gestiona al crear el caso.', peso: 70 });
  else if (ac === 'Escalar al banco' || ac === 'Caso crítico sin escalar') {
    // Predictivo: desde cuándo debía escalarse (1 semana hábil después del correo inicial).
    const debia = c.hitos.notificacionInicial ? sumarHabiles(c.hitos.notificacionInicial, 5) : null;
    const sem = c.hitos.notificacionInicial ? Math.floor(diasHabiles(c.hitos.notificacionInicial, hoyIso) / 5) : 0;
    senales.push({ id: 'escalar', gravedad: ac === 'Escalar al banco' && sem < 2 ? 'alta' : 'critica', texto: `${plural(sem, 'semana', 'semanas')} sin contacto efectivo y NO se ha escalado al banco${debia ? ` (debía escalarse desde el ${fmtD(debia)})` : ''}.`, accion: 'Escala hoy a finainmu@bancolombia.com.co pidiendo datos actualizados y márcalo en la gestión («Escalé al banco»).', peso: ac === 'Escalar al banco' ? 85 : 110 });
    if (ac === 'Caso crítico sin escalar') senales.push({ id: 'critico-contacto', gravedad: 'critica', texto: 'Tres semanas o más sin contacto efectivo con el locatario.', accion: 'Revisa con la coordinación si se solicita desistimiento.', peso: 40 });
  }
  else if (ac === 'Caso crítico') senales.push({ id: 'critico-contacto', gravedad: 'critica', texto: `Tres semanas o más sin contacto efectivo (escalado al banco el ${fmtD(c.hitos.notifBancoContactabilidad!)}).`, accion: 'Insiste con el banco por los datos actualizados o revisa con la coordinación si se solicita desistimiento.', peso: 80 });

  // Fecha de próxima gestión que indica Bizagi (otro foco de seguimiento, además de la nuestra).
  if (!cerrado && c.proximaGestionBizagi) {
    const dif = aDia(c.proximaGestionBizagi) - aDia(hoyIso);
    if (dif < 0) senales.push({ id: 'bizagi', gravedad: 'critica', texto: `Bizagi pedía gestionar el caso el ${fmtD(c.proximaGestionBizagi)} (${plural(diasHabiles(c.proximaGestionBizagi, hoyIso), 'día hábil', 'días hábiles')} de atraso en Bizagi).`, accion: 'Gestiona, copia el comentario en Bizagi y registra la nueva fecha que te da Bizagi.', peso: 95 });
    else if (dif === 0) senales.push({ id: 'bizagi', gravedad: 'alta', texto: 'Hoy vence la próxima gestión de Bizagi.', accion: 'Gestiona hoy y registra en Bizagi; anota aquí la nueva fecha que te da.', peso: 65 });
  }

  // Radicación de la mutación catastral: ANS parametrizado, en días hábiles desde el buen registro.
  if (!cerrado && c.actividadId === 'pendiente-radicacion') {
    const desde = c.hitos.envioBuenRegistro ?? c.historial[c.historial.length - 1]?.entrada ?? c.fechaAsignacion;
    const dias = diasHabiles(desde, hoyIso);
    const sinGestion = diasHabiles(ultimaGestionGpa(c), hoyIso);
    if (dias > TIEMPOS.ansRadicacion) senales.push({ id: 'radicacion', gravedad: 'critica', texto: `Radicación vencida: lleva ${plural(dias, 'día hábil', 'días hábiles')} desde el buen registro (ANS ${TIEMPOS.ansRadicacion} días hábiles) y ${plural(sinGestion, 'día hábil', 'días hábiles')} sin gestión.`, accion: 'Radica hoy la mutación y registra el número de radicado.', peso: 300 }); // actividad crítica: siempre de primera
    else if (dias === TIEMPOS.ansRadicacion) senales.push({ id: 'radicacion', gravedad: 'alta', texto: `Hoy vence el ANS de radicación (${TIEMPOS.ansRadicacion} días hábiles desde el buen registro).`, accion: 'Radica la mutación hoy.', peso: 65 });
  }

  // Mutación radicada: plazo de catastro parametrizado. Se mide aparte: no suma al ANS del banco.
  if (c.actividadId === 'mutacion-radicada' && c.hitos.solicitudMutacion) {
    const dias = diasMutacion(c.hitos.solicitudMutacion, hoyIso);
    const faltan = TIEMPOS.mutacion - dias;
    if (faltan < 0) senales.push({ id: 'mutacion90', gravedad: 'critica', texto: `La mutación lleva ${dias} días ${TIEMPOS.unidadMutacion} radicada: superó los ${TIEMPOS.mutacion} días (${-faltan} de más).`, accion: 'Seguimiento urgente con catastro; deja constancia en la gestión.', peso: 85 });
    else if (dias >= TIEMPOS.avisoMutacion) senales.push({ id: 'mutacion90', gravedad: faltan <= TIEMPOS.porVencerMutacion ? 'alta' : 'media', texto: `Mutación radicada hace ${dias} días: faltan ${plural(faltan, 'día', 'días')} para cumplir los ${TIEMPOS.mutacion}.`, peso: faltan <= TIEMPOS.porVencerMutacion ? 45 : 15 });
  }

  // Cualquier llamada agendada pendiente: distinguir la inicial automática de la solicitada por el locatario.
  const ag = c.llamadaAgendada;
  if (ag && !cerrado) {
    const dif = aDia(ag.fecha) - aDia(hoyIso);
    const dicho = ag.nota ? `: «${ag.nota}»` : '';
    if (dif < 0) senales.push({ id: 'agendada', gravedad: 'critica', texto: `No se ha marcado como realizada la llamada agendada para el ${fmtD(ag.fecha)} (${ag.franja})${dicho}.`, accion: 'Llama hoy al locatario y marca «Realicé la llamada» al registrar la gestión.', peso: 120 });
    else if (dif === 0) senales.push({ id: 'agendada', gravedad: 'alta', texto: `Hoy: ${ag.tipo === 'PRIMER_CONTACTO' ? 'llamada inicial automática' : ag.tipo === 'REINTENTO' ? 'reintento de llamada' : ag.tipo === 'CLIENTE_SOLICITO' ? 'llamada solicitada por el locatario' : 'llamada de seguimiento'} (${ag.franja})${dicho}.`, accion: 'Llama al locatario y marca «Realicé la llamada» al registrar la gestión.', peso: 95 });
    else senales.push({ id: 'agendada-futura', gravedad: 'info', texto: `${ag.tipo === 'PRIMER_CONTACTO' ? 'Llamada inicial automática' : ag.tipo === 'REINTENTO' ? 'Reintento de llamada' : ag.tipo === 'CLIENTE_SOLICITO' ? 'Llamada solicitada por el locatario' : 'Llamada de seguimiento'} para el ${fmtD(ag.fecha)} (${ag.franja})${dicho}.`, peso: 0 });
  }

  // El locatario pidió que lo contacten desde el portal (si pidió un día futuro, la llamada queda agendada para ese día)
  if (c.mercurioNoAportado?.length && !cerrado && ACT[c.actividadId].etapa === 'CONTACTO CON EL LOCATARIO') senales.push({ id: 'mercurio-banco', gravedad: 'media', texto: `Escalado al banco por Mercurio: no se encontró ${c.mercurioNoAportado.join(', ')}.`, accion: 'No frena el contacto: sigue con el locatario y carga el documento cuando el banco lo aporte.', peso: 15 });
  if (c.mercurioRevisionCompleta === false && !cerrado && ACT[c.actividadId].grupo === 'CONTACTO') senales.push({ id: 'mercurio', gravedad: 'media', texto: 'Faltan los documentos de Mercurio.', accion: 'Cárgalos en la pestaña Documentos; no bloquean la llamada.', peso: 15 });
  if (c.solicitudPortal?.tipo === 'JURIDICA' && !cerrado) senales.push({ id: 'solicitud-juridica', gravedad: 'alta', texto: `El locatario pidió hablar con el área jurídica (${c.solicitudPortal.dia ? `día ${fmtD(c.solicitudPortal.dia)}, ` : ''}${c.solicitudPortal.franja}, ${c.solicitudPortal.telefono}): «${c.solicitudPortal.motivo}».`, accion: 'La atiende la abogada; registra la gestión al llamarlo.', peso: 70 });
  else if (c.solicitudPortal && !cerrado && !(c.solicitudPortal.dia && aDia(c.solicitudPortal.dia) > aDia(hoyIso))) senales.push({ id: 'solicitud', gravedad: 'critica', texto: `El locatario pidió que lo contacten desde el portal (${c.solicitudPortal.franja}, ${c.solicitudPortal.telefono}): «${c.solicitudPortal.motivo}».`, accion: 'Llámalo y registra la gestión.', peso: 90 });

  // Documentos del locatario por revisar
  const porRevisar = [...new Map(c.documentos.map((x) => [x.tipo, x])).values()].filter((x) => x.estado === 'POR REVISAR');
  if (porRevisar.length && !cerrado) {
    const espera = Math.max(...porRevisar.map((x) => diasHabiles(x.fechaCarga.slice(0, 10), hoyIso)));
    const portal = porRevisar.some((x) => x.origen === 'PORTAL');
    senales.push({ id: 'docs', gravedad: espera > 1 ? 'alta' : 'media', texto: `${plural(porRevisar.length, 'documento')} por revisar${portal ? ' (cargados por el locatario en el portal)' : ''}${espera ? `, esperando hace ${plural(espera, 'día hábil', 'días hábiles')}` : ''}.`, accion: 'Abre la pestaña Documentos y marca cada uno.', peso: 50 + 5 * Math.min(espera, 10) });
  }

  // Soportes que GPA debe cargar en la actividad actual (repositorio documental). Los del locatario no alertan aquí.
  if (!cerrado) {
    const falt = tiposDelCaso(c).filter((t) => t.obligatorio && t.actividades.includes(c.actividadId) && !t.carga.includes('LOCATARIO') && t.grupoRepositorio !== 'BANCO' && !ultimoDoc(c, t.id));
    if (falt.length) senales.push({ id: 'faltan-docs', gravedad: 'media', texto: `Falta cargar: ${falt.map((t) => t.nombre).join('; ')}.`, accion: 'Cárgalo en la pestaña Documentos.', peso: 25 });
  }

  // ANS contractual
  if (!cerrado && !d.ans.cerradoANS && c.estado !== 'DESISTIDO') {
    const dc = d.ans.diasCalendario;
    if (dc > META_CONTRACTUAL) senales.push({ id: 'ans', gravedad: 'alta', texto: `ANS contractual vencido: ${dc} días calendario (meta ${META_CONTRACTUAL}).`, peso: 60 });
    else if (dc >= TIEMPOS.riesgoAns) senales.push({ id: 'ans', gravedad: 'media', texto: `ANS contractual en riesgo: ${dc} de ${META_CONTRACTUAL} días calendario.`, accion: 'Prioriza este caso para no pasarte del ANS.', peso: 40 });
    // Alerta temprana (predictiva): todavía va bien, pero al ritmo histórico pasaría los 90 días.
    else if (d.pronostico?.riesgo === 'alto') senales.push({ id: 'prediccion', gravedad: 'alta', texto: `Al ritmo actual, la radicación superaría el ANS de ${META_CONTRACTUAL} días.`, accion: 'Prioriza hoy los documentos y pasos pendientes que dependen de GPA.', peso: 45 });
  }

  // Estacionado: superó el tiempo de la etapa. Se dice en qué actividad está detenido.
  const ee = !cerrado && normasEtapa ? estadoEtapa(c, hoyIso, normasEtapa) : null;
  if (ee && !ee.cerrada && ee.nivel === 'ESTACIONADO') {
    const etapaTxt = ETAPA_CORTA[ee.etapa].toLowerCase();
    senales.push({ id: 'estacionado', gravedad: ee.lleva > ee.umbral * 1.5 ? 'alta' : 'media', texto: `Estacionado en ${etapaTxt} · ${a.nombre}: lleva ${ee.lleva} días hábiles; el tiempo de la etapa es ${ee.umbral}.`, accion: a.responsable === 'GPA' ? 'Revisa qué está frenando el caso.' : `Insiste con ${quien(a.responsable)} y deja constancia en la gestión.`, peso: 30 });
  }
  // Sin medias por etapa (pruebas): se compara contra la norma de la actividad.
  const nm = normas[c.actividadId];
  if (!normasEtapa && !cerrado && nm && nm.n >= 5 && d.estacionado > nm.p75 && d.estacionado >= 3) {
    senales.push({ id: 'estacionado', gravedad: d.estacionado > nm.p75 * 2 ? 'alta' : 'media', texto: `Lleva ${d.estacionado} días hábiles en «${a.nombre}»; lo normal es ${nm.mediana} (3 de cada 4 casos salen en ${nm.p75} o menos).`, accion: a.responsable === 'GPA' ? 'Revisa qué está frenando el caso.' : `Insiste con ${quien(a.responsable)} y deja constancia en la gestión.`, peso: 30 });
  }

  // Casos del mismo contrato desincronizados
  const mismoContrato = relacionados.filter((r) => r.contratos.some((k) => c.contratos.includes(k)) && r.estado !== 'DESISTIDO');
  const distintos = mismoContrato.filter((r) => r.actividadId !== c.actividadId);
  if (!cerrado && distintos.length) senales.push({ id: 'contrato', gravedad: 'info', texto: `${plural(distintos.length, 'caso')} del mismo contrato ${distintos.length === 1 ? 'está' : 'están'} en otra actividad (${distintos.slice(0, 3).map((r) => `${r.codigo}: ${ACT[r.actividadId].nombre}`).join('; ')}).`, accion: 'Los PRG de un contrato van en una sola escritura: gestiónalos juntos.', peso: 15 });

  if (!cerrado && !c.contactos.some((x) => x.correo || x.telefono || x.telefonoFijo)) senales.push({ id: 'sin-contacto', gravedad: 'alta', texto: 'El caso no tiene correo ni teléfono de contacto.', accion: 'Pide los datos al banco y regístralos en Datos del caso.', peso: 40 });

  const ultimaLlamada = [...c.gestiones].reverse().find((g) => g.contacto)?.contacto?.resultado;
  let queHacer = GUIA[c.actividadId] ?? '';
  if (c.actividadId === 'contacto-inicial') {
    if (!c.hitos.notificacionInicial) queHacer = 'No se pudo confirmar el envío automático del correo inicial. Verifica el correo; si falta el envío, manda P1 y llama dentro de 1 día hábil. Registra el resultado.';
    else if (ultimaLlamada && esSinContacto(ultimaLlamada)) queHacer = intentosSinContactoEfectivo(c) >= 3 ? 'Tercer intento sin respuesta: coordinación recibe alerta para revisar datos y posible escalamiento. Mantén el caso en tu cola y sigue la agenda; no lo marques automáticamente como ilocalizado.' : 'El correo inicial ya se envió. Haz el siguiente intento en la fecha agendada y en una franja distinta; registra el resultado. No reenvíes P1.';
    else if (ultimaLlamada === 'TELEFONO_INVALIDO' || ultimaLlamada === 'TELEFONO_NO_CORRESPONDE' || ultimaLlamada === 'REBOTE_CORREO') queHacer = 'Se generó una solicitud de actualización de datos al banco. Mantén el caso en tu cola y vuelve a intentar cuando se actualicen los datos.';
    else if (ultimaLlamada === 'SOLICITA_PLAZO_MAYOR_5') queHacer = 'Registra el plazo solicitado y escálalo al banco para validación antes de confirmarlo al locatario.';
    else if (ultimaLlamada === 'DESISTE_PROCESO') queHacer = 'El locatario informó que desiste. Escálalo al banco para que lo valide; no se cierra hasta su respuesta.';
    else if (ultimaLlamada === 'PIDE_RELLAMADA') queHacer = 'Llama en la fecha y franja solicitadas. El correo inicial ya se envió; registra el resultado.';
    else if (ultimaLlamada === 'CONTACTO_EFECTIVO' || ultimaLlamada === 'COMPROMISO_DOCUMENTOS') queHacer = 'Contacto logrado. Registra la fecha de compromiso y pasa a Contacto OK para dar seguimiento a los documentos.';
  }  senales.sort((x, y) => y.peso - x.peso);
  return {
    codigo: c.codigo, nivel, titular, diasAtraso,
    queHacer: cerrado ? 'No hay gestiones pendientes.' : queHacer,
    senales, siguientes: cerrado ? [] : SIGUIENTES[c.actividadId] ?? [],
    puntaje: senales.reduce((s, x) => s + x.peso, 0),
  };
};

/**
 * Señales que le corresponden a cada equipo (decisión 28-oct): cada persona solo ve las alertas que están
 * bajo su responsabilidad. P. ej. «Documentos por revisar» es de las abogadas, no de las analistas de contacto;
 * las alertas de contactabilidad son del equipo de contacto. La coordinación ve todas.
 */
const SENALES_SOLO: Record<string, (Grupo | 'COORDINADOR' | 'ABOGADO')[]> = {
  docs: ['JURIDICO', 'COORDINADOR', 'ABOGADO'],
  'primer-contacto': ['CONTACTO', 'COORDINADOR'],
  escalar: ['CONTACTO', 'COORDINADOR'],
  'critico-contacto': ['CONTACTO', 'COORDINADOR'],
  radicacion: ['CATASTRO', 'COORDINADOR'],
  mutacion90: ['CATASTRO', 'COORDINADOR'],
  solicitud: ['CONTACTO', 'ESCRITURACION', 'CATASTRO', 'JURIDICO', 'COORDINADOR'],
};

export const senalAplica = (id: string, u: Pick<Usuario, 'rol' | 'grupo'> | null | undefined) => {
  const quienes = SENALES_SOLO[id];
  if (!quienes || !u || u.rol === 'COORDINADOR' || u.rol === 'BANCO') return true;
  return quienes.includes(u.rol as 'ABOGADO') || (!!u.grupo && quienes.includes(u.grupo));
};

/** Diagnóstico visto por una persona: sin las señales que no le corresponden (y con el puntaje recalculado). */
export const diagnosticoPara = (dg: Diagnostico, u: Pick<Usuario, 'rol' | 'grupo'> | null | undefined): Diagnostico => {
  if (!u || u.rol === 'COORDINADOR' || u.rol === 'BANCO') return dg;
  const senales = dg.senales.filter((s) => senalAplica(s.id, u));
  if (senales.length === dg.senales.length) return dg;
  return { ...dg, senales, puntaje: senales.reduce((s, x) => s + x.peso, 0) };
};

/** ¿El caso debe estar hoy en la cola de trabajo? (algo que hacer hoy o atrasado, o una alerta fuerte) */
/**
 * Orden de gestión por CONTRATO (decisión 3-nov, todas las pantallas):
 *  1) franja de atraso (editable, con el PRG más vencido del contrato): la más vencida va primero, aunque tenga un solo PRG;
 *  2) a igual franja, los que vencen hoy;
 *  3) dentro de la franja, el contrato con MÁS PRG (se gestionan juntos en una sola gestión);
 *  4) a igual PRG, el más vencido y, por último, la urgencia de sus alertas.
 * Ej.: contrato B vencido 19 días con 20 PRG = 1.º; contrato A vencido 20 días con 1 PRG = 2.º (misma franja). Un contrato vencido 11 días va antes que uno vencido 10 con 20 PRG (otra franja).
 */
export const ordenGestion = <T extends Caso>(casos: T[], diag: Map<string, Diagnostico>): { contrato: string; casos: T[]; atraso: number }[] => {
  const m = new Map<string, T[]>();
  for (const c of casos) { const k = c.contratos[0] || c.codigo; m.set(k, [...(m.get(k) ?? []), c]); }
  const atrasoDe = (c: Caso) => { const d = diag.get(c.codigo); return d?.nivel === 'vencido' ? Math.max(1, d.diasAtraso) : 0; };
  return [...m.entries()].map(([contrato, cs]) => {
    const orden = [...cs].sort((a, b) => atrasoDe(b) - atrasoDe(a) || (diag.get(b.codigo)?.puntaje ?? 0) - (diag.get(a.codigo)?.puntaje ?? 0));
    return { contrato, casos: orden, atraso: Math.max(...cs.map(atrasoDe)), hoy: cs.some((c) => diag.get(c.codigo)?.nivel === 'hoy'), puntaje: Math.max(...cs.map((c) => diag.get(c.codigo)?.puntaje ?? 0)) };
  }).sort((a, b) => franjaAtraso(b.atraso) - franjaAtraso(a.atraso) || Number(b.hoy) - Number(a.hoy) || b.casos.length - a.casos.length || b.atraso - a.atraso || b.puntaje - a.puntaje)
    .map(({ contrato, casos: cs, atraso }) => ({ contrato, casos: cs, atraso }));
};

/**
 * Todo lo que le llega a una persona (por paso de actividad, traslado o escalamiento) es nuevo hasta su primera gestión.
 * Se mira el momento exacto de la llegada, no el día: gestiones anteriores del mismo día no cuentan.
 */
export const esNuevoAsignado = (c: Caso, usuarioId: string): boolean => {
  if (c.analistaId !== usuarioId || !c.historial.length) return false;
  if (c.historialBase !== undefined && c.historial.length <= c.historialBase && !c.gestiones.some((g) => g.interno && g.comentario.startsWith('Reasignación'))) return false;
  // Último traslado manual hacia esta persona, o último paso de actividad en que le llegó de otra.
  let i = c.historial.length - 1;
  while (i > 0 && c.historial[i - 1].analistaId === usuarioId) i--;
  const idxMov = i > 0 ? c.gestiones.map((g) => g.actividadNueva === c.historial[i].actividadId).lastIndexOf(true) : 0;
  const idxRe = c.gestiones.map((g) => !!g.interno && g.comentario.startsWith('Reasignación')).lastIndexOf(true);
  const desde = Math.max(idxMov, idxRe, 0);
  return !c.gestiones.slice(desde + (i > 0 || idxRe >= 0 ? 1 : 0)).some((g) => g.usuarioId === usuarioId && g.origen !== 'MIGRACION' && g.origen !== 'PORTAL' && !g.creacion && !g.automatica && !g.comentario.startsWith('Revisión de Mercurio') && !g.comentario.startsWith('Datos actualizados') && !g.comentario.startsWith('Banco cambia PRG'));
};

export const enCola =(dg: Diagnostico) => dg.nivel === 'vencido' || dg.nivel === 'hoy' || dg.senales.some((s) => s.gravedad === 'critica' || s.id === 'docs' || s.id === 'primer-contacto' || s.id === 'escalar' || s.id === 'solicitud' || s.id === 'radicacion' || s.id === 'agendada' || s.id === 'prediccion' || s.id === 'bizagi');

const quien = (r: string) => ({ LOCATARIO: 'el locatario', BANCO: 'el banco', NOTARIA: 'la notaría', REGISTRO: 'la oficina de registro', CATASTRO: 'catastro' } as Record<string, string>)[r] ?? 'GPA';
const fmtD = (iso: string) => { const [y, m, d] = iso.split('-'); return `${d}-${m}-${y}`; };

import { ACT } from '../dominio/actividades';
import { aDia, deDia, esHabil, habilDesde, hoy as hoyFn, sumarHabiles } from '../dominio/calendario';
import { REGLA_REPARTO, tablaVacia, type TablaAsignaciones } from '../dominio/asignacion';
import { analistaPara, asegurarAsignacion, registrarGestion } from '../dominio/motor';
import { armarCorreo, PLANTILLA_AL_ENTRAR, PLANTILLAS, type IdPlantilla } from '../dominio/notificaciones';
import type { Caso, Documento, Gestion, Hito, Tramo, Usuario } from '../dominio/tipos';
import { APODERADOS, CHECKLIST, COMERCIALES, COORDENADAS, GESTIONES_A_REALIZAR, NOTARIAS, ORIP, regionalDe, TARIFA_HONORARIOS } from './catalogos';

/**
 * Datos FICTICIOS para la versión de pruebas. Locatarios, contactos, documentos y números son inventados.
 * Las proporciones (regional, estados, ramas del flujo) y los tiempos por tramo imitan las medianas
 * de la base OP-F-INM 08 para que los tableros se vean como la operación real.
 */

const rng = (semilla: number) => () => {
  semilla |= 0; semilla = (semilla + 0x6d2b79f5) | 0;
  let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const PREFIJOS = ['Inversiones', 'Comercializadora', 'Inmobiliaria', 'Distribuidora', 'Constructora', 'Agropecuaria', 'Industrias', 'Servicios', 'Transportes', 'Grupo', 'Soluciones', 'Logística', 'Textiles', 'Alimentos', 'Ferretería', 'Laboratorios', 'Consultores', 'Importadora'];
const NUCLEOS = ['Andina', 'del Valle', 'Montecarlo', 'Arrayanes', 'Cordillera', 'Sabana Real', 'Caribe Azul', 'Los Robles', 'Altamira', 'San Fernando', 'Tequendama', 'Guayacán', 'Las Palmeras', 'El Retiro', 'Santa Lucía', 'Horizonte', 'El Nogal', 'Orión', 'Prisma', 'Atlántida', 'Mirador', 'La Ceiba', 'Quimbaya', 'Sinú', 'Magdalena', 'Calima', 'Nevado', 'Panaca', 'Bahía', 'Aurora', 'Galeras', 'Llanos Verdes', 'Ébano', 'Tayrona', 'Chicamocha', 'Saman'];
const SUFIJOS = ['S.A.S.', 'S.A.S.', 'S.A.S.', 'Ltda.', 'S.A.'];
const NOMBRES = ['Carlos', 'Diana', 'Jorge', 'Paola', 'Andrés', 'Luisa', 'Felipe', 'Natalia', 'Camilo', 'Mónica', 'Julián', 'Adriana', 'Ricardo', 'Liliana', 'Mauricio', 'Sandra', 'Hernán', 'Claudia', 'Óscar', 'Viviana'];
const APELLIDOS = ['Gómez', 'Rodríguez', 'Martínez', 'López', 'Hernández', 'Ramírez', 'Torres', 'Castro', 'Vargas', 'Rojas', 'Moreno', 'Jiménez', 'Ospina', 'Cardona', 'Mejía', 'Restrepo', 'Valencia', 'Arango', 'Salazar', 'Pineda'];

const PESO_REGIONAL: [string, number][] = [['BOGOTÁ Y SABANA', 39], ['ANTIOQUIA', 25], ['CARIBE', 18], ['CENTRO', 10], ['SUR', 8]];
const PESO_MUN: Record<string, [string, number][]> = {
  'BOGOTÁ Y SABANA': [['BOGOTÁ, D.C., CUN', 80], ['COTA, CUN', 4], ['ZIPAQUIRÁ, CUN', 3], ['CHÍA, CUN', 4], ['FUNZA, CUN', 3], ['MOSQUERA, CUN', 3], ['SOACHA, CUN', 2], ['GIRARDOT, CUN', 1]],
  ANTIOQUIA: [['MEDELLÍN, ANT', 70], ['ITAGÜÍ, ANT', 7], ['ENVIGADO, ANT', 7], ['RIONEGRO, ANT', 6], ['BELLO, ANT', 5], ['MARINILLA, ANT', 3], ['CAUCASIA, ANT', 2]],
  CARIBE: [['BARRANQUILLA, ATL', 55], ['CARTAGENA DE INDIAS, BOL', 18], ['SANTA MARTA, MAG', 9], ['MONTERÍA, COR', 6], ['SOLEDAD, ATL', 5], ['VALLEDUPAR, CES', 4], ['SINCELEJO, SUC', 3]],
  CENTRO: [['BUCARAMANGA, SAN', 22], ['PEREIRA, RIS', 22], ['ARMENIA, QUI', 11], ['MANIZALES, CAL', 10], ['CÚCUTA, NSA', 9], ['IBAGUÉ, TOL', 8], ['VILLAVICENCIO, MET', 7], ['DOSQUEBRADAS, RIS', 6], ['TUNJA, BOY', 3], ['FLORIDABLANCA, SAN', 2]],
  SUR: [['CALI, VAC', 62], ['NEIVA, HUI', 10], ['PALMIRA, VAC', 8], ['TULUÁ, VAC', 6], ['BUENAVENTURA, VAC', 5], ['PASTO, NAR', 5], ['POPAYÁN, CAU', 4]],
};
const CIRCULO: Record<string, string[]> = {
  'BOGOTÁ, D.C., CUN': ['50C', '50N', '50S'], 'MEDELLÍN, ANT': ['001', '01N'], 'BARRANQUILLA, ATL': ['040'], 'CALI, VAC': ['370'], 'CARTAGENA DE INDIAS, BOL': ['060'],
  'BUCARAMANGA, SAN': ['300'], 'PEREIRA, RIS': ['290'], 'SANTA MARTA, MAG': ['080'], 'ARMENIA, QUI': ['280'], 'MANIZALES, CAL': ['100'],
};
const ORIP_DE: Record<string, string> = {
  'BOGOTÁ, D.C., CUN': 'Bogotá Zona Centro', 'MEDELLÍN, ANT': 'Medellín Zona Sur', 'BARRANQUILLA, ATL': 'Barranquilla', 'CALI, VAC': 'Cali', 'CARTAGENA DE INDIAS, BOL': 'Cartagena',
  'BUCARAMANGA, SAN': 'Bucaramanga', 'PEREIRA, RIS': 'Pereira', 'SANTA MARTA, MAG': 'Santa Marta', 'ARMENIA, QUI': 'Armenia', 'MANIZALES, CAL': 'Manizales', 'IBAGUÉ, TOL': 'Ibagué',
  'CÚCUTA, NSA': 'Cúcuta', 'ZIPAQUIRÁ, CUN': 'Zipaquirá', 'NEIVA, HUI': 'Neiva', 'DOSQUEBRADAS, RIS': 'Dosquebradas', 'VILLAVICENCIO, MET': 'Villavicencio', 'MONTERÍA, COR': 'Montería', 'RIONEGRO, ANT': 'Rionegro',
};
/** Notarías más usadas en la base, por ciudad. */
const NOTARIA_FREC: Record<string, string[]> = {
  BOGOTA: ['NOTARÍA 26 DE BOGOTA', 'NOTARÍA 7 DE BOGOTA', 'NOTARÍA 27 DE BOGOTA', 'NOTARÍA 29 DE BOGOTA'],
  MEDELLIN: ['NOTARÍA 18 DE MEDELLIN', 'NOTARÍA 17 DE MEDELLIN', 'NOTARÍA 11 DE MEDELLIN', 'NOTARÍA 15 DE MEDELLIN'],
  BARRANQUILLA: ['NOTARÍA 5 DE BARRANQUILLA', 'NOTARÍA 3 DE BARRANQUILLA', 'NOTARÍA 1 DE BARRANQUILLA'],
  CALI: ['NOTARÍA 2 DE CALI'], PEREIRA: ['NOTARÍA 5 DE PEREIRA'], BUCARAMANGA: ['NOTARÍA 2 DE BUCARAMANGA'], CARTAGENA: ['NOTARÍA 4 DE CARTAGENA'],
};
const sinTilde = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

const COMENTARIO_ENTRADA: Record<string, string[]> = {
  'segundo-contacto': ['Se envía segundo correo solicitando documentos; se realiza llamada sin respuesta.', 'Se reenvía correo con la lista de documentos y se intenta contacto telefónico.'],
  'contacto-no-efectivo': ['Se realiza llamada a los números registrados, no se logra contacto. Se envía correo nuevamente.', 'Sin respuesta del locatario a correos y llamadas.'],
  ilocalizado: ['Los números registrados no corresponden y el correo rebota. Se solicita al banco datos actualizados.'],
  'contacto-ok': ['Se logra contacto con el locatario; se explica el proceso y se envía la lista de documentos.', 'Se habla con el contacto, confirma que reunirá los documentos esta semana.'],
  'escalado-banco': ['Locatario manifiesta que requiere más tiempo; se escala a finainmu para aprobación.', 'Se escala al banco: el cliente solicita información sobre valores pendientes.'],
  'docs-incompletos': ['Se revisan documentos: falta paz y salvo de valorización actualizado. Se informa al cliente.', 'Documentos incompletos: el certificado de existencia supera 30 días. Se solicita actualizado.'],
  'validacion-documentos': ['Se reciben documentos completos del cliente y se envían a revisión con el abogado.'],
  'listas-control': ['Cliente informa transferencia a tercero; se solicita al banco validación en listas de control.'],
  'autorizacion-propietario': ['Radicada la mutación, se prepara la autorización para cambio de propietario.'],
  'elaboracion-minuta': ['Documentos validados. Se inicia elaboración de la minuta con el formato del banco.', 'Banco da visto bueno a las listas. Se elabora la minuta.'],
  'validacion-juridica': ['Se remite la minuta al banco para validación jurídica.'],
  'seguimiento-entrega-minuta': ['Se envía la minuta a la notaría y se notifica al cliente para coordinar firmas.'],
  'actualizacion-docs': ['La notaría solicita paz y salvo de administración actualizado; se pide al cliente.'],
  'primer-vobo': ['La notaría envía la minuta para visto bueno.'],
  'coordinacion-firmas': ['Se da visto bueno a la minuta. Se coordina con el cliente la firma y el pago de gastos notariales.'],
  'firma-locatario': ['Se confirma cita de firma del locatario en notaría.'],
  'segundo-vobo': ['El locatario firmó la escritura. Se recibe para revisión final.'],
  'firma-apoderado': ['Se lleva la escritura a firma del apoderado del banco.'],
  'legalizacion-notaria': ['Escritura firmada por el banco; se envía a la notaría para protocolo.'],
  'pago-rentas': ['Notaría protocolizó la escritura. Se envía liquidación de rentas al cliente.'],
  'registro-ep': ['Se radica la escritura en la oficina de registro; se carga la boleta.'],
  'novedades-registro': ['La ORIP notifica inadmisión del registro; se revisa la nota devolutiva.'],
  'recuperacion-ep': ['La escritura salió registrada. Se notifica al cliente.'],
  'compra-ctl': ['Se compra el CTL actualizado para revisar la calificación.'],
  'buen-registro': ['Se revisa el CTL; la calificación es correcta.'],
  'doc-mutacion': ['Se elabora buen registro y se preparan documentos para mutación catastral.'],
  'pendiente-radicacion': ['Se envía formato de buen registro al banco. Pendiente radicar mutación catastral.'],
  'mutacion-radicada': ['Se radica la mutación catastral y se carga el soporte de radicación.'],
  'mutacion-finalizada': ['Catastro confirma la mutación catastral finalizada. Se cierra el caso.'],
};
const SEGUIMIENTO: Record<string, string[]> = {
  GPA: ['Se realiza seguimiento al caso.', 'Se revisa el caso y se actualiza la información.'],
  LOCATARIO: ['Se realiza llamada de seguimiento, no se logra contacto; se envía correo.', 'Cliente informa que está reuniendo los documentos.', 'Se envía recordatorio al cliente por correo.'],
  BANCO: ['Se solicita al banco respuesta sobre el caso.', 'Pendiente respuesta del banco.'],
  NOTARIA: ['Se envía correo a la notaría solicitando avances.', 'La notaría informa que el trámite sigue en curso.'],
  REGISTRO: ['Se consulta el turno en la ORIP; sigue en calificación.', 'Seguimiento al registro: pendiente salida de la escritura.'],
  CATASTRO: ['Se consulta el estado de la mutación en catastro; sigue en estudio.', 'Seguimiento a catastro: pendiente respuesta.'],
};

interface Opciones { hoy?: string; desde?: string; casosPorMes?: number; semilla?: number }

/** Genera los casos ficticios. Determinista para una misma fecha de hoy. */
export const generarSemilla = (usuarios: Usuario[], o: Opciones = {}): Caso[] => generarSemillaCompleta(usuarios, o).casos;

/**
 * Casos ficticios + tabla de asignaciones por contrato. Los contratos asignados hasta el corte del
 * 22/07/2026 quedan como DISTRIBUCIÓN ANTERIOR (histórico); los posteriores, como asignación automática.
 */
export const generarSemillaCompleta = (usuarios: Usuario[], o: Opciones = {}): { casos: Caso[]; tabla: TablaAsignaciones } => {
  const ref = { t: tablaVacia() };
  const casos = generarCasos(usuarios, o, ref);
  for (const r of ref.t.historial) if (r.fecha <= REGLA_REPARTO.corteHistorico) { r.origen = 'HISTORICO'; r.regla = `Distribución anterior (corte ${REGLA_REPARTO.corteHistorico.split('-').reverse().join('-')})`; }
  correosAutomaticos(casos, usuarios);
  // Próxima gestión de Bizagi (columna AQ): la que dio Bizagi en la última gestión; a veces distinta a la nuestra.
  const hoyIso = o.hoy ?? hoyFn();
  casos.forEach((c, i) => {
    const activo = c.estado === 'EN TRÁMITE' || c.estado === 'SUSPENDIDO' || (c.estado === 'FINALIZADO' && c.actividadId === 'mutacion-radicada');
    if (!activo || i % 4 === 3) return;
    const ult = [...c.gestiones].reverse().find((g) => g.origen !== 'PORTAL')?.fecha.slice(0, 10) ?? c.fechaAsignacion;
    const f = sumarHabiles(ult, (ACT[c.actividadId].seguimiento ?? 5) + (i % 3) - 1);
    c.proximaGestionBizagi = aDia(f) < aDia(hoyIso) - 40 ? sumarHabiles(hoyIso, i % 5) : f;
  });
  return { casos, tabla: ref.t };
};

/** Mensajes automáticos ya enviados: plantilla 1 al asignarse y la de cada actividad al entrar a ella. */
const correosAutomaticos = (casos: Caso[], usuarios: Usuario[]) => {
  for (const c of casos) {
    if (!c.contactos.some((x) => x.correo)) continue;
    const envios: [string, IdPlantilla][] = [[c.fechaAsignacion, 'P1'], ...c.historial.filter((t) => PLANTILLA_AL_ENTRAR[t.actividadId] && t.actividadId !== 'contacto-inicial').map((t) => [t.entrada, PLANTILLA_AL_ENTRAR[t.actividadId]] as [string, IdPlantilla])];
    for (const [f, id] of envios) {
      const nt = NOTARIAS.find((x) => x.id === c.escritura.notariaId);
      const an = usuarios.find((u) => u.id === c.analistaId);
      const m = armarCorreo(id, c, { nombre: nt?.nombre, telefonos: c.escritura.notariaTelefonos ?? nt?.telefonos, correo: c.escritura.notariaCorreo ?? nt?.correo, direccion: c.escritura.notariaDireccion ?? nt?.direccion, protocolista: c.escritura.protocolista }, { firma: an ? { nombre: an.nombre, cargo: an.cargo, correo: an.correo } : undefined });
      // Hora lógica: la plantilla 1 justo después de la creación; las demás, justo después del cambio de actividad.
      const cambio = c.gestiones.find((g) => g.actividadNueva && g.fecha.startsWith(f) && PLANTILLA_AL_ENTRAR[g.actividadNueva] === id);
      const hora = id === 'P1' ? '07:31' : cambio ? `${cambio.fecha.slice(11, 13)}:${String(Math.min(59, Number(cambio.fecha.slice(14, 16)) + 1)).padStart(2, '0')}` : '12:00';
      c.gestiones.push({ id: `${c.codigo}-n${id}-${f}`, fecha: `${f}T${hora}`, fechaReal: f, usuarioId: 'sistema', comentario: `Mensaje automático: ${PLANTILLAS[id].nombre}.`, actividadAnterior: null, actividadNueva: null, origen: 'SISTEMA', notificacion: { plantilla: id, asunto: m.asunto, para: m.para, adjuntos: m.adjuntos, cuerpo: m.cuerpo, valores: m.valores, automatica: true } });
    }
    c.gestiones.sort((a, b) => a.fecha.localeCompare(b.fecha));
    if (!c.hitos.notificacionInicial) c.hitos.notificacionInicial = c.fechaAsignacion;
  }
};

const generarCasos = (usuarios: Usuario[], o: Opciones, ref: { t: TablaAsignaciones }): Caso[] => {
  const HOY = o.hoy ?? hoyFn();
  const r = rng(o.semilla ?? 20261028);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const pesos = <T,>(a: [T, number][]) => { const tot = a.reduce((s, x) => s + x[1], 0); let v = r() * tot; for (const [x, w] of a) { v -= w; if (v <= 0) return x; } return a[a.length - 1][0]; };
  const entre = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  const sesgo = (a: number, b: number) => a + Math.floor((b - a + 1) * r() * r()); // cargado hacia valores bajos
  const abogados = usuarios.filter((u) => u.grupo === 'JURIDICO');
  const carga: Record<string, number> = {};

  const casos: Caso[] = [];
  const desde = aDia(o.desde ?? '2025-01-08');
  const fin = aDia(HOY) - 1;
  const porMes = o.casosPorMes ?? 26;
  const usados = new Set<string>();
  let nContrato = 0;

  // Fechas de asignación: Poisson aproximado por día hábil
  const fechas: string[] = [];
  for (let d = desde; d <= fin; d++) {
    const iso = deDia(d);
    if (iso !== habilDesde(iso)) continue;
    const lam = porMes / 21;
    let k = 0; let p = Math.exp(-lam), s = p; const u = r();
    while (u > s && k < 8) { k++; p *= lam / k; s += p; }
    for (let i = 0; i < k; i++) fechas.push(iso);
  }

  const companias = new Map<string, { nombre: string; doc: string; tipo: 'NIT' | 'CC' }>();
  const nuevaCompania = () => {
    if (r() < 0.07) {
      const nom = `${pick(NOMBRES)} ${pick(APELLIDOS)} ${pick(APELLIDOS)}`.toUpperCase();
      return { nombre: nom, doc: String(entre(10000000, 1099999999)), tipo: 'CC' as const };
    }
    let nom = '';
    do nom = `${pick(PREFIJOS)} ${pick(NUCLEOS)} ${pick(SUFIJOS)}`.toUpperCase(); while (companias.has(nom));
    const c = { nombre: nom, doc: String(entre(800000000, 901999999)), tipo: 'NIT' as const };
    companias.set(nom, c);
    return c;
  };

  let iFecha = 0;
  while (iFecha < fechas.length) {
    const fa = fechas[iFecha];
    const nPrg = r() < 0.7 ? 1 : r() < 0.75 ? entre(2, 3) : entre(4, 6);
    iFecha += nPrg;
    nContrato++;
    const contrato = String(entre(130000, 380000));
    const contratos = r() < 0.08 ? [contrato, String(Number(contrato) - entre(1, 9))] : [contrato];
    const comp = nuevaCompania();
    const regional = pesos(PESO_REGIONAL);
    const municipio = pesos(PESO_MUN[regional]);
    const slug = comp.nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]+/g, '').slice(0, 14);
    const contactos = Array.from({ length: entre(1, 3) }, () => {
      const n = `${pick(NOMBRES)} ${pick(APELLIDOS)}`;
      return { nombre: n, correo: `${n.split(' ')[0].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')}@${slug}.ejemplo.co`, telefono: `3${entre(0, 2)}${entre(0, 9)} ${entre(100, 999)} ${entre(1000, 9999)}` };
    });
    const comerciales = [pick(COMERCIALES).id, ...(r() < 0.2 ? [pick(COMERCIALES).id] : [])].filter((v, i, a) => a.indexOf(v) === i);
    const tercero = r() < 0.4;
    const desiste = r() < 0.11;
    const durRitmo = 0.7 + r() * 0.8; // contratos más ágiles o más lentos

    // --- Camino del contrato (todas sus PRG avanzan juntas: una sola escritura)
    const camino: [string, number][] = [['contacto-inicial', sesgo(0, 2)]];
    const b = r();
    if (b < 0.5) { /* contacto directo */ } else if (b < 0.8) camino.push(['segundo-contacto', entre(2, 7)]);
    else {
      camino.push(['segundo-contacto', entre(3, 6)], ['contacto-no-efectivo', r() < 0.35 ? entre(30, 160) : entre(5, 25)]);
      if (r() < 0.3) camino.push(['ilocalizado', entre(8, 25)]);
      if (r() < 0.5) camino.push(['escalado-banco', r() < 0.3 ? entre(25, 90) : entre(4, 15)]);
    }
    camino.push(['contacto-ok', r() < 0.18 ? entre(45, 220) : Math.round(sesgo(3, 45) * durRitmo)]);
    if (r() < 0.12) camino.push(['escalado-banco', entre(4, 12)]);
    if (r() < 0.35) camino.push(['validacion-documentos', entre(0, 2)], ['docs-incompletos', r() < 0.25 ? entre(25, 90) : entre(3, 18)]);
    camino.push(['validacion-documentos', sesgo(0, 4)]);
    if (tercero) camino.push(['listas-control', sesgo(0, 3)]);
    const diasAutorizacion = r() < 0.04 ? entre(2, 6) : 0;
    camino.push(['elaboracion-minuta', sesgo(1, 4)]);
    if (r() < 0.08) camino.push(['validacion-juridica', entre(2, 6)]);
    camino.push(['seguimiento-entrega-minuta', Math.round(sesgo(3, 35) * durRitmo)]);
    if (r() < 0.22) camino.push(['actualizacion-docs', entre(3, 14)], ['seguimiento-entrega-minuta', entre(2, 6)]);
    camino.push(['primer-vobo', sesgo(0, 2)], ['coordinacion-firmas', sesgo(1, 4)], ['firma-locatario', Math.round(sesgo(2, 18) * durRitmo)], ['segundo-vobo', sesgo(0, 2)],
      ['firma-apoderado', sesgo(2, 8)], ['legalizacion-notaria', sesgo(2, 14)], ['pago-rentas', sesgo(3, 15)], ['registro-ep', Math.round(entre(6, 30) * durRitmo)]);
    if (r() < 0.12) camino.push(['novedades-registro', entre(5, 15)], ['registro-ep', entre(3, 10)]);
    camino.push(['recuperacion-ep', sesgo(1, 4)]);
    camino.push(['buen-registro', sesgo(1, 6)]);
    camino.push(['pendiente-radicacion', Math.round(sesgo(2, 20))], ['mutacion-radicada', entre(35, 170)]);
    camino.push(['mutacion-finalizada', 0]);

    // Punto de desistimiento (casi siempre en contacto)
    const corteDes = desiste ? Math.min(camino.findIndex((c) => c[0] === 'validacion-documentos'), entre(1, 4)) : -1;

    // Construye el historial con fechas
    const historial: Tramo[] = [];
    let d = fa;
    let fechaDes: string | undefined;
    for (let i = 0; i < camino.length; i++) {
      const [act, dur] = camino[i];
      if (aDia(d) > aDia(HOY)) break;
      historial.push({ actividadId: act, responsable: ACT[act].responsable, analistaId: null, entrada: d, salida: null });
      if (act === 'mutacion-finalizada') break;
      const sig = sumarHabiles(d, Math.max(dur, 0));
      if (i === corteDes) { const fd = sumarHabiles(d, entre(5, 25)); if (aDia(fd) < aDia(HOY)) fechaDes = fd; break; }
      if (aDia(sig) >= aDia(HOY) && i < camino.length - 1) break;
      historial[historial.length - 1].salida = sig;
      d = sig;
    }
    const ult = historial[historial.length - 1];
    if (ult.actividadId === 'mutacion-finalizada') ult.salida = ult.entrada;
    if (fechaDes) ult.salida = fechaDes;

    for (let k = 0; k < nPrg; k++) {
      const caso = construirCaso({
        fa, contratos, comp, municipio, regional, contactos, comerciales, tercero, historial: historial.map((t) => ({ ...t })), fechaDes, usuarios, abogados,
        r, pick, entre, HOY, usados, prgIndex: k, carga, ref,
      });
      casos.push(caso);
    }
  }

  // Caso de demostración: una matrícula compartida por 3 contratos y locatarios distintos (como el caso Acesco)
  const demo = casos.filter((c) => c.estado === 'EN TRÁMITE' && c.actividadId === 'contacto-ok').slice(0, 3);
  if (demo.length === 3) {
    const mat = demo[0].matricula;
    for (const c of demo) { c.matricula = mat; c.municipio = demo[0].municipio; c.regional = demo[0].regional; }
  }

  casos.sort((a, b) => a.fechaAsignacion.localeCompare(b.fechaAsignacion) || a.contratos[0].localeCompare(b.contratos[0]));
  casos.forEach((c, i) => (c.codigo = `COD${i + 1}`));
  void nContrato;
  return casos;
};

interface Ctx {
  fa: string; contratos: string[]; comp: { nombre: string; doc: string; tipo: 'NIT' | 'CC' }; municipio: string; regional: string;
  contactos: Caso['contactos']; comerciales: string[]; tercero: boolean; historial: Tramo[]; fechaDes?: string; usuarios: Usuario[]; abogados: Usuario[];
  r: () => number; pick: <T>(a: T[]) => T; entre: (a: number, b: number) => number; HOY: string; usados: Set<string>; prgIndex: number; carga: Record<string, number>; ref: { t: TablaAsignaciones };
}

const construirCaso = (x: Ctx): Caso => {
  const { r, pick, entre, HOY } = x;
  const anio = x.fa.slice(0, 4);
  let prg = '';
  do prg = `PRG_${anio}_${entre(100000, 2999999)}`; while (x.usados.has(prg));
  x.usados.add(prg);
  const prgs = [{ prg, fecha: x.fa }];
  if (r() < 0.15 && x.historial.length > 3) prgs.push({ prg: `PRG_${HOY.slice(0, 4) > anio && r() < 0.5 ? HOY.slice(0, 4) : anio}_${entre(1000000, 2999999)}`, fecha: x.historial[2].entrada });
  const circ = CIRCULO[x.municipio] ? pick(CIRCULO[x.municipio]) : String(entre(20, 380)).padStart(3, '0');
  const tipoInm = pick(['Bodega', 'Oficina', 'Oficina', 'Local', 'Local', 'Apartamento', 'Lote', 'Parqueadero', 'Bodega', 'Casa']);
  const desc = tipoInm === 'Oficina' ? `Oficina ${entre(2, 18)}0${entre(1, 9)}${r() < 0.5 ? ` y parqueadero ${entre(1, 90)}` : ''}` : tipoInm === 'Local' ? `Local ${entre(1, 250)}` : tipoInm === 'Apartamento' ? `Apto ${entre(2, 25)}0${entre(1, 4)}` : tipoInm === 'Parqueadero' ? `Parq ${entre(1, 300)}` : tipoInm;
  const caso: Caso = {
    codigo: '',
    clienteId: 'bancolombia',
    fechaAsignacion: x.fa,
    fechaCreacion: x.fa,
    prgs,
    tipoContrato: r() < 0.98 ? 'LF' : 'AO',
    contratos: [...x.contratos],
    locatario: x.comp.nombre,
    tipoDocumento: x.comp.tipo,
    documento: x.comp.doc,
    municipioLocatario: x.municipio,
    contactos: x.contactos.map((c) => ({ ...c })),
    comerciales: [...x.comerciales],
    opcionCompra: Math.round(Math.exp(Math.log(3500000) + (r() - 0.5) * 3.2) / 1000) * 1000,
    tipoInmueble: tipoInm,
    descripcionInmueble: desc,
    matricula: `${circ}-${entre(10000, 2099999)}`,
    municipio: x.municipio,
    regional: regionalDe(x.municipio) || x.regional,
    transferenciaTercero: null,
    estado: 'EN TRÁMITE',
    actividadId: x.historial[x.historial.length - 1].actividadId,
    analistaId: null,
    hitos: {},
    historial: x.historial,
    gestiones: [],
    documentos: [],
    escritura: {},
  };

  // Analista y hitos por tramo, como lo haría el motor
  let anterior: string | null = null;
  const pon = (h: Hito[], f: string) => { for (const k of h) if (!caso.hitos[k]) caso.hitos[k] = f; };
  for (const t of caso.historial) {
    x.ref.t = asegurarAsignacion(x.ref.t, caso, t.actividadId, x.usuarios, t.entrada);
    t.analistaId = analistaPara(caso, t.actividadId, x.usuarios, x.carga, x.ref.t);
    t.fechaBizagi = t.entrada;
    if (t.analistaId && ACT[t.actividadId].grupo === 'JURIDICO') x.carga[t.analistaId] = (x.carga[t.analistaId] ?? 0) + 1;
    if (anterior) pon(ACT[anterior].hitosAlSalir, t.entrada);
    pon(ACT[t.actividadId].hitosAlEntrar, t.entrada);
    anterior = t.actividadId;
  }
  const ultimo = caso.historial[caso.historial.length - 1];
  caso.analistaId = ultimo.analistaId;
  if (ultimo.actividadId !== 'contacto-inicial' && !caso.hitos.notificacionInicial) caso.hitos.notificacionInicial = caso.historial[1]?.entrada;
  const llego = (id: string) => caso.historial.some((t) => t.actividadId === id);

  if (x.fechaDes) { caso.estado = 'DESISTIDO'; caso.fechaCierre = x.fechaDes; caso.motivoEstado = pick(['El banco informa que la operación queda activa por otra vía.', 'Cliente desiste del trámite por venta de derechos.', 'Operación asociada a otro contrato vigente.']); }
  else if (ultimo.actividadId === 'mutacion-finalizada') { caso.estado = 'FINALIZADO'; caso.fechaCierre = ultimo.entrada; }
  else if (ultimo.actividadId === 'mutacion-radicada') caso.estado = 'FINALIZADO';
  else if (r() < 0.03) { caso.estado = 'SUSPENDIDO'; caso.motivoEstado = 'Banco solicita suspender mientras se resuelve una novedad de la operación.'; }

  if (llego('contacto-ok') || llego('validacion-documentos')) { caso.transferenciaTercero = x.tercero; if (x.tercero) caso.adquiriente = `${pick(PREFIJOS)} ${pick(NUCLEOS)} S.A.S.`.toUpperCase(); }

  // Facturación: se causa al ingresar la escritura a registro (Seguimiento registro EP).
  if (caso.hitos.ingresoRegistro && caso.estado !== 'DESISTIDO') {
    caso.honorarios = TARIFA_HONORARIOS;
    if (aDia(HOY) - aDia(caso.hitos.ingresoRegistro) > 20 && r() < 0.85) { caso.facturado = true; caso.fechaFacturacion = sumarHabiles(caso.hitos.ingresoRegistro, entre(5, 15)); caso.numeroFactura = `GPA ${entre(20000, 29999)}`; }
  }
  // Escritura y registro
  if (llego('elaboracion-minuta')) {
    const ciudad = sinTilde(x.municipio.split(',')[0]);
    const frec = NOTARIA_FREC[ciudad.startsWith('CARTAGENA') ? 'CARTAGENA' : ciudad];
    const cands = frec ? NOTARIAS.filter((n) => frec.includes(n.nombre)) : NOTARIAS.filter((n) => sinTilde(n.municipio) === ciudad);
    const nota = cands.length ? pick(cands) : pick(NOTARIAS.filter((n) => n.regional === caso.regional)) ?? NOTARIAS[0];
    caso.escritura.notariaId = nota.id;
    caso.escritura.notariaCorreo = nota.correo;
    caso.escritura.notariaTelefonos = nota.telefonos;
    caso.escritura.protocolista = `${pick(NOMBRES)} ${pick(APELLIDOS)} [ejemplo]`;
  }
  if (llego('firma-apoderado')) caso.escritura.apoderadoId = pick(APODERADOS).id;
  if (caso.hitos.finFirmaBanco) { caso.escritura.numeroEscritura = String(entre(800, 6200)); caso.escritura.fechaEscritura = caso.hitos.finFirmaBanco; }
  if (caso.hitos.ingresoRegistro) { caso.escritura.orip = ORIP_DE[x.municipio] ?? pick(ORIP); caso.escritura.turno = `${caso.hitos.ingresoRegistro.slice(0, 4)}-${entre(10000, 99999)}`; }
  if (llego('novedades-registro')) caso.escritura.tipoCorreccion = 'Error de digitación en la calificación';
  if (caso.hitos.solicitudMutacion) caso.escritura.numeroRadicadoMutacion = `${caso.hitos.solicitudMutacion.slice(0, 4)}-${entre(100000, 999999)} [ejemplo]`;
  if (caso.estado === 'FINALIZADO') {
    caso.escritura.soporteMutacion = true;
  }

  // Trazabilidad: una gestión al entrar a cada actividad + seguimientos
  const gestiones: Gestion[] = [];
  let gi = 0;
  const usuarioTramo = (t: Tramo) => t.analistaId ?? 'u-coord';
  gestiones.push({ id: `g${gi++}`, fecha: `${x.fa}T07:30`, usuarioId: 'u-coord', creacion: gi % 3 === 0 ? 'MANUAL' : 'MASIVO', comentario: `Caso creado ${gi % 3 === 0 ? 'de forma individual' : 'por cargue masivo'} (asignado por el banco en Bizagi el ${x.fa.split('-').reverse().join('-')}). Se crea carpeta y se descargan documentos de Mercurio.`, actividadAnterior: null, actividadNueva: 'contacto-inicial' });
  for (let i = 0; i < caso.historial.length; i++) {
    const t = caso.historial[i];
    if (i > 0) gestiones.push({ id: `g${gi++}`, fecha: `${t.entrada}T${String(entre(8, 16)).padStart(2, '0')}:${String(entre(0, 59)).padStart(2, '0')}`, usuarioId: usuarioTramo(t), comentario: pick(COMENTARIO_ENTRADA[t.actividadId] ?? ['Se actualiza la actividad del caso.']), actividadAnterior: caso.historial[i - 1].actividadId, actividadNueva: t.actividadId });
    const seg = ACT[t.actividadId].seguimiento;
    const finT = t.salida ?? HOY;
    if (!seg) continue;
    const esActual = !t.salida;
    let f = t.entrada;
    let n = 0;
    // seguimientos dentro del tramo (en la actividad actual, hasta hoy: así el atraso refleja la operación real)
    while (n < (esActual ? 400 : 4)) {
      const paso = esActual ? seg : Math.max(seg, Math.round(seg * (1 + r())));
      const sig = sumarHabiles(f, paso);
      if (aDia(sig) >= aDia(finT)) break;
      f = sig; n++;
      if (esActual && aDia(f) >= aDia(HOY)) break;
      gestiones.push({ id: `g${gi++}`, fecha: `${f}T${String(entre(8, 16)).padStart(2, '0')}:${String(entre(0, 59)).padStart(2, '0')}`, usuarioId: usuarioTramo(t), comentario: pick(SEGUIMIENTO[t.responsable]), actividadAnterior: null, actividadNueva: null });
    }
  }
  // En casos activos, recortar los últimos seguimientos para que haya alertas vencidas (≈ como la base)
  if (caso.estado === 'EN TRÁMITE' || (caso.estado === 'FINALIZADO' && caso.actividadId === 'mutacion-radicada')) {
    const quitar = r() < 0.62 ? entre(1, 3) : 0;
    for (let q = 0; q < quitar; q++) {
      const lg = gestiones[gestiones.length - 1];
      if (!lg.actividadNueva && gestiones.length > 2) gestiones.pop();
    }
  }
  if (caso.estado === 'DESISTIDO') gestiones.push({ id: `g${gi++}`, fecha: `${x.fechaDes}T10:00`, usuarioId: caso.analistaId ?? 'u-coord', comentario: `Caso desistido. ${caso.motivoEstado}`, actividadAnterior: null, actividadNueva: null, estadoNuevo: 'DESISTIDO' });
  if (caso.estado === 'SUSPENDIDO') gestiones.push({ id: `g${gi++}`, fecha: `${sumarHabiles(ultimo.entrada, 1)}T10:00`, usuarioId: 'u-coord', comentario: `Caso suspendido. ${caso.motivoEstado}`, actividadAnterior: null, actividadNueva: null, estadoNuevo: 'SUSPENDIDO' });
  gestiones.sort((a, b) => a.fecha.localeCompare(b.fecha));
  caso.gestiones = gestiones.filter((g) => aDia(g.fecha) <= aDia(HOY));
  caso.gestionARealizar = gestionSugerida(caso.actividadId, pick);

  // Agenda de llamadas de ejemplo (contacto y escrituración): realizadas, no realizadas, de hoy y programadas.
  // Usa su propio sorteo (por código del caso) para no alterar el resto de los datos de ejemplo.
  let sem = [...(caso.prgs[0]?.prg ?? '') + caso.contratos.join('')].reduce((s, ch) => (Math.imul(s, 31) + ch.charCodeAt(0)) >>> 0, 7);
  const ra = () => { sem = (Math.imul(sem, 1103515245) + 12345) >>> 0; return (sem >>> 8) / 16777216; };
  const pa = <T,>(xs: T[]) => xs[Math.floor(ra() * xs.length)];
  const ea = (a: number, b: number) => a + Math.floor(ra() * (b - a + 1));
  if (caso.estado === 'EN TRÁMITE' && ['CONTACTO CON EL LOCATARIO', 'ESCRITURACIÓN'].includes(ACT[caso.actividadId].etapa) && ra() < 0.3) {
    const NOTAS = ['Está reuniendo los paz y salvos', 'Pide que lo llamen en la tarde', 'Viaja esta semana; regresa el lunes', 'Quiere revisar la minuta con su contador', 'Espera el certificado de tradición'];
    const tramo = caso.historial[caso.historial.length - 1].entrada;
    const pasada = sumarHabiles(tramo, ea(1, 4));
    if (aDia(pasada) < aDia(HOY)) caso.agenda = [{ fecha: pasada, franja: pa(['Mañana', 'Tarde']), nota: pa(NOTAS), porId: caso.analistaId ?? 'u-coord', registrada: tramo, origen: ra() < 0.3 ? 'PORTAL' : 'GPA', estado: 'REALIZADA', cerradaPor: caso.analistaId ?? 'u-coord', cerradaEl: pasada }];
    const k = ra();
    const fecha = k < 0.3 ? deDia(aDia(HOY) - ea(1, 4)) : k < 0.5 ? HOY : sumarHabiles(HOY, ea(1, 8));
    const ag = { fecha, franja: pa(['Mañana', 'Tarde', 'Cualquier hora']), nota: pa(NOTAS), porId: caso.analistaId ?? 'u-coord', registrada: deDia(Math.min(aDia(fecha), aDia(HOY)) - 3), origen: (ra() < 0.35 ? 'PORTAL' : 'GPA') as 'PORTAL' | 'GPA' };
    if (aDia(ag.registrada) >= aDia(tramo)) { caso.llamadaAgendada = ag; caso.agenda = [...(caso.agenda ?? []), { ...ag, estado: 'PENDIENTE' }]; }
  }

  // Documentos
  const docs: Documento[] = [];
  const addDoc = (tipo: string, estado: Documento['estado'], fecha: string, origen: 'GPA' | 'PORTAL' = 'GPA', obs?: string) =>
    docs.push({ id: `d${docs.length}`, tipo, nombreArchivo: `${tipo}.pdf`, tamanoKb: entre(120, 2400), origen, cargadoPor: origen === 'PORTAL' ? 'Locatario (portal)' : caso.analistaId ?? 'u-coord', fechaCarga: fecha, estado, observacion: obs, revisadoPor: estado === 'POR REVISAR' ? undefined : x.abogados[0]?.id, fechaRevision: estado === 'POR REVISAR' ? undefined : fecha });
  const obligatorios = CHECKLIST.filter((c) => c.obligatorio && c.etapa === 'CONTACTO CON EL LOCATARIO' && !c.soloTercero && c.carga.includes('LOCATARIO')).map((c) => c.id);
  if (caso.hitos.finValidacionDocs && caso.actividadId !== 'docs-incompletos') {
    for (const t of obligatorios) addDoc(t, 'REVISADO', caso.hitos.finValidacionDocs);
    if (caso.transferenciaTercero) addDoc('instruccion-irrevocable', 'REVISADO', caso.hitos.finValidacionDocs);
  } else if (caso.actividadId === 'docs-incompletos') {
    obligatorios.forEach((t, i) => addDoc(t, i === 4 ? 'FALTA' : i === 3 ? 'RECHAZADO' : 'REVISADO', ultimo.entrada, 'GPA', i === 3 ? 'Paz y salvo vencido; debe tener menos de 30 días.' : i === 4 ? 'No se recibió.' : undefined));
  } else if (caso.actividadId === 'validacion-documentos') {
    obligatorios.forEach((t) => addDoc(t, 'POR REVISAR', ultimo.entrada, r() < 0.4 ? 'PORTAL' : 'GPA'));
  } else if (caso.actividadId === 'contacto-ok' && r() < 0.35) {
    obligatorios.slice(0, entre(1, 3)).forEach((t) => addDoc(t, 'POR REVISAR', HOY, 'PORTAL'));
  }
  // Soportes de las demás etapas (repositorio documental): se cargan al llegar al hito correspondiente.
  if (caso.transferenciaTercero && caso.hitos.entregaListas) addDoc('respuesta-listas', 'REVISADO', caso.hitos.entregaListas);
  if (caso.hitos.finElaboracionMinuta) addDoc('minuta', 'REVISADO', caso.hitos.finElaboracionMinuta);
  if (caso.hitos.finVoboMinuta) addDoc('minuta-notaria', 'REVISADO', caso.hitos.finVoboMinuta);
  if (caso.hitos.finFirmaBanco) addDoc('escritura-firmada', 'REVISADO', caso.hitos.finFirmaBanco);
  if (caso.hitos.ingresoRegistro) addDoc('boleta-registro', 'REVISADO', caso.hitos.ingresoRegistro);
  if (caso.hitos.notifInadmision) addDoc('nota-devolutiva', 'REVISADO', caso.hitos.notifInadmision);
  if (caso.hitos.finRegistro) addDoc('escritura-registrada', caso.actividadId === 'recuperacion-ep' && r() < 0.5 ? 'POR REVISAR' : 'REVISADO', caso.hitos.finRegistro);
  if (caso.hitos.envioBuenRegistro) { addDoc('ctl', 'REVISADO', caso.hitos.envioBuenRegistro); addDoc('formato-buen-registro', 'REVISADO', caso.hitos.envioBuenRegistro); }
  if (caso.hitos.finMutacion) addDoc('mutacion-finalizada', 'REVISADO', caso.hitos.finMutacion);
  if (caso.estado === 'FINALIZADO' && caso.hitos.solicitudMutacion) addDoc('soporte-mutacion', 'REVISADO', caso.hitos.solicitudMutacion);
  caso.documentos = docs;
  return caso;
};

const gestionSugerida = (act: string, pick: <T>(a: T[]) => T): string => {
  const m: Record<string, string[]> = {
    'contacto-inicial': ['Descargar documentos de Mercurio y cargarlos al repositorio'], 'segundo-contacto': ['Localizar al cliente'], 'contacto-no-efectivo': ['Localizar al cliente'], ilocalizado: ['Pendiente respuesta del banco'],
    'contacto-ok': ['Pendiente envío de documentos del cliente', 'Pendiente información por parte del cliente'], 'escalado-banco': ['Pendiente respuesta del banco', 'Pendiente banco confirme continuidad del proceso'],
    'docs-incompletos': ['Pendiente envío de documentos del cliente'], 'validacion-documentos': ['Revisión de documentos'], 'listas-control': ['Pendiente respuesta del banco'],
    'elaboracion-minuta': ['Pendiente elaboración de minuta'], 'firma-locatario': ['Pendiente firma locatario', 'Pendiente levantamiento de medida y firma del locatario'], 'firma-apoderado': ['Pendiente firma banco'],
    'registro-ep': ['Pendiente registro EP'], 'pago-rentas': ['Pendiente registro EP'], 'buen-registro': ['Pendiente buen registro'],
    'pendiente-radicacion': ['Pendiente radicar mutación'], 'mutacion-radicada': ['Pendiente que salga registrada la mutación catastral'],
  };
  return pick(m[act] ?? ['Realizar seguimiento']);
};

export { GESTIONES_A_REALIZAR, COORDENADAS };

/**
 * Consultas al portal de ejemplo (para ver la tendencia en Control general → Portal del locatario): sorteo fijo por
 * caso, entre la asignación y hoy; algunas fallidas (contrato o documento que no coinciden).
 */
export const consultasDeEjemplo = (casos: Caso[], hoyIso: string) => {
  const out: { fecha: string; contrato: string; documento: string; estado: string; exito: boolean }[] = [];
  for (const c of casos) {
    let s = [...c.codigo].reduce((a, ch) => (Math.imul(a, 33) + ch.charCodeAt(0)) >>> 0, 11);
    const ra = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    if (ra() > 0.45) continue;
    const ini = aDia(c.fechaAsignacion), fin = aDia(c.hitos.solicitudMutacion ?? hoyIso);
    const n = 1 + Math.floor(ra() * 4);
    for (let i = 0; i < n; i++) {
      const d = ini + Math.floor(ra() * Math.max(1, fin - ini));
      if (d > aDia(hoyIso)) continue;
      const exito = ra() > 0.12;
      out.push({ fecha: `${deDia(d)}T${String(7 + Math.floor(ra() * 11)).padStart(2, '0')}:${String(Math.floor(ra() * 60)).padStart(2, '0')}`, contrato: exito ? c.contratos[0] ?? '' : `${c.contratos[0] ?? ''}`.slice(0, -1) + '0', documento: c.documento, estado: exito ? ACT[c.actividadId].etapa : 'No coincide', exito });
    }
  }
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha));
};

/* ------------------------------ Recorrido de demostración ------------------------------ */
const CAMINO_COMPLETO: [string, number][] = [['contacto-inicial', 2], ['contacto-ok', 4], ['validacion-documentos', 1], ['elaboracion-minuta', 2], ['seguimiento-entrega-minuta', 3], ['primer-vobo', 1], ['coordinacion-firmas', 1], ['firma-locatario', 4], ['segundo-vobo', 1], ['firma-apoderado', 3], ['legalizacion-notaria', 3], ['pago-rentas', 2], ['registro-ep', 7], ['recuperacion-ep', 1], ['buen-registro', 1], ['pendiente-radicacion', 3], ['mutacion-radicada', 44], ['mutacion-finalizada', 0]];
/** El camino normal hasta la actividad, donde lleva los días hábiles indicados. */
const hasta = (act: string, lleva: number): [string, number][] => { const i = CAMINO_COMPLETO.findIndex((x) => x[0] === act); return [...CAMINO_COMPLETO.slice(0, i), [act, lleva]]; };

interface ContratoRecorrido { contrato: string; prg: number; locatario: string; documento: string; municipio: string; camino: [string, number][]; /** Días hábiles de atraso del seguimiento; 0 vence hoy; negativo, al día. */ atraso: number; revisar: string; tercero?: boolean }

/** Guion fijo: 20 PRG en 17 contratos: 7 vencidos, 4 que vencen hoy, 3 próximos, 3 al día, 1 suspendido, 1 desistido y 1 finalizado, de contacto a la mutación finalizada. Todo es ficticio. El orden define el reparto de contacto (alterna). */
export const GUION_RECORRIDO: ContratoRecorrido[] = [
  { contrato: '900101', prg: 3, locatario: 'INVERSIONES ANDINA DEMO S.A.S.', documento: '9009001011', municipio: 'MEDELLÍN, ANT', camino: hasta('contacto-ok', 14), atraso: 4, revisar: 'Vencido. Prioridad: 3 PRG con 4 días de atraso. Va antes que 900105, que lleva 5 días pero tiene 1 PRG: están en la misma franja y manda el volumen.' },
  { contrato: '900102', prg: 1, locatario: 'COMERCIALIZADORA DEL VALLE DEMO LTDA.', documento: '9009001022', municipio: 'CALI, VAC', camino: [['contacto-inicial', 0]], atraso: 0, revisar: 'Vence hoy. Recién asignado, llamada inicial hoy. Prueba la tipificación «Locatario desiste del proceso».' },
  { contrato: '900103', prg: 1, locatario: 'INMOBILIARIA LOS ROBLES DEMO S.A.S.', documento: '9009001033', municipio: 'MEDELLÍN, ANT', camino: hasta('contacto-ok', 14), atraso: 0, revisar: 'Suspendido: sigue generando alertas y se mide cuánto tiempo pasa suspendido.' },
  { contrato: '900104', prg: 1, locatario: 'DISTRIBUIDORA ALTAMIRA DEMO S.A.S.', documento: '9009001044', municipio: 'BOGOTÁ, D.C., CUN', camino: [['contacto-inicial', 3], ['segundo-contacto', 10]], atraso: -4, revisar: 'Al día. Dos llamadas sin respuesta: la tercera lo pasa solo a Seguimiento de contacto no efectivo.' },
  { contrato: '900105', prg: 1, locatario: 'CONSTRUCTORA EL RETIRO DEMO S.A.S.', documento: '9009001055', municipio: 'MEDELLÍN, ANT', camino: [['contacto-inicial', 2], ['contacto-ok', 6], ['validacion-documentos', 1], ['docs-incompletos', 14]], atraso: 5, revisar: 'Vencido. Prioridad: 1 PRG con 5 días de atraso. Va después de 900101, que lleva menos días pero tiene 3 PRG, y antes de 900107, que tiene 1 PRG y menos días.' },
  { contrato: '900106', prg: 1, locatario: 'INDUSTRIAS TEQUENDAMA DEMO S.A.', documento: '9009001066', municipio: 'BOGOTÁ, D.C., CUN', camino: [['contacto-inicial', 3], ['segundo-contacto', 6], ['contacto-no-efectivo', 57]], atraso: 7, revisar: 'Vencido. Prioridad: 7 días de atraso, franja más vencida que 900101: va antes aunque tenga 1 PRG. ANS del banco vencido: más de 90 días calendario sin radicar.' },
  { contrato: '900107', prg: 1, locatario: 'TRANSPORTES GUAYACÁN DEMO S.A.S.', documento: '9009001077', municipio: 'BARRANQUILLA, ATL', camino: [['contacto-inicial', 3], ['segundo-contacto', 5], ['contacto-no-efectivo', 8], ['ilocalizado', 12]], atraso: 4, revisar: 'Vencido. Locatario ilocalizado, con su tipificación manual. Prioridad: mismo atraso que 900101, pero 1 PRG: va después.' },
  { contrato: '900108', prg: 1, locatario: 'SOLUCIONES ORIÓN DEMO S.A.S.', documento: '9009001088', municipio: 'BUCARAMANGA, SAN', camino: hasta('validacion-documentos', 2), atraso: -1, tercero: true, revisar: 'Próximo a vencer. Documentos por revisar (abogada). Al aprobarlos pasa a listas de control: es transferencia a tercero.' },
  { contrato: '900109', prg: 1, locatario: 'LABORATORIOS PRISMA DEMO S.A.S.', documento: '9009001099', municipio: 'PEREIRA, RIS', camino: hasta('contacto-ok', 8), atraso: -3, revisar: 'Próximo a vencer. Locatario desiste: en Escalado al banco, con el aviso a Marbel y Michael en la trazabilidad. Coordinación registra lo que responda el banco.' },
  { contrato: '900110', prg: 2, locatario: 'GRUPO CORDILLERA DEMO S.A.S.', documento: '9009001100', municipio: 'BOGOTÁ, D.C., CUN', camino: hasta('elaboracion-minuta', 3), atraso: 0, revisar: 'Vence hoy. Escrituración: minuta de un contrato con 2 PRG, se gestionan juntos.' },
  { contrato: '900111', prg: 1, locatario: 'ANDRÉS DEMO PINEDA', documento: '1020900111', municipio: 'CALI, VAC', camino: [['contacto-inicial', 2], ['contacto-ok', 15], ['validacion-documentos', 1], ['elaboracion-minuta', 3], ['seguimiento-entrega-minuta', 10], ['primer-vobo', 1], ['coordinacion-firmas', 2], ['firma-locatario', 20]], atraso: -4, revisar: 'Seguimiento al día, pero el ANS del banco en riesgo (desde 75 días): son dos medidas distintas.' },
  { contrato: '900112', prg: 1, locatario: 'LOGÍSTICA SINÚ DEMO S.A.S.', documento: '9009001122', municipio: 'CARTAGENA DE INDIAS, BOL', camino: hasta('registro-ep', 6), atraso: -3, revisar: 'Próximo a vencer. Seguimiento del registro de la escritura.' },
  { contrato: '900114', prg: 1, locatario: 'ALIMENTOS CALIMA DEMO S.A.S.', documento: '9009001144', municipio: 'ARMENIA, QUI', camino: hasta('buen-registro', 2), atraso: 0, revisar: 'Vence hoy. Calificación del CTL y buen registro.' },
  { contrato: '900115', prg: 1, locatario: 'FERRETERÍA EL NOGAL DEMO S.A.S.', documento: '9009001155', municipio: 'BUCARAMANGA, SAN', camino: hasta('pendiente-radicacion', 7), atraso: 2, revisar: 'Vencido. Mutación por radicar: ANS de radicación vencido (7 de 5 días hábiles). Aquí todavía corre el ANS del banco.' },
  { contrato: '900116', prg: 1, locatario: 'CONSULTORES AURORA DEMO S.A.S.', documento: '9009001166', municipio: 'SANTA MARTA, MAG', camino: hasta('mutacion-radicada', 44), atraso: -15, revisar: 'Al día. Radicada: el ANS del banco ya cerró. Mira la columna «Días en mutación» y la ficha: días con catastro, aparte.' },
  { contrato: '900118', prg: 1, locatario: 'TEXTILES MAGDALENA DEMO S.A.S.', documento: '9009001188', municipio: 'CALI, VAC', camino: hasta('contacto-ok', 8), atraso: 0, revisar: 'Desistido: el locatario desistió y el banco lo confirmó. Mira la trazabilidad completa.' },
  { contrato: '900117', prg: 1, locatario: 'IMPORTADORA TAYRONA DEMO S.A.S.', documento: '9009001177', municipio: 'MEDELLÍN, ANT', camino: [...hasta('mutacion-radicada', 55).slice(0, -1), ['mutacion-radicada', 55], ['mutacion-finalizada', 0]], atraso: 0, revisar: 'Fin del proceso: mutación finalizada. Mira el portal completo.' },
];

/** Día hábil N días hábiles antes de la fecha. */
const habilesAntes = (iso: string, n: number) => { let d = aDia(iso); let k = n; while (k > 0) { d--; if (esHabil(deDia(d))) k--; } return deDia(d); };

/**
 * Los 20 casos del recorrido. No usa sorteos para lo que se quiere mostrar: la actividad, el atraso y los PRG salen del guion,
 * relativos a hoy, y el desistimiento pasa por el motor real, con su aviso al banco.
 */
export const generarRecorrido = (usuarios: Usuario[], o: Opciones = {}): { casos: Caso[]; tabla: TablaAsignaciones } => {
  const HOY = o.hoy ?? hoyFn();
  const r = rng(20261103);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const entre = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  const abogados = usuarios.filter((u) => u.grupo === 'JURIDICO');
  const ref = { t: tablaVacia() };
  const carga: Record<string, number> = {};
  const usados = new Set<string>();
  let casos: Caso[] = [];
  GUION_RECORRIDO.forEach((g, ig) => {
    const total = g.camino.reduce((s, x) => s + x[1], 0);
    const fa = habilesAntes(HOY, total);
    const historial: Tramo[] = [];
    let d = fa;
    g.camino.forEach(([act, dur], i) => {
      const ultimo = i === g.camino.length - 1;
      historial.push({ actividadId: act, responsable: ACT[act].responsable, analistaId: null, entrada: d, salida: ultimo && act !== 'mutacion-finalizada' ? null : ultimo ? d : sumarHabiles(d, dur) });
      if (!ultimo) d = sumarHabiles(d, dur);
    });
    const slug = g.locatario.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]+/g, '').slice(0, 14);
    const contactos: Caso['contactos'] = [{ nombre: `${NOMBRES[ig % NOMBRES.length]} ${APELLIDOS[ig % APELLIDOS.length]}`, correo: `contacto@${slug}.ejemplo.co`, telefono: `300 000 ${String(1000 + ig)}` }, ...(g.prg > 1 ? [{ nombre: `${NOMBRES[(ig + 5) % NOMBRES.length]} ${APELLIDOS[(ig + 7) % APELLIDOS.length]}`, correo: `gerencia@${slug}.ejemplo.co`, telefono: `301 000 ${String(2000 + ig)}` }] : [])];
    const comerciales = [COMERCIALES[ig % COMERCIALES.length].id, ...(g.prg > 1 ? [COMERCIALES[(ig + 1) % COMERCIALES.length].id] : [])];
    for (let k = 0; k < g.prg; k++) {
      const c = construirCaso({ fa, contratos: [g.contrato], comp: { nombre: g.locatario, doc: g.documento, tipo: g.documento.startsWith('9') ? 'NIT' : 'CC' }, municipio: g.municipio, regional: regionalDe(g.municipio), contactos, comerciales, tercero: !!g.tercero, historial: historial.map((t) => ({ ...t })), usuarios, abogados, r, pick, entre, HOY, usados, prgIndex: k, carga, ref });
      c.prgs = c.prgs.slice(0, 1);
      c.mercurioRevisionCompleta = true;
      casos.push(c);
    }
  });
  casos.forEach((c, i) => { c.codigo = `COD${i + 1}`; });
  correosAutomaticos(casos, usuarios);
  // Lo que el sorteo deja suelto (agenda, seguimientos, estados) se deja como lo pide el guion.
  casos = casos.map((c) => {
    const g = GUION_RECORRIDO.find((x) => x.contrato === c.contratos[0])!;
    const tramo = c.historial[c.historial.length - 1];
    c.llamadaAgendada = null; c.agenda = undefined; c.proximaGestionBizagi = null;
    if (c.actividadId !== 'mutacion-radicada' && c.actividadId !== 'mutacion-finalizada') c.estado = 'EN TRÁMITE';
    c.motivoEstado = undefined;
    c.gestiones = c.gestiones.filter((x) => !(x.fecha.slice(0, 10) > tramo.entrada && !x.actividadNueva && !x.notificacion && !x.creacion));
    const n = ACT[c.actividadId].seguimiento;
    if (n != null && c.actividadId !== 'segundo-contacto') {
      const ultima = habilesAntes(HOY, Math.max(0, n + g.atraso));
      if (aDia(ultima) > aDia(tramo.entrada)) c.gestiones.push({ id: `${c.codigo}-seg`, fecha: `${ultima}T09:00`, usuarioId: c.analistaId ?? 'u-coord', comentario: pick(SEGUIMIENTO[tramo.responsable]), actividadAnterior: null, actividadNueva: null });
    }
    if (c.actividadId === 'contacto-inicial') { const ag = { fecha: HOY, franja: 'Mañana', nota: 'Llamada inicial', porId: c.analistaId ?? 'u-coord', registrada: HOY, origen: 'GPA' as const, tipo: 'PRIMER_CONTACTO' as const }; c.llamadaAgendada = ag; c.agenda = [{ ...ag, estado: 'PENDIENTE' }]; }
    if (c.actividadId === 'segundo-contacto') {
      [1, 0].forEach((mas, i) => c.gestiones.push({ id: `${c.codigo}-ll${i}`, fecha: `${habilesAntes(HOY, (n ?? 0) + g.atraso + mas)}T10:0${i}`, usuarioId: c.analistaId ?? 'u-coord', comentario: `Se llamó al locatario y no contestó (intento ${i + 1}).`, actividadAnterior: null, actividadNueva: null, contacto: { resultado: 'NO_CONTESTA', intento: i + 1, franja: 'Mañana' } }));
    }
    if (c.actividadId === 'ilocalizado') { const e = [...c.gestiones].reverse().find((x) => x.actividadNueva === 'ilocalizado'); if (e) { e.tipificacion = { tipo: 'ILOCALIZADO', detalle: 'Teléfono inválido o fuera de servicio' }; e.comentario = 'Pasa a Locatario ilocalizado: Teléfono inválido o fuera de servicio.'; } }
    if (c.actividadId === 'docs-incompletos') c.docsIncompletos = c.documentos.filter((x) => x.estado === 'FALTA' || x.estado === 'RECHAZADO').map((x) => x.tipo);
    c.gestiones.sort((a, b) => a.fecha.localeCompare(b.fecha));
    if (g.contrato === '900103') return registrarGestion(c, { comentario: 'Se suspende el caso a solicitud del banco.', fechaReal: habilesAntes(HOY, 3), nuevoEstado: 'SUSPENDIDO', motivo: 'A solicitud del banco' }, 'u-coord', usuarios, { hoyIso: HOY, fechaHora: `${HOY}T08:00`, tabla: ref.t });
    if (g.contrato === '900118') {
      const escalado = registrarGestion(c, { comentario: 'Se llamó al locatario: informa que desiste del proceso. Escalado al banco. Motivo: Locatario desiste del proceso.', fechaReal: habilesAntes(HOY, 4), contacto: { resultado: 'DESISTE_PROCESO', intento: 1, franja: 'Mañana' }, nuevaActividadId: 'escalado-banco', escalamiento: { motivo: 'DESISTE_PROCESO' }, clasificacionAuto: true }, c.analistaId ?? 'u-coord', usuarios, { hoyIso: HOY, fechaHora: `${HOY}T08:00`, tabla: ref.t });
      return registrarGestion(escalado, { comentario: 'El banco confirmó el desistimiento.', fechaReal: habilesAntes(HOY, 2), nuevoEstado: 'DESISTIDO', motivo: 'El banco confirmó el desistimiento' }, 'u-coord', usuarios, { hoyIso: HOY, fechaHora: `${HOY}T08:30`, tabla: ref.t });
    }
    if (g.contrato === '900109') return registrarGestion(c, { comentario: 'Se llamó al locatario: informa que desiste del proceso. Escalado al banco. Motivo: Locatario desiste del proceso.', fechaReal: habilesAntes(HOY, 2), contacto: { resultado: 'DESISTE_PROCESO', intento: 1, franja: 'Mañana' }, nuevaActividadId: 'escalado-banco', escalamiento: { motivo: 'DESISTE_PROCESO' }, clasificacionAuto: true }, c.analistaId ?? 'u-coord', usuarios, { hoyIso: HOY, fechaHora: `${HOY}T08:00`, tabla: ref.t });
    return c;
  });
  return { casos, tabla: ref.t };
};

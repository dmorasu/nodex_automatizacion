/**
 * CARGUE INICIAL (migración) de la base Excel «OP-F-INM 08 … DIA A DÍA CANCELADOS», hoja «ASIGNACIÓN DIARIA CANCELADOS».
 * Se carga TAL COMO ESTÁ: las fechas reales de la base se conservan (no se usa la fecha del cargue), así los
 * indicadores (ANS, 90 días, tiempos por actor, evolución semanal) dan lo mismo que la base.
 *
 *  - Cada fila = un caso (código, PRG, contrato, locatario, inmueble, estado, actividad, analista…).
 *  - Las columnas de fechas = hitos; con ellas se reconstruye el recorrido (tramos) ordenado por fecha.
 *  - La columna TRAZABILIDAD (AN) se separa por fechas «dd/mm/aaaa …» y queda como gestiones con su fecha real,
 *    marcadas como origen MIGRACION (no cuentan como productividad del día del cargue).
 *  - La columna DG «CRUCE BASE DISTRIBUCIÓN» (y la C «ANALISTA») alimentan la tabla de asignación por contrato como
 *    DISTRIBUCIÓN ANTERIOR (Marisol Correa → Sarita Vásquez).
 *  - Cada fila se valida: errores (no se carga) y avisos (se carga, pero conviene revisarla).
 *  - Las fechas que no cuadran se cargan como vienen y quedan por aprobar en coordinación (coherencia-fechas.ts).
 * Funciona igual en el navegador (versión de pruebas) y en el servidor (producción, endpoint de migración).
 */
import { FLUJOS_ASIGNACION } from '../dominio/actividades';
import type { FlujoAsignacion } from '../dominio/tipos';
import JSZip from 'jszip';
import { ACT, ACTIVIDADES, EQUIVALENTE_RETIRADA } from '../dominio/actividades';
import { REGLA_REPARTO, esElegible, normContrato, siguientePosicion, tablaVacia, type TablaAsignaciones } from '../dominio/asignacion';
import { analistaPara, cargaPorUsuario } from '../dominio/motor';
import type { Caso, Estado, Gestion, Hito, Tramo, Usuario } from '../dominio/tipos';
import { APODERADOS, COMERCIALES, MUNICIPIOS, NOTARIAS, etiquetaMunicipio, regionalDe } from './catalogos';
import { recorridoDesdeHitos, revisarFechas } from './coherencia-fechas';

export const HOJA_BASE = 'ASIGNACIÓN DIARIA CANCELADOS';

/* ------------------------------- Lectura del .xlsx (sin DOM) ------------------------------- */
const dec = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#10;/g, '\n').replace(/&amp;/g, '&');
export type FilaExcel = Record<string, string>; // columna (A, B, …, DG) → valor

export const hojasDelLibro = async (datos: ArrayBuffer | Uint8Array) => {
  const zip = await JSZip.loadAsync(datos);
  const wb = await zip.file('xl/workbook.xml')!.async('string');
  return [...wb.matchAll(/<sheet [^>]*name="([^"]+)"/g)].map((m) => dec(m[1]));
};

/** Lee una hoja por nombre. Devuelve las filas (con su número) como columna → texto. */
export const leerHojaPorNombre = async (datos: ArrayBuffer | Uint8Array, nombre: string): Promise<{ fila: number; c: FilaExcel }[]> => {
  const zip = await JSZip.loadAsync(datos);
  const wb = await zip.file('xl/workbook.xml')!.async('string');
  const rels = await zip.file('xl/_rels/workbook.xml.rels')!.async('string');
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
  const hojas = [...wb.matchAll(/<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)].map((m) => ({ nombre: dec(m[1]), rid: m[2] }));
  const h = hojas.find((x) => norm(x.nombre) === norm(nombre)) ?? hojas.find((x) => norm(x.nombre).includes(norm(nombre)));
  if (!h) throw new Error(`No se encontró la hoja «${nombre}». Hojas del archivo: ${hojas.map((x) => x.nombre).join(', ')}`);
  const target = (new RegExp(`<Relationship[^>]*Id="${h.rid}"[^>]*Target="([^"]+)"`).exec(rels) ?? new RegExp(`<Relationship[^>]*Target="([^"]+)"[^>]*Id="${h.rid}"`).exec(rels))![1];
  const xml = await zip.file('xl/' + target.replace(/^\/?xl\//, ''))!.async('string');
  const sstXml = await zip.file('xl/sharedStrings.xml')?.async('string');
  const ss = sstXml ? sstXml.split(/<si>|<si [^>]*>/).slice(1).map((x) => dec([...x.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((m) => m[1]).join(''))) : [];
  const out: { fila: number; c: FilaExcel }[] = [];
  for (const r of xml.split('<row ').slice(1)) {
    const fila = Number(/^[^>]*r="(\d+)"/.exec(r)?.[1] ?? 0);
    const c: FilaExcel = {};
    for (const m of r.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const t = /t="([^"]+)"/.exec(m[2])?.[1];
      const v = /<v>([^<]*)<\/v>/.exec(m[3] ?? '')?.[1] ?? /<t[^>]*>([^<]*)<\/t>/.exec(m[3] ?? '')?.[1] ?? '';
      const val = (t === 's' ? ss[Number(v)] ?? '' : dec(v)).trim();
      if (val) c[m[1]] = val;
    }
    out.push({ fila, c });
  }
  return out;
};

/* ------------------------------------ Conversión ------------------------------------ */
const sinTilde = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const serialAIso = (n: number) => new Date(Math.round((n - 25569) * 86400000)).toISOString().slice(0, 10);
/** Fecha de una celda: serial de Excel (45679) o texto dd/mm/aaaa o aaaa-mm-dd. Vacío o inválido → undefined. */
export const fechaCelda = (v?: string): string | undefined => {
  if (!v) return undefined;
  const t = v.trim();
  if (/^\d{4,5}(\.\d+)?$/.test(t)) { const n = Number(t); return n > 30000 && n < 60000 ? serialAIso(n) : undefined; }
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return undefined;
};

/** Columna de fecha de la base → hito de la plataforma. */
export const COLUMNAS_HITO: [string, Hito, string][] = [
  ['AT', 'notificacionInicial', 'Fecha notificación inicial'], ['AU', 'contactoEfectivo', 'Fecha contacto efectivo'], ['AV', 'segundaNotificacion', 'Fecha segunda notificación'],
  ['AX', 'notifBancoContactabilidad', 'Notificación al banco contactabilidad'], ['AY', 'finEntregaDocs', 'Fin entrega documentos'], ['AZ', 'finValidacionDocs', 'Fin validación documentos'],
  ['BA', 'notifBancoTransferencia', 'Notificación banco listas de control'], ['BB', 'entregaListas', 'Entrega listas de control'], ['BC', 'finElaboracionMinuta', 'Fin elaboración minuta'],
  ['BD', 'envioMinutaNotaria', 'Envío minuta a notaría'], ['BE', 'finEntregaMinutaNotaria', 'Entrega minuta por notaría'], ['BF', 'finVoboMinuta', 'Visto bueno minuta'],
  ['BG', 'finFirmaLocatario', 'Firma locatario'], ['BH', 'finFirmaBanco', 'Firma banco'], ['BI', 'finProtocolizacion', 'Protocolización'], ['BJ', 'ingresoRegistro', 'Ingreso a registro'],
  ['BM', 'notifInadmision', 'Inadmisión de registro'], ['BN', 'finSubsanacion', 'Subsanación'], ['BO', 'finRegistro', 'Fin registro'], ['BP', 'notifClienteRegistro', 'Notificación cliente'],
  ['BT', 'envioBuenRegistro', 'Buen registro'], ['BU', 'solicitudMutacion', 'Radicación mutación'], ['BV', 'finMutacion', 'Mutación finalizada'],
];

const ACT_POR_NOMBRE = new Map(ACTIVIDADES.map((a) => [sinTilde(a.nombre), a.id]));
// Variantes de nombre que aparecen en la base
for (const [k, v] of [['SEGUNDOCONTACTO', 'segundo-contacto'], ['LOCATARIOILOCALIZADO', 'ilocalizado'], ['VALIDACION DE DOCUMENTOS', 'validacion-documentos'], ['ESCALADO A BANCO - ETAPA DOCS', 'escalado-banco'], ['ESCALADO AL BANCO', 'escalado-banco']] as const) ACT_POR_NOMBRE.set(k, v);
// Primero los nombres originales (la base los trae así) y luego los que la coordinación haya cambiado o agregado.
export const actividadDeNombre = (nombre?: string) => (nombre ? ACT_POR_NOMBRE.get(sinTilde(nombre)) ?? ACT_POR_NOMBRE.get(sinTilde(nombre).replace(/ /g, '')) ?? ACTIVIDADES.find((a) => sinTilde(a.nombre) === sinTilde(nombre))?.id : undefined);

const ESTADOS: Estado[] = ['EN TRÁMITE', 'SUSPENDIDO', 'FINALIZADO', 'DESISTIDO'];
const estadoDe = (v?: string): Estado | undefined => ESTADOS.find((e) => sinTilde(e) === sinTilde(v ?? ''));

/** Analista por nombre (Marisol Correa → Sarita Vásquez, como indicó Torre de Control). */
export const analistaDeNombre = (nombre: string | undefined, usuarios: Usuario[]): string | null => {
  if (!nombre) return null;
  const n = sinTilde(nombre);
  if (n.includes('MARISOL')) return usuarios.find((u) => sinTilde(u.nombre).includes('SARITA'))?.id ?? null;
  if (n.startsWith('JURIDICO')) return null;
  const palabras = n.split(' ').filter((p) => p.length > 2);
  return usuarios.find((u) => palabras.length >= 2 ? palabras.slice(0, 2).every((p) => sinTilde(u.nombre).includes(p)) : sinTilde(u.nombre).includes(palabras[0] ?? '§'))?.id ?? null;
};

const buscarMunicipio = (txt?: string) => {
  if (!txt) return '';
  const t = sinTilde(txt).replace(/[^A-Z ,.]/g, '');
  const m = MUNICIPIOS.find((x) => sinTilde(etiquetaMunicipio(x)) === t) ?? MUNICIPIOS.find((x) => sinTilde(x.m) === t.split(',')[0].trim());
  return m ? etiquetaMunicipio(m) : '';
};

/** Trazabilidad «dd/mm/aaaa texto // dd/mm/aaaa texto…» → lista de gestiones con su fecha. */
export const partirTrazabilidad = (txt?: string): { fecha: string; texto: string }[] => {
  if (!txt) return [];
  const re = /(\d{1,2})\/(\d{1,2})\/(\d{4})/g;
  const marcas = [...txt.matchAll(re)];
  const out: { fecha: string; texto: string }[] = [];
  marcas.forEach((m, i) => {
    const fin = i + 1 < marcas.length ? marcas[i + 1].index! : txt.length;
    const texto = txt.slice(m.index! + m[0].length, fin).replace(/^[\s,.:;-]+|[\s/]+$/g, '').trim();
    const d = Number(m[1]), mes = Number(m[2]);
    if (!texto || d < 1 || d > 31 || mes < 1 || mes > 12) return;
    out.push({ fecha: `${m[3]}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`, texto });
  });
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha));
};

export interface FilaMigrada { fila: number; codigo: string; caso: Caso | null; errores: string[]; avisos: string[]; analistaPrevio: string | null }
export interface ResultadoMigracion { filas: FilaMigrada[]; casos: Caso[]; tabla: TablaAsignaciones; comercialesNuevos: { id: string; nombre: string; correo: string }[]; /** Personas de la base que no eran usuarios: se crean para que cada caso quede con quien lo gestiona hoy. */ usuariosNuevos: Usuario[] }

/** Convierte las filas de la hoja en casos de la plataforma, validando cada una. */
export const migrarFilas = (filas: { fila: number; c: FilaExcel }[], usuariosIn: Usuario[], hoyIso: string, flujoDefecto: FlujoAsignacion = FLUJOS_ASIGNACION[0]): ResultadoMigracion => {
  // Si la hoja trae la columna «Flujo Asignación» manda esa; si no, toda la hoja queda con el flujo elegido al cargar.
  const colFlujo = filas.flatMap((f) => Object.entries(f.c)).find(([, v]) => sinTilde(v) === 'FLUJO ASIGNACION')?.[0];
  const nombresHito = Object.fromEntries(COLUMNAS_HITO.map(([col, h, t]) => [h, `${t} (columna ${col})`])) as Partial<Record<Hito, string>>;
  // La base se carga tal como está: cada caso queda con la persona que lo gestiona hoy. Si no es usuario, se crea.
  const usuariosNuevos: Usuario[] = [];
  let usuarios = usuariosIn;
  const personaDe = (nombre: string | undefined, actividadId: string): string | null => {
    const id = analistaDeNombre(nombre, usuarios);
    if (id || !nombre?.trim() || sinTilde(nombre).startsWith('JURIDICO')) return id;
    const limpio = nombre.trim().toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase()).replace(/\*+$/, '');
    const nuevo: Usuario = { id: `u-mig-${usuariosNuevos.length + 1}`, nombre: limpio, correo: '', rol: 'ANALISTA', grupo: ACT[actividadId].grupo ?? undefined, cargo: 'Analista (desde la base)', activo: true };
    usuariosNuevos.push(nuevo); usuarios = [...usuarios, nuevo];
    return nuevo.id;
  };
  // Encabezados: la fila que tiene «CÓDIGO» en A.
  const iCab = filas.findIndex((f) => sinTilde(f.c.A ?? '') === 'CODIGO');
  const datos = (iCab >= 0 ? filas.slice(iCab + 1) : filas).filter((f) => f.c.A && /^COD/i.test(f.c.A));
  const comNuevos = new Map<string, { id: string; nombre: string; correo: string }>();
  const usados = new Set<string>();
  const salida: FilaMigrada[] = [];
  for (const { fila, c } of datos) {
    const errores: string[] = [], avisos: string[] = [];
    const codigo = c.A.trim().toUpperCase();
    if (usados.has(codigo)) { salida.push({ fila, codigo, caso: null, errores: ['Código repetido en la base.'], avisos, analistaPrevio: null }); continue; }
    usados.add(codigo);
    const fa = fechaCelda(c.B);
    if (!fa) errores.push('Sin fecha de asignación válida (columna B).');
    const estado = estadoDe(c.AE) ?? (c.AG ? 'EN TRÁMITE' : undefined);
    if (!estadoDe(c.AE)) avisos.push(`Estado «${c.AE ?? 'vacío'}» no reconocido: se toma EN TRÁMITE.`);
    let actividadId = actividadDeNombre(c.AG);
    if (actividadId && EQUIVALENTE_RETIRADA[actividadId]) { avisos.push(`Actividad «${c.AG}» retirada del proceso: el caso pasa a ${ACT[EQUIVALENTE_RETIRADA[actividadId]].nombre}.`); actividadId = EQUIVALENTE_RETIRADA[actividadId]; }
    if (!actividadId && estado === 'FINALIZADO') actividadId = fechaCelda(c.BV) ? 'mutacion-finalizada' : 'mutacion-radicada';
    if (!actividadId) errores.push(`Actividad «${c.AG ?? 'vacía'}» no existe en el catálogo (columna AG).`);
    const contratos = (c.G ?? '').split(/[-–;,/ ]+/).map(normContrato).filter(Boolean).slice(0, 5);
    if (!contratos.length) avisos.push('Contrato sin número: la asignación se hará manual.');
    const hitos: Caso['hitos'] = {};
    for (const [col, h] of COLUMNAS_HITO) { const f = fechaCelda(c[col]); if (f) { if (f > hoyIso) avisos.push(`${h} con fecha futura (${f}); se omite.`); else hitos[h] = f; } }
    const flujoTxt = colFlujo ? c[colFlujo] : '';
    const flujo = flujoTxt ? FLUJOS_ASIGNACION.find((x) => sinTilde(x) === sinTilde(flujoTxt)) : flujoDefecto;
    if (!flujo) errores.push(`Flujo Asignación «${flujoTxt}» no es válido.`);
    if (errores.length || !fa || !actividadId || !estado) { salida.push({ fila, codigo, caso: null, errores, avisos, analistaPrevio: null }); continue; }

    // Recorrido: entradas a actividades ordenadas por fecha, hasta la actividad actual.
    const secuencia = recorridoDesdeHitos(fa, hitos, actividadId);
    const analista = personaDe(c.C, actividadId);
    const previo = analistaDeNombre(c.DG, usuarios) ?? analista;
    if (analista && usuariosNuevos.some((u) => u.id === analista)) avisos.push(`«${c.C}» no era usuario de la plataforma: se crea para que el caso siga con quien lo gestiona (completa su correo en Configuración).`);
    const historial: Tramo[] = secuencia.map((e, i) => ({
      actividadId: e.a, responsable: ACT[e.a].responsable, entrada: e.f, salida: secuencia[i + 1]?.f ?? null, fechaBizagi: e.f,
      analistaId: i === secuencia.length - 1 ? analista : ACT[e.a].grupo === 'CONTACTO' ? previo : null,
    }));
    if (actividadId === 'mutacion-finalizada') historial[historial.length - 1].salida = historial[historial.length - 1].entrada;

    // Trazabilidad → gestiones con su fecha real (origen MIGRACION).
    const gestiones: Gestion[] = [{ id: `${codigo}-m0`, fecha: `${fa}T08:00`, fechaReal: fa, usuarioId: 'migracion', comentario: 'Caso migrado desde la base Excel OP-F-INM 08 (cargue inicial).', actividadAnterior: null, actividadNueva: 'contacto-inicial', origen: 'SISTEMA' }];
    const trazabilidad = partirTrazabilidad(c.AN);
    trazabilidad.forEach((g, i) => { if (g.fecha <= hoyIso) gestiones.push({ id: `${codigo}-m${i + 1}`, fecha: `${g.fecha}T12:00`, fechaReal: g.fecha, usuarioId: 'migracion', comentario: g.texto, actividadAnterior: null, actividadNueva: null, origen: 'MIGRACION' }); });
    // Anotaciones con fecha futura: no se pierden. Se conservan con la fecha que traían escrita.
    const futuras = trazabilidad.filter((g) => g.fecha > hoyIso);
    futuras.forEach((g, i) => { const f = gestiones[gestiones.length - 1].fechaReal ?? fa; gestiones.push({ id: `${codigo}-mf${i}`, fecha: `${f}T12:30`, fechaReal: f, usuarioId: 'migracion', comentario: `[Fecha escrita en la base: ${g.fecha.split('-').reverse().join('-')}] ${g.texto}`, actividadAnterior: null, actividadNueva: null, origen: 'MIGRACION' }); });
    if (futuras.length) avisos.push(`${futuras.length} anotación(es) de trazabilidad con fecha futura: se conservan con la fecha escrita.`);
    const ultG = fechaCelda(c.AM);
    if (gestiones.length === 1 && ultG && ultG <= hoyIso) gestiones.push({ id: `${codigo}-mu`, fecha: `${ultG}T12:00`, fechaReal: ultG, usuarioId: 'migracion', comentario: 'Última gestión registrada en la base (sin detalle).', actividadAnterior: null, actividadNueva: null, origen: 'MIGRACION' });
    if (gestiones.length === 1) avisos.push('Sin trazabilidad con fechas en la columna AN.');

    // Comercial: por nombre o correo; si no está en el catálogo, se crea.
    const comNombre = (c.P ?? '').trim(), comCorreo = (c.Q ?? '').trim().toLowerCase();
    let comId = COMERCIALES.find((x) => (comCorreo && x.correo.toLowerCase() === comCorreo) || (comNombre && sinTilde(x.nombre.replace(' [ejemplo]', '')) === sinTilde(comNombre)))?.id;
    if (!comId && comNombre) { const k = comCorreo || sinTilde(comNombre); if (!comNuevos.has(k)) comNuevos.set(k, { id: `com-m${comNuevos.size + 1}`, nombre: comNombre, correo: comCorreo }); comId = comNuevos.get(k)!.id; }
    const notaria = c.Y ? NOTARIAS.find((n) => sinTilde(c.Y!).includes(sinTilde(n.nombre))) : undefined;
    const municipio = buscarMunicipio(c.T);
    if (c.T && !municipio) avisos.push(`Municipio «${c.T}» no está en el catálogo.`);
    const correos = (c.L ?? '').split(/[;,\s]+/).filter((x) => x.includes('@'));
    const prgs = [c.D, c.E].map((x) => x?.trim().toUpperCase()).filter((x, i, a): x is string => !!x && a.indexOf(x) === i).map((prg) => ({ prg, fecha: fa }));
    const caso: Caso = {
      codigo, clienteId: 'bancolombia', fechaAsignacion: fa, fechaCreacion: fa, prgs: prgs.length ? prgs : [{ prg: `SIN-PRG-${codigo}`, fecha: fa }],
      flujoAsignacion: flujo, tipoContrato: sinTilde(c.F ?? '') === 'AO' ? 'AO' : 'LF', contratos, locatario: (c.H ?? '').trim().toUpperCase(), tipoDocumento: sinTilde(c.J ?? '').includes('CC') ? 'CC' : 'NIT',
      documento: (c.K ?? '').replace(/\D/g, ''), municipioLocatario: buscarMunicipio(c.N),
      contactos: [{ nombre: (c.M ?? '').trim(), correo: correos[0] ?? '', telefono: (c.O ?? '').trim() }, ...correos.slice(1, 4).map((x) => ({ nombre: '', correo: x, telefono: '' }))],
      comerciales: comId ? [comId] : [], opcionCompra: Number((c.I ?? '').replace(/[^\d.]/g, '')) || 0, tipoInmueble: (c.R ?? '').trim() || 'Sin dato', descripcionInmueble: '',
      matricula: (c.S ?? '').trim().toUpperCase(), municipio, regional: (c.U ?? '').trim().toUpperCase() || regionalDe(municipio),
      transferenciaTercero: c.V ? sinTilde(c.V).startsWith('S') : null, adquiriente: c.W?.trim(), estado, motivoEstado: estado === 'DESISTIDO' || estado === 'SUSPENDIDO' ? 'Según la base (ver trazabilidad).' : undefined,
      actividadId, analistaId: analista, hitos, historial, gestiones, documentos: [],
      escritura: {
        notariaId: notaria?.id, notariaNombre: c.Y?.trim(), notariaCorreo: c.AB?.trim(), notariaTelefonos: c.AC?.trim(), notariaDireccion: notaria?.direccion, protocolista: c.AD?.trim(),
        apoderadoId: c.X ? APODERADOS.find((a) => sinTilde(c.X!).includes(sinTilde(a.nombre).split(' ').slice(0, 2).join(' ')))?.id : undefined,
        numeroEscritura: c.Z?.replace(/\D/g, ''), fechaEscritura: fechaCelda(c.AA), orip: c.BL?.trim(), turno: c.BK?.trim(), tipoCorreccion: c.BQ?.trim(),
        radicacionCorreccion: fechaCelda(c.BR), finCorreccion: fechaCelda(c.BS), soporteMutacion: c.BX ? sinTilde(c.BX).startsWith('S') : undefined,
      },
      gestionARealizar: c.AS?.trim(), proximaGestionBizagi: fechaCelda(c.AQ) ?? null,
      honorarios: Number((c.BZ ?? '').replace(/[^\d.]/g, '')) || undefined, facturado: c.CA ? sinTilde(c.CA).startsWith('S') : undefined,
      fechaFacturacion: fechaCelda(c.CB), numeroFactura: c.CC?.trim(), fechaCierre: fechaCelda(c.BW) ?? (actividadId === 'mutacion-finalizada' ? hitos.finMutacion : undefined),
    };
    if (!caso.contactos[0].telefono && !caso.contactos[0].correo) avisos.push('Sin teléfono ni correo de contacto.');
    caso.historialBase = historial.length;
    const dudas = revisarFechas(fa, hitos, trazabilidad.filter((g) => g.fecha <= hoyIso), hoyIso, nombresHito, estado === 'DESISTIDO' ? caso.fechaCierre : undefined);
    if (dudas.length) { caso.revisionFechas = dudas; avisos.push(`${dudas.length} fecha(s) por aprobar en coordinación.`); }
    salida.push({ fila, codigo, caso, errores, avisos, analistaPrevio: previo });
  }

  // Tabla de asignación por contrato: la DISTRIBUCIÓN ANTERIOR (columna DG o C) de los casos de la regla.
  const tabla = tablaVacia();
  const ordenados = salida.filter((f) => f.caso).sort((a, b) => a.caso!.fechaAsignacion.localeCompare(b.caso!.fechaAsignacion) || a.fila - b.fila);
  for (const f of ordenados) {
    const k = f.caso!.contratos[0];
    if (!k || tabla.actual.has(k)) continue;
    const analista = f.analistaPrevio ?? (esElegible(f.caso!.estado, f.caso!.actividadId) ? f.caso!.analistaId : null);
    if (!analista || !usuarios.some((u) => u.id === analista && u.grupo === 'CONTACTO')) continue;
    const r = { contrato: k, analistaId: analista, origen: 'HISTORICO' as const, regla: `Base Excel (cruce base distribución) · corte ${REGLA_REPARTO.corteHistorico.split('-').reverse().join('-')}`, fecha: f.caso!.fechaAsignacion, usuarioId: 'migracion', posicion: siguientePosicion(tabla) };
    tabla.posiciones.set(k, r.posicion); tabla.actual.set(k, r); tabla.historial.push(r);
    for (const k2 of f.caso!.contratos.slice(1)) if (!tabla.actual.has(k2)) { tabla.posiciones.set(k2, r.posicion); const r2 = { ...r, contrato: k2, regla: `Mismo caso que el contrato ${k}` }; tabla.actual.set(k2, r2); tabla.historial.push(r2); }
  }
  // Los casos de contacto quedan con la analista de su contrato (una sola por contrato).
  for (const f of salida) {
    const cs = f.caso; if (!cs || !esElegible(cs.estado, cs.actividadId)) continue;
    const a = tabla.actual.get(cs.contratos[0])?.analistaId;
    if (a && a !== cs.analistaId) { f.avisos.push(`Analista ajustada a la del contrato (${usuarios.find((u) => u.id === a)?.nombre}).`); cs.analistaId = a; cs.historial[cs.historial.length - 1].analistaId = a; }
  }
  // Casos activos sin analista (p. ej. «Jurídico» en la base): se asignan con la regla de la plataforma (carga del equipo).
  const casos = salida.filter((f) => f.caso).map((f) => f.caso!);
  const carga = cargaPorUsuario(casos);
  for (const f of salida) {
    const cs = f.caso; if (!cs || cs.analistaId || !(cs.estado === 'EN TRÁMITE' || cs.estado === 'SUSPENDIDO') || !ACT[cs.actividadId].grupo) continue;
    const a = analistaPara(cs, cs.actividadId, usuarios, carga, tabla);
    if (a) { cs.analistaId = a; cs.historial[cs.historial.length - 1].analistaId = a; carga[a] = (carga[a] ?? 0) + 1; f.avisos.push(`Sin analista en la base: se asigna a ${usuarios.find((u) => u.id === a)?.nombre} por carga.`); }
  }
  return { filas: salida, casos, tabla, comercialesNuevos: [...comNuevos.values()], usuariosNuevos };
};

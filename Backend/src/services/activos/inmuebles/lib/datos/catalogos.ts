import type { Comercial, Usuario } from '../dominio/tipos';
import { TIPOS_DOCUMENTO, TIPO_DOC } from '../dominio/documentos';
import municipiosJson from './catalogos/municipios.json';
import notariasJson from './catalogos/notarias.json';
import verbatimJson from './catalogos/tb_verbatim.json';
import faqJson from './catalogos/tb_faq.json';
import comercialesJson from './catalogos/comerciales.json';

/**
 * Catálogos. En producción son tablas editables desde Configuración.
 * Fuente: hojas del Excel APP (municipios, notarías), columnas de la base OP-F-INM 08 (firma banco,
 * gestión a realizar, ORIP), Botón de Consulta (TB_VERBATIM, TB_FAQ). Lo marcado [EJEMPLO] es supuesto.
 */

export const CLIENTES = [{ id: 'bancolombia', nombre: 'Bancolombia', nit: '890903938-8' }];

export const REGIONALES = ['BOGOTÁ Y SABANA', 'ANTIOQUIA', 'CARIBE', 'CENTRO', 'SUR'] as const;

export interface Municipio { m: string; d: string; a: string; r: string }
export const MUNICIPIOS = municipiosJson as Municipio[];
export const etiquetaMunicipio = (x: Municipio) => `${x.m}, ${x.a}`;
const REG_X_MUN = new Map(MUNICIPIOS.map((x) => [etiquetaMunicipio(x), x.r]));
export const regionalDe = (municipio: string) => REG_X_MUN.get(municipio) ?? '';

/** Notarías: listado nacional de la SNR; las de la operación traen además dirección, horario y notario (LISTADO NOTARÍAS). */
export interface Notaria { id: string; nombre: string; municipio: string; departamento: string; telefonos: string; correo: string; regional: string; direccion?: string; horario?: string; notario?: string }
export const NOTARIAS = notariasJson as Notaria[];

export interface Verbatim {
  etapa: string; actividadId: string; responsable: string; gestionACargoDe: string; queSignifica: string;
  queOcurre: string; requiereAccion: boolean; accionCliente: string; proximaEtapa: string;
}
export const TB_VERBATIM = verbatimJson as Verbatim[];
export interface Faq { id: number; categoria: string; pregunta: string; respuesta: string }
export const TB_FAQ = faqJson as Faq[];

/** Usuarios. Analistas: Tabla de Asignaciones del Excel APP. Abogadas y coordinación: indicadas por Torre de Control (28/10/2026). Banco: [EJEMPLO]. Correos: [EJEMPLO]. */
export const USUARIOS: Usuario[] = [
  { id: 'u-coord', nombre: 'Andrea Paola Gonzales Nieves', correo: 'agonzales@ejemplo.gpa', rol: 'COORDINADOR', grupo: 'JURIDICO', cargo: 'Coordinadora operativa y abogada', activo: true },
  // Reparto por contrato: Sarita toma el 1.º, 3.º, 5.º… contrato que llega (antes Marisol Correa) y Valentina el 2.º, 4.º, 6.º…
  { id: 'u-sarita', nombre: 'Sarita Vásquez', correo: 'svasquez@ejemplo.gpa', rol: 'ANALISTA', grupo: 'CONTACTO', cargo: 'Analista de contacto', activo: true, ordenReparto: 1 },
  { id: 'u-valentina', nombre: 'Valentina Querubín', correo: 'vquerubin@ejemplo.gpa', rol: 'ANALISTA', grupo: 'CONTACTO', cargo: 'Analista de contacto', activo: true, ordenReparto: 2 },
  { id: 'u-erika', nombre: 'Erika Marcela', correo: 'emarcela@ejemplo.gpa', rol: 'ANALISTA', grupo: 'ESCRITURACION', cargo: 'Analista de escrituración y registro', activo: true },
  { id: 'u-alejandra', nombre: 'Alejandra Bustamante', correo: 'abustamante@ejemplo.gpa', rol: 'ANALISTA', grupo: 'CATASTRO', cargo: 'Analista de catastro', activo: true },
  { id: 'u-abogado1', nombre: 'Valentina Rúa Guerra', correo: 'vrua@ejemplo.gpa', rol: 'ABOGADO', grupo: 'JURIDICO', cargo: 'Abogada', activo: true },
  { id: 'u-banco', nombre: 'Equipo Finalizaciones Bancolombia', correo: 'finainmu@bancolombia.com.co', rol: 'BANCO', cargo: 'Finalizaciones Inmuebles · Bancolombia', activo: true },
];
export const USR = Object.fromEntries(USUARIOS.map((u) => [u.id, u])) as Record<string, Usuario>;

/** Nombre de cada equipo (grupo) como se muestra al entrar y en Configuración. */
export const EQUIPO_NOMBRE: Record<string, string> = {
  CONTACTO: 'Contacto con el locatario',
  ESCRITURACION: 'Escrituración y registro',
  JURIDICO: 'Jurídico',
  CATASTRO: 'Mutación catastral',
};

/** Meta mensual de casos con documentos recibidos por analista de contacto [supuesto: ajustar en Parámetros]. */
export let META_DOCS_MES = 20;
export const fijarMetaDocsMes = (n: number) => { META_DOCS_MES = n; };

/** Apoderados que firman por el banco: columna FIRMA BANCO de la base, depurada. */
export const APODERADOS = [
  'María Adelaida Vélez Cano', 'Bleik Alejandro Jiménez Valero', 'Angélica Henao', 'Dalia Yaneth Lasso Urbano', 'Martín Prieto',
  'Vera Lucía Ríos Julio', 'Javier Martínez', 'Sandra Milena Campos Vera', 'Carlos Merchán', 'Juan Gabriel Tapasco Mendoza',
  'Carlos Augusto Gómez Chica', 'Sharay Johana Cantillo', 'Elkin (apellido por confirmar)',
].map((nombre, i) => ({ id: `apo-${i + 1}`, nombre }));

/** Gestión a realizar: columna de la base, depurada (unas 60 variaciones → 18 opciones). */
export const GESTIONES_A_REALIZAR = [
  'Descargar documentos de Mercurio y cargarlos al repositorio',
  'Pendiente envío de documentos del cliente',
  'Pendiente información por parte del cliente',
  'Localizar al cliente',
  'Revisión de documentos',
  'Pendiente respuesta del banco',
  'Pendiente respuesta banco venta de derechos',
  'Pendiente banco confirme continuidad del proceso',
  'Pendiente elaboración de minuta',
  'Pendiente levantamiento de medida y firma del locatario',
  'Pendiente firma locatario',
  'Pendiente firma banco',
  'Pendiente registro EP',
  'Pendiente buen registro',
  'Pendiente radicar mutación',
  'Pendiente que salga registrada la mutación catastral',
  'Pendiente actualizar Bizagi',
  'Realizar seguimiento',
];

/** Repositorio documental: tipos de documento por etapa, quién carga, quién revisa y checklist (ver lib/dominio/documentos.ts). */
export const CHECKLIST = TIPOS_DOCUMENTO;
export const CHK = TIPO_DOC;

export const TIPOS_INMUEBLE = ['Apartamento', 'Oficina', 'Local', 'Bodega', 'Lote', 'Casa', 'Parqueadero', 'Garaje', 'Depósito', 'Cuarto útil'];

/** ORIP: valores de la columna ORIP de la base. */
export const ORIP = [
  'Bogotá Zona Centro', 'Bogotá Zona Norte', 'Bogotá Zona Sur', 'Medellín Zona Sur', 'Medellín Zona Norte', 'Barranquilla', 'Cali',
  'Cartagena', 'Bucaramanga', 'Pereira', 'Armenia', 'Manizales', 'Santa Marta', 'Ibagué', 'Cúcuta', 'Zipaquirá', 'Neiva',
  'Dosquebradas', 'Villavicencio', 'Montería', 'Rionegro',
];

export const TIPOS_CORRECCION = ['Error de digitación en la calificación', 'Error en fecha de la escritura', 'Subsanación valorización pendiente', 'Error en el nombre del adquiriente', 'Otro'];

/** Gerentes comerciales del banco: hoja COMERCIALES BANCO del Excel de la APP (tools/generar-catalogos.mjs). */
export const COMERCIALES: Comercial[] = [...(comercialesJson as Comercial[])];
export const COM: Record<string, Comercial> = Object.fromEntries(COMERCIALES.map((c) => [c.id, c]));

/** Gerente comercial creado desde la plataforma cuando no está en el listado (en producción: tabla editable). */
export const registrarComercial = (c: Comercial) => { if (!COM[c.id]) { COMERCIALES.push(c); COM[c.id] = c; } };
/** Al borrar el cargue no debe quedar ningún gerente traído de la base. */
export const quitarComercialesMigrados = () => { for (let i = COMERCIALES.length - 1; i >= 0; i--) if (COMERCIALES[i].id.startsWith('com-m')) { delete COM[COMERCIALES[i].id]; COMERCIALES.splice(i, 1); } };

/**
 * Facturación (decisión 28-oct): tarifa «día a día» por caso ANTES de IVA; varía cada año (IPC). Se causa cuando el
 * caso llega a «Seguimiento registro EP» (ingreso de la escritura a registro).
 */
export const TARIFAS_HONORARIOS: Record<string, number> = { '2026': 1261200 };
export const IVA = 0.19;
/** Tarifa vigente para una fecha (la del año, o la última conocida). */
export const tarifaPara = (fecha: string) => TARIFAS_HONORARIOS[fecha.slice(0, 4)] ?? TARIFAS_HONORARIOS[Object.keys(TARIFAS_HONORARIOS).sort().pop()!];
export let TARIFA_HONORARIOS = TARIFAS_HONORARIOS['2026'];
export const fijarTarifa = (anio: string, valor: number) => { TARIFAS_HONORARIOS[anio] = valor; TARIFA_HONORARIOS = tarifaPara(`${anio}-01-01`); };
/** Actividad en la que se causa la facturación. */
export const ACTIVIDAD_FACTURACION = 'registro-ep';

/** Canales de atención del portal (especificación funcional y mockups aprobados). */
export const CANALES = {
  celular: '300 913 6184 · opción 4',
  celularTel: '3009136184',
  correo: 'finalizacionesinmuebles@gomezpinedaabogados.com',
  buzonDocumentos: 'Finalizacionesinmuebles@gomezpinedaabogados.com',
  horario: ['Lunes a jueves: 7:30 a. m. a 5:00 p. m.', 'Viernes: 7:30 a. m. a 4:00 p. m.'],
};

/** Coordenadas aproximadas para el mapa (municipios con más casos en la base). */
export const COORDENADAS: Record<string, [number, number]> = {
  'BOGOTÁ, D.C., CUN': [4.711, -74.072], 'MEDELLÍN, ANT': [6.244, -75.581], 'BARRANQUILLA, ATL': [10.964, -74.796], 'CALI, VAC': [3.451, -76.532],
  'CARTAGENA DE INDIAS, BOL': [10.391, -75.479], 'PEREIRA, RIS': [4.813, -75.696], 'BUCARAMANGA, SAN': [7.119, -73.122], 'SANTA MARTA, MAG': [11.24, -74.199],
  'ARMENIA, QUI': [4.534, -75.681], 'MANIZALES, CAL': [5.07, -75.517], 'CÚCUTA, NSA': [7.894, -72.507], 'MONTERÍA, COR': [8.748, -75.881],
  'IBAGUÉ, TOL': [4.438, -75.232], 'VILLAVICENCIO, MET': [4.142, -73.627], 'NEIVA, HUI': [2.927, -75.282], 'DOSQUEBRADAS, RIS': [4.839, -75.667],
  'COTA, CUN': [4.81, -74.103], 'ZIPAQUIRÁ, CUN': [5.022, -74.004], 'RIONEGRO, ANT': [6.155, -75.374], 'ITAGÜÍ, ANT': [6.184, -75.599],
  'ENVIGADO, ANT': [6.175, -75.592], 'BELLO, ANT': [6.337, -75.558], 'SOACHA, CUN': [4.579, -74.217], 'CHÍA, CUN': [4.861, -74.032],
  'FUNZA, CUN': [4.716, -74.212], 'MOSQUERA, CUN': [4.706, -74.23], 'SOLEDAD, ATL': [10.917, -74.764], 'TULUÁ, VAC': [4.084, -76.195],
  'PALMIRA, VAC': [3.539, -76.303], 'BUENAVENTURA, VAC': [3.883, -77.031], 'TUNJA, BOY': [5.535, -73.367], 'VALLEDUPAR, CES': [10.463, -73.253],
  'SINCELEJO, SUC': [9.304, -75.397], 'PASTO, NAR': [1.214, -77.281], 'POPAYÁN, CAU': [2.444, -76.614], 'FLORIDABLANCA, SAN': [7.062, -73.086],
  'DUITAMA, BOY': [5.826, -73.034], 'GIRARDOT, CUN': [4.303, -74.803], 'MARINILLA, ANT': [6.174, -75.338], 'CAUCASIA, ANT': [7.986, -75.198],
};

/** Contorno muy simplificado de Colombia continental (lat, lon) para el fondo del mapa. */
export const CONTORNO_COLOMBIA: [number, number][] = [
  [12.45, -71.7], [11.85, -72.3], [11.1, -72.9], [10.4, -72.9], [9.1, -73.4], [8.3, -72.4], [7.0, -72.0], [7.0, -70.1], [6.1, -69.4],
  [6.2, -67.5], [4.5, -67.8], [2.8, -67.2], [1.7, -67.1], [1.1, -69.8], [0.6, -69.4], [-0.4, -70.0], [-1.4, -69.4], [-4.2, -69.9],
  [-2.3, -70.6], [-0.9, -73.6], [0.3, -75.3], [0.4, -76.9], [1.2, -78.8], [2.6, -78.4], [3.9, -77.3], [5.6, -77.4], [7.2, -77.9],
  [8.6, -77.4], [8.7, -76.8], [9.4, -75.8], [10.4, -75.6], [11.0, -74.9], [11.3, -74.1], [11.6, -72.9],
];

/** Abogado GPA que firma directo, por ciudad de la notaría. La coordinación lo actualiza aquí; en producción es tabla editable. */
export const ABOGADOS_FIRMA: Record<string, string> = { 'BOGOTÁ': 'Bleik Alejandro', 'MEDELLÍN': 'María Adelaida' };
const sinTilde = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
export const abogadoFirmaDe = (municipio?: string | null) => { const m = sinTilde(municipio ?? ''); const k = Object.keys(ABOGADOS_FIRMA).find((x) => m.includes(sinTilde(x))); return k ? ABOGADOS_FIRMA[k] : undefined; };

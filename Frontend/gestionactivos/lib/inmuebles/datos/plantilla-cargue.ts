/**
 * Plantilla del cargue masivo: hojas Instrucciones, Casos y Listas, con UNA FILA POR CASO (PRG + matrícula). Si un contrato tiene varios PRG,
 * se repite el contrato y los datos comunes en cada fila, y cada fila lleva su propio PRG y matrícula.
 * En la misma fila van hasta 5 contactos y 5 gerentes comerciales, los mismos que permite la creación manual, en columnas separadas.
 * La misma estructura es la que descarga la pantalla y la que lee el importador (app/operacion/nuevo).
 */
import { FLUJOS_ASIGNACION } from '../dominio/actividades';
import { COMERCIALES, etiquetaMunicipio, MUNICIPIOS, TIPOS_INMUEBLE } from './catalogos';
import type { Hoja } from './excel';

export const HOJA_CARGUE = 'Casos';
/** Mismo orden de la creación manual: Bizagi, locatario, contactos, inmueble y gerentes. */
export const COLUMNAS_BIZAGI = ['FLUJO ASIGNACION', 'FECHA ASIGNACION', 'PRG', 'TIPO CONTRATO', 'CONTRATO', 'CONTRATOS DERIVADOS'] as const;
export const COLUMNAS_LOCATARIO = ['LOCATARIO', 'CIUDAD LOCATARIO', 'TIPO DOCUMENTO', 'DOCUMENTO'] as const;
export const COLUMNAS_INMUEBLE = ['MATRICULA', 'MUNICIPIO INMUEBLE', 'TIPO INMUEBLE', 'DESCRIPCION INMUEBLE', 'OPCION DE COMPRA'] as const;
export const columnasContacto = (n: number) => [`CONTACTO ${n} NOMBRE`, `CONTACTO ${n} CELULAR`, `CONTACTO ${n} FIJO`, `CONTACTO ${n} CORREO`];
export const columnasGerente = (n: number) => [`GERENTE COMERCIAL ${n}`, `CORREO GERENTE COMERCIAL ${n}`];
export const COLUMNAS_CARGUE = [...COLUMNAS_BIZAGI, ...COLUMNAS_LOCATARIO, ...[1, 2, 3, 4, 5].flatMap(columnasContacto), ...COLUMNAS_INMUEBLE, ...[1, 2, 3, 4, 5].flatMap(columnasGerente)];
export const OBLIGATORIAS_CARGUE = ['FLUJO ASIGNACION', 'FECHA ASIGNACION', 'PRG', 'CONTRATO', 'LOCATARIO', 'DOCUMENTO', 'MATRICULA', 'MUNICIPIO INMUEBLE', 'OPCION DE COMPRA', 'GERENTE COMERCIAL 1', 'CONTACTO 1 NOMBRE', 'CONTACTO 1 CORREO'];
/** Las filas de ejemplo de la plantilla se ignoran al cargar: empiezan con esta marca en LOCATARIO. */
export const MARCA_EJEMPLO = 'EJEMPLO -';

export const HOJA_INSTRUCCIONES = 'Instrucciones';
export const HOJA_LISTAS = 'Listas';

/** Qué va en cada columna de la hoja Casos. */
const CAMPOS: [string, string, string, string][] = [
  ['FLUJO ASIGNACION', 'Sí', 'Copia de la hoja Listas.', 'Cancelados día a día'],
  ['FECHA ASIGNACION', 'Sí', 'La de Bizagi, en formato AAAA-MM-DD. No puede ser futura.', '2026-11-02'],
  ['PRG', 'Sí', 'Un solo PRG por fila.', 'PRG_2026_1234567'],
  ['TIPO CONTRATO', 'Sí', 'Copia de la hoja Listas.', 'LF'],
  ['CONTRATO', 'Sí', 'El contrato principal: con él consulta el locatario en el portal. Solo números.', '700101'],
  ['CONTRATOS DERIVADOS', 'No', 'Hasta 4, separados por punto y coma (;). Repítelos en cada PRG del contrato. Formato de celda: texto.', '700201;700202'],
  ['LOCATARIO', 'Sí', 'Nombre o razón social.', 'INVERSIONES EL ROBLE S.A.S.'],
  ['CIUDAD LOCATARIO', 'No', 'Copia de la hoja Listas (columna MUNICIPIO).', 'MEDELLÍN, ANT'],
  ['TIPO DOCUMENTO', 'Sí', 'Copia de la hoja Listas.', 'NIT'],
  ['DOCUMENTO', 'Sí', 'Solo números. NIT: máximo 10 dígitos con el de verificación.', '9015550011'],
  ['CONTACTO 1 NOMBRE', 'Sí', 'Contacto principal.', 'Laura Gómez'],
  ['CONTACTO 1 CELULAR', 'Celular o fijo', '10 dígitos.', '3005550101'],
  ['CONTACTO 1 FIJO', 'Celular o fijo', 'Con indicativo.', '604 444 0101'],
  ['CONTACTO 1 CORREO', 'Sí', 'Correo válido; a él sale la solicitud inicial.', 'laura.gomez@ejemplo.co'],
  ['CONTACTO 2 a 5', 'No', 'Las mismas cuatro columnas por cada contacto adicional.', ''],
  ['MATRICULA', 'Sí', 'La de ese PRG. Una sola por fila.', '001-700101'],
  ['MUNICIPIO INMUEBLE', 'Sí', 'Copia de la hoja Listas (columna MUNICIPIO).', 'MEDELLÍN, ANT'],
  ['TIPO INMUEBLE', 'Sí', 'Copia de la hoja Listas.', 'Oficina'],
  ['DESCRIPCION INMUEBLE', 'No', 'Texto libre.', 'Oficina 302'],
  ['OPCION DE COMPRA', 'Sí', 'Solo el valor, sin puntos ni signo de pesos.', '1500000'],
  ['GERENTE COMERCIAL 1', 'Sí', 'Copia de la hoja Listas. Si no está, escribe su nombre y llena el correo.', ''],
  ['CORREO GERENTE COMERCIAL 1', 'Solo si es nuevo', 'Correo del gerente que no está en la lista.', ''],
  ['GERENTE COMERCIAL 2 a 5', 'No', 'Las mismas dos columnas por cada gerente adicional.', ''],
];

const hojaInstrucciones = (): Hoja => ({
  nombre: HOJA_INSTRUCCIONES,
  filas: [
    ['PLANTILLA DE CARGUE MASIVO DE CASOS'],
    [],
    ['Cómo usarla'],
    ['1. Llena solo la hoja Casos: una fila por cada PRG, desde la fila 2. No cambies ni muevas los encabezados.'],
    ['2. Si un contrato tiene varios PRG, repite el contrato y los datos comunes; cada fila lleva su propio PRG y su propia matrícula.'],
    ['3. Para los campos de lista, copia el valor de la hoja Listas y pégalo tal cual (pegado especial: solo valores). Si lo escribes distinto, la fila se rechaza.'],
    ['4. Guarda el archivo y súbelo en Nuevo caso → Cargue masivo. Verás una vista previa: solo se crean las filas sin errores; las demás se corrigen aquí y se vuelven a subir.'],
    [],
    ['Campo', 'Obligatorio', 'Cómo llenarlo', 'Ejemplo'],
    ...CAMPOS,
  ],
  anchos: [30, 18, 70, 32],
});

const hojaListas = (): Hoja => {
  const mun = MUNICIPIOS.map(etiquetaMunicipio);
  const col: string[][] = [FLUJOS_ASIGNACION, ['LF', 'AO'], ['NIT', 'CC'], TIPOS_INMUEBLE, mun, COMERCIALES.map((c) => c.nombre), COMERCIALES.map((c) => c.correo)];
  const alto = Math.max(...col.map((c) => c.length));
  return {
    nombre: HOJA_LISTAS,
    filas: [['FLUJO ASIGNACION', 'TIPO CONTRATO', 'TIPO DOCUMENTO', 'TIPO INMUEBLE', 'MUNICIPIO', 'GERENTE COMERCIAL', 'CORREO GERENTE (referencia)'], ...Array.from({ length: alto }, (_, i) => col.map((c) => c[i] ?? ''))],
    anchos: [24, 16, 16, 18, 36, 36, 36],
  };
};

/**
 * @param ejemplos 'marcados': filas de muestra que el cargue ignora (plantilla para descargar);
 *   'prueba': casos ficticios que sí se cargan (archivo de prueba de la entrega); 'ninguno': sin filas.
 */
export const hojasPlantillaCargue = (hoy: string, ejemplos: 'marcados' | 'prueba' | 'ninguno' = 'marcados'): Hoja[] => {
  const com = (i: number) => COMERCIALES[i % COMERCIALES.length]?.nombre ?? '';
  const m = ejemplos === 'marcados' ? `${MARCA_EJEMPLO} ` : '';
  const sin = ['', '', '', ''];
  const roble = ['Laura Gómez', '3005550101', '604 444 0101', 'laura.gomez@ejemplo.co'], maria = ['María Gómez', '3115550102', '', 'maria.gomez@ejemplo.co'];
  const fila = (prg: string, contrato: string, tipo: string, loc: string, td: string, doc: string, ciudad: string, mat: string, mun: string, ti: string, de: string, op: string, ger: string | string[], ...cs: string[][]) =>
    [FLUJOS_ASIGNACION[0], hoy, prg, tipo, contrato, '', `${m}${loc}`, ciudad, td, doc, ...[0, 1, 2, 3, 4].flatMap((i) => cs[i] ?? sin), mat, mun, ti, de, op, ...[0, 1, 2, 3, 4].flatMap((i) => [[ger].flat()[i] ?? '', ''])];
  const filas = ejemplos === 'ninguno' ? [] : [
    fila('PRG_2026_8000001', '700101', 'LF', 'INVERSIONES EL ROBLE S.A.S.', 'NIT', '9015550011', 'MEDELLÍN', '001-700101', 'MEDELLÍN', 'Oficina', 'Oficina 302', '1500000', [com(0), com(1)], roble, maria),
    fila('PRG_2026_8000002', '700101', 'LF', 'INVERSIONES EL ROBLE S.A.S.', 'NIT', '9015550011', 'MEDELLÍN', '001-700102', 'MEDELLÍN', 'Local', 'Local 8', '1800000', [com(0), com(1)], roble, maria),
    fila('PRG_2026_8000003', '700102', 'LF', 'COMERCIALIZADORA SANTA ANA LTDA.', 'NIT', '9015550022', 'BOGOTÁ, D.C.', '50C-700102', 'BOGOTÁ, D.C.', 'Bodega', 'Bodega 4', '2800000', com(1), ['Pedro Ruiz', '3105550202', '', 'pruiz@ejemplo.co']),
    ...(ejemplos === 'prueba' ? [
      fila('PRG_2026_8000004', '700103', 'AO', 'ANDRÉS FELIPE TORRES', 'CC', '1020555004', 'BARRANQUILLA', '040-700105', 'BARRANQUILLA', 'Apartamento', 'Apto 801', '950000', com(3), ['Andrés Felipe Torres', '3005550404', '', 'aftorres@ejemplo.co']),
      // Celular incompleto, pero con otro número: pasa con alerta y sin aviso al banco.
      fila('PRG_2026_8000005', '700104', 'LF', 'SERVICIOS INTEGRALES ALFA S.A.S.', 'NIT', '9015550055', 'BUCARAMANGA', '300-700106', 'BUCARAMANGA', 'Casa', 'Casa 25', '1800000', com(4), ['Julián Herrera', '31755505', '', 'jherrera@ejemplo.co'], ['Clara Ríos', '3185550506', '', 'alfa@ejemplo.co']),
    ] : []),
  ];
  return [hojaInstrucciones(), {
    nombre: HOJA_CARGUE,
    filas: [[...COLUMNAS_CARGUE], ...filas],
    anchos: COLUMNAS_CARGUE.map((c) => (/CORREO|LOCATARIO|DESCRIPCION|GERENTE/.test(c) ? 30 : c.includes('NOMBRE') ? 24 : 18)),
  }, hojaListas()];
};

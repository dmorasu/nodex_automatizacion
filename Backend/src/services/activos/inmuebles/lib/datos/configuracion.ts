/**
 * Cambios que hace la coordinación desde Configuración y Facturación. Quedan como operaciones (con quién y cuándo),
 * se vuelven a aplicar al abrir y no se pierden al subir otra base. En producción son tablas editables.
 */
import { PASOS_ETAPA, TIEMPOS, UnidadDias } from '../dominio/parametros';
import { ACT, agregarActividad, conectarActividad, fijarEtapaBizagi, GUIA, PASO_POR_ETAPA, quitarActividad, RESPONSABLE_NOMBRE, TIEMPO_PASO_PORTAL } from '../dominio/actividades';
import { fijarMetasANS } from '../dominio/indicadores';
import { CONTACTO_GPA, PLANTILLA_AL_ENTRAR, PLANTILLA_RECORDATORIO, PLANTILLAS, VERSIONES_PLANTILLA, type IdPlantilla, type VersionPlantilla } from '../dominio/notificaciones';
import type { Actividad, Etapa, Responsable, Grupo } from '../dominio/tipos';
import { APODERADOS, CANALES, COM, COMERCIALES, fijarMetaDocsMes, fijarTarifa, GESTIONES_A_REALIZAR, NOTARIAS, registrarComercial, TB_VERBATIM, type Notaria } from './catalogos';

export interface CambioActividad extends Partial<Pick<Actividad, 'nombre' | 'etapa' | 'actividadBanco' | 'grupo' | 'responsable' | 'seguimiento' | 'ansDias'>> {
  bizagi?: string; guia?: string;
  /** Vacío = sin correo. */ correoEntrar?: IdPlantilla | ''; correoRecordatorio?: IdPlantilla | '';
}
export interface ActividadNueva { id: string; nombre: string; etapa: Etapa; actividadBanco: string; responsable: Responsable; grupo: Grupo | null; seguimiento: number | null; ansDias: number | null; despuesDe: string; bizagi: string; guia?: string; portal?: string; correoEntrar?: IdPlantilla | ''; correoRecordatorio?: IdPlantilla | '' }
export type Catalogo = 'notarias' | 'comerciales' | 'apoderados' | 'gestiones' | 'verbatim';

export type CambioConfig =
  | { c: 'actividad'; id: string; patch: CambioActividad }
  | { c: 'actividad-nueva'; a: ActividadNueva }
  | { c: 'actividad-retirar'; id: string }
  | { c: 'plantilla'; id: IdPlantilla; v: VersionPlantilla; nombre?: string; cuando?: string }
  | { c: 'catalogo'; cat: Catalogo; accion: 'editar' | 'nuevo' | 'retirar'; id: string; datos?: Record<string, string> }
  | { c: 'parametro'; clave: string; valor: string }
  | { c: 'factura-mes'; mes: string; meta?: number | null; facturado?: number | null };

export type AreaConfig = 'asignaciones' | 'plantillas' | 'catalogos' | 'parametros' | 'usuarios' | 'facturacion';

const correos = (id: string, entrar?: IdPlantilla | '', recordatorio?: IdPlantilla | '') => {
  if (entrar !== undefined) { if (entrar) PLANTILLA_AL_ENTRAR[id] = entrar; else delete PLANTILLA_AL_ENTRAR[id]; }
  if (recordatorio !== undefined) { if (recordatorio) PLANTILLA_RECORDATORIO[id] = recordatorio; else delete PLANTILLA_RECORDATORIO[id]; }
};

const aplicarCatalogo = (cat: Catalogo, accion: 'editar' | 'nuevo' | 'retirar', id: string, datos: Record<string, string> = {}) => {
  if (cat === 'gestiones') {
    const i = GESTIONES_A_REALIZAR.indexOf(id);
    if (accion === 'nuevo' && i < 0) GESTIONES_A_REALIZAR.push(datos.nombre);
    else if (accion === 'editar' && i >= 0) GESTIONES_A_REALIZAR[i] = datos.nombre;
    else if (accion === 'retirar' && i >= 0) GESTIONES_A_REALIZAR.splice(i, 1);
  } else if (cat === 'verbatim') {
    const v = TB_VERBATIM.find((x) => x.actividadId === id);
    if (!v) return;
    Object.assign(v, datos, datos.requiereAccion !== undefined ? { requiereAccion: datos.requiereAccion === 'si' } : {});
  } else if (cat === 'comerciales') {
    const i = COMERCIALES.findIndex((x) => x.id === id);
    if (accion === 'nuevo') registrarComercial({ id, nombre: datos.nombre, correo: datos.correo ?? '' });
    else if (accion === 'editar' && i >= 0) Object.assign(COMERCIALES[i], datos);
    else if (accion === 'retirar' && i >= 0) { COMERCIALES.splice(i, 1); delete COM[id]; }
  } else {
    const lista = (cat === 'notarias' ? NOTARIAS : APODERADOS) as { id: string }[];
    const i = lista.findIndex((x) => x.id === id);
    if (accion === 'nuevo' && i < 0) lista.push({ id, ...datos } as Notaria);
    else if (accion === 'editar' && i >= 0) Object.assign(lista[i], datos);
    else if (accion === 'retirar' && i >= 0) lista.splice(i, 1);
  }
};

/** Horario «Lunes a jueves: 7:30 a. m. …» a la frase que usan los correos. */
const frase = (s: string) => s.replace(':', ' de');
const aplicarParametro = (clave: string, valor: string) => {
  const n = Number(valor);
  if (clave === 'metaContractual') fijarMetasANS({ contractual: n });
  else if (clave === 'metaGpa') fijarMetasANS({ gpa: n });
  else if (clave === 'metaDocs') fijarMetaDocsMes(n);
  else if (clave.startsWith('tarifa:')) fijarTarifa(clave.slice(7), n);
  else if (clave === 'tiempoPaso:4') aplicarParametro('paso|MUTACIÓN CATASTRAL|0', valor);
  else if (clave === 'tiempoPaso:5') TIEMPOS.mutacion = n;
  else if (clave.startsWith('tiempoPaso:')) TIEMPO_PASO_PORTAL[Number(clave.slice(11))] = n;
  else if (clave === 'unidadMutacion') TIEMPOS.unidadMutacion = valor as UnidadDias;
  else if (clave === 'riesgoAns' || clave === 'mutacion' || clave === 'avisoMutacion' || clave === 'porVencerMutacion' || clave === 'plazoCompromiso' || clave === 'estacionadoRegistro' || clave === 'franjaAtraso1' || clave === 'franjaAtraso2') TIEMPOS[clave] = n;
  else if (clave.startsWith('paso|')) {
    const [, etapa, i] = clave.split('|');
    const paso = PASOS_ETAPA[etapa as Etapa]?.[Number(i)];
    if (paso) paso.dias = n;
    if (etapa === 'MUTACIÓN CATASTRAL' && ACT['pendiente-radicacion']) ACT['pendiente-radicacion'].ansDias = n;
  }
  else if (clave === 'celular') { CANALES.celular = valor; CANALES.celularTel = valor.replace(/\D/g, '').slice(0, 10); CONTACTO_GPA.celular = valor.split('·')[0].trim(); }
  else if (clave === 'correo') { CANALES.correo = valor; CANALES.buzonDocumentos = valor; CONTACTO_GPA.correo = valor; }
  else if (clave === 'horarioSemana') { CANALES.horario[0] = valor; CONTACTO_GPA.horario = `${frase(valor)} y ${frase(CANALES.horario[1]).toLowerCase()}`; }
  else if (clave === 'horarioViernes') { CANALES.horario[1] = valor; CONTACTO_GPA.horario = `${frase(CANALES.horario[0])} y ${frase(valor).toLowerCase()}`; }
};

export const aplicarCambio = (x: CambioConfig) => {
  if (x.c === 'actividad') {
    const a = ACT[x.id]; if (!a) return;
    const { bizagi, guia, correoEntrar, correoRecordatorio, ...resto } = x.patch;
    const otraEtapa = resto.etapa && resto.etapa !== a.etapa;
    Object.assign(a, resto);
    if (otraEtapa) { a.pasoPortal = PASO_POR_ETAPA[a.etapa]; conectarActividad(x.id); }
    if (bizagi) fijarEtapaBizagi(x.id, bizagi);
    if (guia !== undefined) GUIA[x.id] = guia;
    correos(x.id, correoEntrar, correoRecordatorio);
  } else if (x.c === 'actividad-nueva') {
    const { despuesDe, bizagi, guia, portal, correoEntrar, correoRecordatorio, ...a } = x.a;
    agregarActividad(a, despuesDe, bizagi);
    if (guia) GUIA[a.id] = guia;
    correos(a.id, correoEntrar, correoRecordatorio);
    if (!TB_VERBATIM.some((v) => v.actividadId === a.id)) TB_VERBATIM.push({ etapa: a.etapa, actividadId: a.id, responsable: a.responsable, gestionACargoDe: RESPONSABLE_NOMBRE[a.responsable], queSignifica: portal || 'Nuestro equipo está revisando tu trámite para continuar.', queOcurre: portal || 'Seguimos trabajando en tu trámite. No necesitas hacer nada por ahora.', requiereAccion: false, accionCliente: '', proximaEtapa: '' });
  } else if (x.c === 'actividad-retirar') {
    quitarActividad(x.id);
    correos(x.id, '', '');
    const i = TB_VERBATIM.findIndex((v) => v.actividadId === x.id);
    if (i >= 0) TB_VERBATIM.splice(i, 1);
  } else if (x.c === 'plantilla') {
    (VERSIONES_PLANTILLA[x.id] ??= []).push(x.v);
    if (x.nombre) PLANTILLAS[x.id].nombre = x.nombre;
    if (x.cuando) PLANTILLAS[x.id].cuando = x.cuando;
  } else if (x.c === 'catalogo') aplicarCatalogo(x.cat, x.accion, x.id, x.datos);
  else if (x.c === 'parametro') aplicarParametro(x.clave, x.valor);
};

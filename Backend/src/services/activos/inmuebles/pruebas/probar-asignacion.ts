import { generarRecorrido, GUION_RECORRIDO } from '../lib/datos/semilla';
import { COLUMNAS_CARGUE } from '../lib/datos/plantilla-cargue';
import { diasMutacion, TIEMPOS } from '../lib/dominio/parametros';
import { alertaActualizacion, diasEstacionado, gestionesUnicas, numContratos, resumenANS } from '../lib/dominio/indicadores';
import { diasHabiles } from '../lib/dominio/calendario';
import { MOTIVOS_ESCALADO } from '../lib/dominio/tipificacion';
/**
 * Pruebas de aceptación de la asignación por contrato (especificación 28-oct, punto 9) y de la secuencia de fechas.
 * Ejecutar: node tools/correr-pruebas.mjs  (empaqueta con esbuild y corre con Node; en producción pasar a Vitest).
 */
import { USUARIOS } from '../lib/datos/catalogos';
import { generarSemillaCompleta } from '../lib/datos/semilla';
import { actividadesPermitidas } from '../lib/dominio/actividades';
import { estadoEtapa, normasPorEtapa, planEtapa } from '../lib/dominio/plazos';
import { asignarContrato, esElegible, reasignarContrato, tablaVacia } from '../lib/dominio/asignacion';
import { aDia, deDia, hoy } from '../lib/dominio/calendario';
import { sugerirMeta } from '../lib/dominio/metas';
import { ACT, ACTIVIDADES, actividadesPermitidas, ETAPAS_BIZAGI, etapaBizagi, tiempoPasoPortal } from '../lib/dominio/actividades';
import { META_CONTRACTUAL as META_CONTRACTUAL_VIVA } from '../lib/dominio/indicadores';
import { aplicarCambio, type ActividadNueva } from '../lib/datos/configuracion';
import { correoHtml } from '../lib/datos/correo-html';
import { armarCorreo, faltantesMercurio } from '../lib/dominio/notificaciones';
import { tarifaPara } from '../lib/datos/catalogos';
import { formatoInformacionBasicaBytes, instruccionIrrevocableBytes } from '../lib/datos/formatos';
import { faltanParaPasar, puedeCargar, puedeRevisar, TIPO_DOC, TIPOS_DOCUMENTO } from '../lib/dominio/documentos';
import { analistaPara, asegurarAsignacion, crearCaso, registrarGestion, validarGestion, validarNuevoCaso, esJuridico, MOTIVOS_LLAMADA, tipoMotivo, type DatosNuevoCaso } from '../lib/dominio/motor';
import { diagnosticar, enCola, normasPorActividad, ordenGestion } from '../lib/dominio/prioridad';
import { alertaContacto, proximaGestion } from '../lib/dominio/indicadores';
import { entrenarModelo, pronosticar } from '../lib/dominio/prediccion';
import { aplicarPrerevision } from '../lib/dominio/prerevision';
import { pronosticoApoyo } from '../lib/dominio/apoyo';
import { resolverDudas, revisarFechas } from '../lib/datos/coherencia-fechas';
import { ACT as ACT_, ACT, escaladoDeEtapa, esEscalado, ETAPAS, vistaInternaPortal } from '../lib/dominio/actividades';
import { sumarHabiles } from '../lib/dominio/calendario';
import { avisaAlBanco, motivosDeEtapa, textoEscalamiento, TIPIFICACION_ILOCALIZADO, type MotivoEscalado } from '../lib/dominio/tipificacion';
import { errorEscalamiento, escalamientoSugerido, observacionAutomatica, trazabilidadCompleta, ultimoComentario, unirDocumento } from '../lib/dominio/tipificacion';
import type { Caso, Documento, ResultadoContacto, Usuario } from '../lib/dominio/tipos';
import { writeFileSync } from 'node:fs';
import { armarXlsx } from '../lib/datos/excel';
import { fmt } from '../lib/dominio/calendario';
import { clasificarLlamada, clasificarPorDocumento, clasificarPorRevision, opcionesManuales } from '../lib/dominio/clasificacion';
import { intentosSinContactoEfectivo } from '../lib/dominio/contactabilidad';
import { DOCS_DIFERIBLES } from '../lib/dominio/documentos';
import { alertaGestion, cambioDeActividad, cortesQuincenales, diasEnGestion, hojaGraficos } from '../lib/dominio/informe';
import { documentosDelLocatario, fechaHora12 } from '../lib/dominio/tipificacion';

let fallas = 0;
const ok = (cond: unknown, nombre: string) => { console.log(`${cond ? '✔' : '✘'} ${nombre}`); if (!cond) fallas++; };
const H = hoy();
const F = '2026-10-01';

// 1. Un contrato histórico conserva su analista.
let t = tablaVacia();
t = asignarContrato(t, ['1001'], USUARIOS, '2026-07-01').tabla;
t.actual.get('1001')!.origen = 'HISTORICO';
const antes = t.actual.get('1001')!.analistaId;
const r1 = asignarContrato(t, ['1001'], USUARIOS, F);
ok(r1.registro?.analistaId === antes && r1.tabla.historial.length === 1, 'Un contrato histórico conserva su analista');

// 2. Un contrato nuevo recibe una de las dos analistas según la posición (impar Sarita, par Valentina).
let t2 = tablaVacia();
const a = asignarContrato(t2, ['2001'], USUARIOS, F); t2 = a.tabla;
const b = asignarContrato(t2, ['2002'], USUARIOS, F); t2 = b.tabla;
const c = asignarContrato(t2, ['2003'], USUARIOS, F); t2 = c.tabla;
ok(a.registro?.analistaId === 'u-sarita' && b.registro?.analistaId === 'u-valentina' && c.registro?.analistaId === 'u-sarita', 'Contratos nuevos: posición 1 Sarita, 2 Valentina, 3 Sarita');

// 3. Dos registros del mismo contrato reciben la misma analista.
const d1 = asignarContrato(t2, ['2002'], USUARIOS, F);
ok(d1.registro?.analistaId === 'u-valentina' && d1.tabla.actual.size === t2.actual.size, 'Dos registros (PRG) del mismo contrato reciben la misma analista');

// 4. Una actividad no elegible no recibe asignación automática por la regla.
ok(!esElegible('EN TRÁMITE', 'elaboracion-minuta') && !esElegible('EN TRÁMITE', 'validacion-documentos'), 'Actividades no elegibles quedan fuera de la regla');
const t4 = asegurarAsignacion(tablaVacia(), { contratos: ['4001'] }, 'elaboracion-minuta', USUARIOS, F);
ok(t4.actual.size === 0, 'Pasar a una actividad no elegible no crea asignación de contrato');

// 5. Un registro sin actividad queda sin asignación por esta regla.
ok(!esElegible('EN TRÁMITE', '') && !esElegible('EN TRÁMITE', null), 'Registro sin actividad: sin asignación');

// 6. Mutación catastral finalizada queda excluida.
ok(!esElegible('FINALIZADO', 'mutacion-finalizada'), 'Mutación catastral finalizada excluida');

// 7. Estados distintos de los tres autorizados quedan excluidos.
ok(!esElegible('DESISTIDO', 'contacto-inicial') && esElegible('SUSPENDIDO', 'contacto-inicial') && esElegible('FINALIZADO', 'contacto-ok'), 'Solo EN TRÁMITE, SUSPENDIDO y FINALIZADO participan');

// 8. La actividad especial de escrituración se asigna correctamente.
ok(esElegible('EN TRÁMITE', 'actualizacion-docs') && !esElegible('EN TRÁMITE', 'seguimiento-entrega-minuta'), 'Escrituración: solo «Actualización docs y/o paz y salvos» participa');

// 9. Una carga nueva no modifica las asignaciones históricas.
let t9 = t2;
const previas = new Map([...t9.actual].map(([k, v]) => [k, v.analistaId]));
for (let i = 0; i < 50; i++) t9 = asignarContrato(t9, [String(9000 + i)], USUARIOS, F).tabla;
ok([...previas].every(([k, v]) => t9.actual.get(k)?.analistaId === v), 'Una carga de 50 contratos nuevos no cambia las asignaciones anteriores');
const nS = [...t9.actual.values()].filter((x) => x.analistaId === 'u-sarita').length, nV = t9.actual.size - nS;
ok(Math.abs(nS - nV) <= 1, `Reparto equilibrado (${nS} Sarita / ${nV} Valentina)`);

// 10. Dos procesos simultáneos no generan asignaciones contradictorias (mismo contrato, misma tabla de partida).
// El turno lo da el orden de llegada, no el número del contrato; un caso con varios contratos gasta un solo turno.
{
  const nombres: string[] = []; let tr = tablaVacia();
  for (const k of ['3001', '3003', '3005', '3007']) { const x = asignarContrato(tr, [k], USUARIOS, F); tr = x.tabla; nombres.push(x.registro!.analistaId); }
  ok(nombres.join() === 'u-sarita,u-valentina,u-sarita,u-valentina', 'Reparto: contratos terminados todos en impar se alternan igual');
  const dobles: string[] = []; let td = tablaVacia();
  for (let i = 0; i < 6; i++) { const x = asignarContrato(td, [String(5000 + i * 2), String(5001 + i * 2)], USUARIOS, F); td = x.tabla; dobles.push(x.registro!.analistaId); }
  ok(dobles.join() === 'u-sarita,u-valentina,u-sarita,u-valentina,u-sarita,u-valentina', 'Reparto: casos de dos contratos también se alternan (el segundo contrato no gasta turno)');
  ok(td.actual.get('5001')?.analistaId === td.actual.get('5000')?.analistaId, 'Reparto: los contratos del mismo caso quedan con la misma analista');
}
const p1 = asignarContrato(t2, ['7777'], USUARIOS, F), p2 = asignarContrato(p1.tabla, ['7777'], USUARIOS, F);
ok(p1.registro?.analistaId === p2.registro?.analistaId && p2.tabla.historial.length === p1.tabla.historial.length, 'El mismo contrato procesado dos veces conserva una sola asignación');

// 11. Ajuste manual: no lo sobrescribe la asignación automática y queda en el historial.
const t11 = reasignarContrato(t2, '2001', 'u-valentina', 'u-coord', F, 'Equilibrar carga');
const t11b = asignarContrato(t11, ['2001'], USUARIOS, F).tabla;
ok(t11b.actual.get('2001')?.analistaId === 'u-valentina' && t11b.actual.get('2001')?.origen === 'MANUAL' && t11b.historial.filter((x) => x.contrato === '2001').length === 2, 'Ajuste manual se conserva y queda en el historial');

// 12. Contrato sin número: no se asigna por la regla.
ok(asignarContrato(tablaVacia(), [''], USUARIOS, F).registro === null, 'Contrato sin número: queda para asignación manual');

// 13. Con una sola analista en el equipo, todo va a ella; al volver la segunda, solo los nuevos se alternan.
const soloSarita: Usuario[] = USUARIOS.map((u) => (u.id === 'u-valentina' ? { ...u, activo: false } : u));
let t13 = tablaVacia();
for (let i = 0; i < 4; i++) t13 = asignarContrato(t13, [String(5000 + i)], soloSarita, F).tabla;
ok([...t13.actual.values()].every((x) => x.analistaId === 'u-sarita'), 'Con solo Sarita en el equipo, todos los contratos nuevos van a ella');

// 14. Semilla: ningún contrato queda repartido entre dos analistas en actividades de la regla.
const { casos, tabla } = generarSemillaCompleta(USUARIOS, { hoy: H });
const porContrato = new Map<string, Set<string>>();
for (const cs of casos) if (esElegible(cs.estado, cs.actividadId)) { const k = cs.contratos[0]; porContrato.set(k, (porContrato.get(k) ?? new Set()).add(cs.analistaId ?? '')); }
ok([...porContrato.values()].every((s) => s.size === 1), `Semilla: ${porContrato.size} contratos en contacto, cada uno con una sola analista`);
ok([...tabla.actual.values()].some((x) => x.origen === 'HISTORICO') && [...tabla.actual.values()].some((x) => x.origen === 'AUTOMATICA'), 'Semilla: hay distribución anterior (≤ 22/07/2026) y asignaciones automáticas posteriores');

// 15. Motor: un caso nuevo entra con la analista de su contrato.
const datos: DatosNuevoCaso = { fechaAsignacion: H, prg: 'PRG_X', tipoContrato: 'LF', contratos: [casos.find((x) => esElegible(x.estado, x.actividadId))!.contratos[0]], locatario: 'X', tipoDocumento: 'NIT', documento: '1', municipioLocatario: '', contactos: [{ nombre: 'a', correo: '', telefono: '' }], comerciales: [], opcionCompra: 0, tipoInmueble: '', descripcionInmueble: '', matricula: '1', municipio: '', regional: '' };
const nuevo = crearCaso(datos, 'COD99999', 'u-coord', USUARIOS, `${H}T09:00`, undefined, tabla);
ok(nuevo.analistaId === tabla.actual.get(datos.contratos[0])?.analistaId, 'Un PRG nuevo de un contrato existente queda con la misma analista');
ok(analistaPara(nuevo, 'contacto-ok', USUARIOS, undefined, tabla) === nuevo.analistaId, 'Al avanzar dentro de contacto conserva la analista del contrato');

// 16. Secuencia de fechas: nunca una fecha anterior a la última gestión, ni futura.
const caso = casos.find((x) => x.estado === 'EN TRÁMITE' && x.actividadId === 'contacto-no-efectivo' && x.gestiones.length > 2)!;
const ultima = caso.gestiones[caso.gestiones.length - 1].fecha.slice(0, 10);
ok(!!validarGestion(caso, { comentario: 'x', fechaReal: '2020-01-01' }, H), 'Rechaza una fecha anterior a la última gestión');
ok(!!validarGestion(caso, { comentario: 'x', fechaReal: '2999-01-01' }, H), 'Rechaza una fecha futura');
ok(!validarGestion(caso, { comentario: 'x', fechaReal: ultima }, H), 'Acepta la misma fecha de la última gestión');
const sigue = registrarGestion(caso, { comentario: 'Llamada sin respuesta' }, caso.analistaId!, USUARIOS, { hoyIso: H, tabla });
ok(sigue.actividadId === caso.actividadId && sigue.gestiones.length === caso.gestiones.length + 1 && sigue.gestiones.at(-1)!.fechaReal === H, 'Un seguimiento sin cambio de actividad queda con la fecha de hoy, capturada sola');

// 17. Actividades permitidas: solo la etapa actual + la puerta a la siguiente.
const p = actividadesPermitidas('contacto-ok');
ok(p.etapa.every((id) => id !== 'elaboracion-minuta') && !p.siguienteEtapa.length, `Tras el contacto no se salta a la minuta: ${p.etapa.length} actividades de la etapa`);
ok(actividadesPermitidas('validacion-documentos').siguienteEtapa.join() === 'elaboracion-minuta' && actividadesPermitidas('listas-control').siguienteEtapa.join() === 'elaboracion-minuta', 'A la minuta se pasa desde la validación de documentos o las listas de control');
ok(['contacto-inicial', 'segundo-contacto', 'contacto-no-efectivo', 'contacto-ok'].every((id) => actividadesPermitidas(id).etapa.includes('ilocalizado')), 'Locatario ilocalizado se puede elegir desde el contacto inicial y los seguimientos');
ok(['autorizacion-propietario', 'compra-ctl', 'doc-mutacion', 'radicacion-orip'].every((id) => !ACTIVIDADES.some((a) => a.id === id) && !actividadesPermitidas('mutacion-radicada').etapa.includes(id) && !actividadesPermitidas('pago-rentas').etapa.includes(id)), 'Las actividades retiradas ya no se ofrecen');
{
  const cp = { ...structuredClone(casos.find((x) => x.actividadId === 'contacto-ok' && x.estado === 'EN TRÁMITE')!), transferenciaTercero: false, fechaAsignacion: '2026-09-01', hitos: {} as never, gestiones: [], historial: [{ actividadId: 'contacto-ok', responsable: 'LOCATARIO', entrada: '2026-09-01', salida: null }] } as never as typeof caso;
  const sinMedia = normasPorEtapa([]);
  ok(planEtapa(cp, '2026-09-08').total === 8 && estadoEtapa(cp, '2026-09-08', sinMedia).nivel === 'EN_PLAZO', 'Contacto: 8 días hábiles de plazo, en plazo al quinto día');
  ok(estadoEtapa(cp, '2026-10-20', sinMedia).nivel === 'ESTACIONADO', 'Sin media, se estaciona al pasar el plazo');
  const conMedia = { ...sinMedia, 'CONTACTO CON EL LOCATARIO': { media: 30, n: 20, mediaTotal: 30 } };
  ok(estadoEtapa(cp, '2026-09-21', conMedia).nivel === 'ESTACIONADO', 'Estacionado: supera el tiempo de la etapa, aunque la media sea mayor');
  const enRegistro = { ...cp, actividadId: 'registro-ep', historial: [{ actividadId: 'registro-ep', responsable: 'REGISTRO', entrada: '2026-09-01', salida: null }] } as never as typeof caso;
  ok(estadoEtapa(enRegistro, '2026-09-15', sinMedia).nivel === 'EXCEDIDO' && estadoEtapa(enRegistro, '2026-10-01', sinMedia).nivel === 'ESTACIONADO', 'Registro: se estaciona pasados 15 días hábiles');
  ok(!!validarNuevoCaso({}, [], '2026-09-08').flujoAsignacion && !validarNuevoCaso({ flujoAsignacion: 'Casos Especiales' }, [], '2026-09-08').flujoAsignacion, 'Flujo Asignación es obligatorio al crear');
  ok(validarGestion(cp, { comentario: 'x', fechaReal: '2026-08-20' }, '2026-09-08')?.includes('asignación') === true, 'La fecha de gestión no puede ser anterior a la asignación');
  ok(validarGestion(cp, { comentario: 'x', datos: { fechaEscritura: '2026-08-20' } } as never, '2026-09-08') === null, 'La fecha de escritura sí puede ser anterior a la asignación');
}

// 18. Mutación catastral: el radicado es obligatorio al pasar a «radicada» y queda en el caso.
const pr = casos.find((x) => x.actividadId === 'pendiente-radicacion' && x.estado === 'EN TRÁMITE');
if (pr) {
  ok(!!validarGestion(pr, { comentario: 'x', nuevaActividadId: 'mutacion-radicada' }, H), 'Pasar a «Mutación radicada» sin número de radicado se rechaza');
  ok(!!validarGestion(pr, { comentario: 'x', nuevaActividadId: 'mutacion-radicada', datos: { numeroRadicadoMutacion: '2026-1' } }, H), 'Pasar a «Mutación radicada» sin el soporte del radicado se rechaza');
  const rad = registrarGestion(pr, { comentario: 'Radicada', nuevaActividadId: 'mutacion-radicada', datos: { numeroRadicadoMutacion: '2026-777', soporteMutacion: true } }, pr.analistaId ?? 'u-alejandra', USUARIOS, { hoyIso: H, tabla });
  ok(rad.escritura.numeroRadicadoMutacion === '2026-777' && rad.hitos.solicitudMutacion === H && rad.estado === 'FINALIZADO', 'Con el radicado: queda el número, la fecha de radicación (inicio de los 90 días) y estado FINALIZADO');
}

// 19. Alertas de catastro: radicación > 5 días hábiles desde el buen registro; mutación > 90 días calendario.
const norm = normasPorActividad(casos);
const base = (c: typeof casos[number]) => ({ alerta: 'Sin alerta' as const, alertaContacto: '', proxima: null, estacionado: 0, ans: { diasCalendario: 0, cerradoANS: true } });
const pend = structuredClone(casos.find((x) => x.hitos.envioBuenRegistro)!); pend.actividadId = 'pendiente-radicacion'; pend.estado = 'EN TRÁMITE'; pend.hitos.envioBuenRegistro = deDia(aDia(H) - 14);
ok(diagnosticar(pend, base(pend), norm, [], H).senales.some((s) => s.id === 'radicacion' && s.gravedad === 'critica'), `Radicación pendiente con buen registro de hace 2 semanas: alerta crítica (ANS ${TIEMPOS.ansRadicacion} días hábiles)`);
const mut = structuredClone(pend); mut.actividadId = 'mutacion-radicada'; mut.hitos.solicitudMutacion = deDia(aDia(H) - 100);
ok(diagnosticar(mut, base(mut), norm, [], H).senales.some((s) => s.id === 'mutacion90' && s.gravedad === 'critica'), 'Mutación radicada hace 100 días: seguimiento urgente');
mut.hitos.solicitudMutacion = deDia(aDia(H) - 40);
ok(diagnosticar(mut, base(mut), norm, [], H).senales.some((s) => s.id === 'mutacion90' && s.texto.includes('faltan 50')), 'Mutación radicada hace 40 días: muestra que faltan 50 para los 90');

// 20. Nuevo caso: contacto completo, opción de compra y gerente comercial obligatorios.
const errNuevo = validarNuevoCaso({ ...datos, prg: 'PRG_NUEVO_1', contactos: [{ nombre: 'Ana', correo: '', telefono: '' }], opcionCompra: 0, comerciales: [] }, casos, H);
ok(!!errNuevo.contactos && !!errNuevo.opcionCompra && !!errNuevo.comerciales, 'Nuevo caso sin correo/teléfono, opción de compra ni gerente: no se deja crear');

// 21. Metas: la sugerida es realista (promedio + 10 %, con tope en lo logrado del mes + lo que hay en fábrica).
for (const u of USUARIOS.filter((x) => x.grupo)) { const s = sugerirMeta(casos, u, USUARIOS, H.slice(0, 7)); if (s.fabrica) ok(s.sugerida >= 1 && s.sugerida <= Math.max(1, Math.round(s.promedio * 1.1)), `Meta sugerida de ${u.nombre}: ${s.sugerida} (fábrica ${s.fabrica}, promedio ${s.promedio})`); }

// 22. Repositorio documental: quién carga/revisa y avisos antes de avanzar.
const docCaso = structuredClone(casos.find((x) => x.actividadId === 'elaboracion-minuta')!); docCaso.documentos = docCaso.documentos.filter((d) => d.tipo !== 'minuta');
ok(faltanParaPasar(docCaso, 'seguimiento-entrega-minuta').some((t) => t.id === 'minuta'), 'Pasar a «Seguimiento entrega minuta» sin la minuta cargada genera aviso');
const uC = USUARIOS.find((u) => u.id === 'u-sarita')!, uJ = USUARIOS.find((u) => u.id === 'u-abogado1')!, uCat = USUARIOS.find((u) => u.id === 'u-alejandra')!;
ok(puedeCargar(TIPO_DOC['cedulas'], uC) && !puedeRevisar(TIPO_DOC['cedulas'], uC) && puedeRevisar(TIPO_DOC['cedulas'], uJ), 'Documentos del locatario: los carga contacto y los revisa jurídico');
ok(puedeCargar(TIPO_DOC['soporte-mutacion'], uCat) && !puedeCargar(TIPO_DOC['soporte-mutacion'], uC), 'Soporte de radicación: lo carga catastro, no contacto');
ok(TIPOS_DOCUMENTO.filter((t) => t.revisa).every((t) => t.criterios.length > 0), 'Todo documento que se revisa tiene checklist');

// 23. Etapa Bizagi, facturación, plantillas y formatos (ajustes 28-oct, tarde).
ok(ACTIVIDADES.every((a) => (ETAPAS_BIZAGI as readonly string[]).includes(etapaBizagi(a.id))) && etapaBizagi('registro-ep') === 'Escritura pública registrada' && etapaBizagi('pago-rentas') === 'Seguimiento firma locatario' && etapaBizagi('autorizacion-propietario') === 'Mutación catastral', 'Toda actividad tiene etapa Bizagi según la tabla de correlación');
const aReg = casos.find((x) => x.actividadId === 'pago-rentas' && x.estado === 'EN TRÁMITE');
if (aReg) { const r = registrarGestion(aReg, { comentario: 'Ingresa a registro', nuevaActividadId: 'registro-ep', datos: { turno: 'T-1' } }, 'u-erika', USUARIOS, { hoyIso: H, tabla, tarifa: tarifaPara(H) }); ok(r.honorarios === 1261200, 'Al llegar a Seguimiento registro EP se causa la tarifa de $1.261.200 antes de IVA'); }
const conCorreo = casos.find((x) => x.actividadId === 'contacto-ok' && x.contactos[0]?.correo)!;
const correo1 = armarCorreo('P1', conCorreo), correo4 = armarCorreo('P4', conCorreo);
ok(correo1.cuerpo.includes('finalizacionesinmuebles@gomezpinedaabogados.com') && correo1.cuerpo.includes('7:30') && correo1.cuerpo.includes('Celular: 300 9136184') && correo1.adjuntos.length === 3 && correo1.asunto.startsWith('FELICITACIONES! - FINALIZACIÓN LEASING - SOLICITUD DOCUMENTOS CONTRATO') && correo1.cuerpo.includes('¿En qué momento del proceso estás?'), 'Plantilla 1 real: asunto del hilo, 3 adjuntos, «¿En qué momento del proceso estás?», correo de finalizaciones, celular 300 9136184 y horario 7:30');
ok(correo4.cuerpo.includes('treinta (30) días'), 'Plantilla 4 incluye la nota de vigencia de 30 días');
const JSZip = (await import('jszip')).default;
const ter = { ...conCorreo, transferenciaTercero: true, adquiriente: 'COMPRADORA DE PRUEBA S.A.S.' };
const docx = await JSZip.loadAsync(instruccionIrrevocableBytes()); const dxml = await docx.file('word/document.xml')!.async('string');
ok(!dxml.includes(ter.matricula) && !dxml.includes('COMPRADORA DE PRUEBA') && /[Xx]{4,5}/.test(dxml) && armarCorreo('P1', ter).adjuntos.some((a) => a.startsWith('FORMATO transferencia a tercero')), 'Instrucción irrevocable: se adjunta el original sin prellenar (la llena el cliente)');
const xls = await JSZip.loadAsync(await formatoInformacionBasicaBytes(conCorreo)); const sx = await xls.file('xl/worksheets/sheet1.xml')!.async('string');
ok(sx.includes(conCorreo.documento) && sx.includes(conCorreo.contratos[0]), 'Formato de información básica prediligenciado (documento y contrato)');

// 24. Contacto: el contrato sigue con la misma analista en toda la etapa (ida y vuelta) hasta escrituración.
{
  const cs = casos.find((x) => x.estado === 'EN TRÁMITE' && esElegible(x.estado, x.actividadId) && x.analistaId && USUARIOS.find((u) => u.id === x.analistaId)?.grupo === 'CONTACTO')!;
  const duena = cs.analistaId;
  const ruta = ['segundo-contacto', 'contacto-no-efectivo', 'contacto-ok', 'docs-incompletos', 'validacion-documentos', 'docs-incompletos', 'listas-control'];
  let x = cs; const quienes: (string | null)[] = [];
  for (const act of ruta) { x = registrarGestion(x, { comentario: `Pasa a ${act}`, nuevaActividadId: act, docsFaltantes: act === 'docs-incompletos' ? ['cedulas'] : undefined }, x.analistaId ?? 'u-coord', USUARIOS, { hoyIso: H, tabla }); quienes.push(x.analistaId); }
  const enContacto = ruta.map((a, i) => [a, quienes[i]] as const).filter(([a]) => a !== 'validacion-documentos');
  ok(enContacto.every(([, q]) => q === duena), `Contacto: el contrato sigue con ${duena} en las ${enContacto.length} actividades de contacto (también al volver de validación)`);
  ok(USUARIOS.find((u) => u.id === quienes[ruta.indexOf('validacion-documentos')])?.grupo === 'JURIDICO', 'Validación de documentos la hace jurídico y al volver a documentos incompletos regresa a la misma analista');
  const esc = registrarGestion({ ...x, escritura: { ...x.escritura, listasEstado: undefined } }, { comentario: 'Documentos completos', nuevaActividadId: 'elaboracion-minuta' }, 'u-coord', USUARIOS, { hoyIso: H, tabla });
  ok(USUARIOS.find((u) => u.id === esc.analistaId)?.grupo === 'JURIDICO', 'Al pasar a escrituración (elaboración de minuta) sale de la analista de contacto');
}

// 25. Llamada agendada a pedido del locatario.
ok(casos.filter((x) => x.agenda?.length).length > 10, `Agenda de ejemplo: ${casos.filter((x) => x.agenda?.length).length} casos con llamadas (${casos.filter((x) => x.llamadaAgendada).length} pendientes)`);
{
  const cs = casos.find((x) => x.estado === 'EN TRÁMITE' && x.actividadId === 'contacto-ok')!;
  const dia = deDia(aDia(H) + 7); const diaHabil = [0, 1, 2, 3].map((i) => deDia(aDia(dia) + i)).find((d) => !validarGestion(cs, { comentario: 'x', agendarLlamada: { fecha: d, franja: 'Mañana' } }, H))!;
  ok(!!validarGestion(cs, { comentario: 'x', agendarLlamada: { fecha: deDia(aDia(H) - 1), franja: 'Mañana' } }, H), 'Agenda: no permite una fecha pasada');
  ok(!!validarGestion(cs, { comentario: 'x', agendarLlamada: { fecha: deDia(aDia(H) + 45), franja: 'Mañana' } }, H), 'Agenda: máximo 30 días');
  const ag = registrarGestion(cs, { comentario: 'Está reuniendo los paz y salvos; pide que lo llamen', agendarLlamada: { fecha: diaHabil, franja: 'Tarde' } }, cs.analistaId!, USUARIOS, { hoyIso: H, tabla });
  const dAg = (c: typeof ag, hoyX: string) => diagnosticar(c, { ...base(c), proxima: proximaGestion(c), alertaContacto: '' } as never, {}, [], hoyX);
  ok(proximaGestion(ag) === diaHabil && dAg(ag, H).nivel !== 'vencido', 'Agenda: la fecha acordada es la próxima gestión y el caso no queda vencido antes');
  ok(dAg(ag, diaHabil).senales.some((s) => s.id === 'agendada' && s.gravedad === 'alta') && enCola(dAg(ag, diaHabil)), 'Agenda: ese día aparece como «Llamada agendada» en la cola de la analista');
  ok(dAg(ag, deDia(aDia(diaHabil) + 1)).senales.some((s) => s.id === 'agendada' && s.gravedad === 'critica'), 'Agenda: si pasa el día sin gestión queda como alerta crítica');
  const antes2 = registrarGestion(ag, { comentario: 'Correo de seguimiento' }, cs.analistaId!, USUARIOS, { hoyIso: H, tabla });
  ok(!!antes2.llamadaAgendada, 'Agenda: una gestión antes del día no la cierra');
  const sinMarca = registrarGestion(ag, { comentario: 'Correo' }, cs.analistaId!, USUARIOS, { hoyIso: diaHabil, tabla });
  ok(!!sinMarca.llamadaAgendada, 'Agenda: una gestión sin marcar «Realicé la llamada» no la cumple');
  const cumplida = registrarGestion(ag, { comentario: 'Se llamó', llamadaRealizada: true }, cs.analistaId!, USUARIOS, { hoyIso: diaHabil, tabla });
  ok(!cumplida.llamadaAgendada && cumplida.agenda?.some((x) => x.estado === 'REALIZADA' && x.cerradaEl === diaHabil), 'Agenda: al marcar «Realicé la llamada» queda cumplida en el historial');
  const repro = registrarGestion(ag, { comentario: 'Pidió otro día', agendarLlamada: { fecha: diaHabil, franja: 'Mañana' } }, cs.analistaId!, USUARIOS, { hoyIso: H, tabla });
  ok((repro.agenda?.filter((x) => x.estado === 'REPROGRAMADA').length ?? 0) >= 1 && repro.agenda?.filter((x) => x.estado === 'PENDIENTE').length === 1, 'Agenda: reprogramar deja la anterior como reprogramada y una sola pendiente');
}

// 25b. Primer contacto = correo inicial (Anexo Operativo, 2 días hábiles).
{
  const sinCorreo = { ...casos.find((x) => x.estado === 'EN TRÁMITE' && esElegible(x.estado, x.actividadId))!, hitos: {} };
  const conP1 = registrarGestion(sinCorreo, { comentario: 'Se envía la notificación inicial', notificacion: { plantilla: 'P1', asunto: 'x', para: ['a@b.co'], adjuntos: [] } }, 'u-sarita', USUARIOS, { hoyIso: H, tabla });
  ok(conP1.hitos.notificacionInicial === H, 'Primer contacto: enviar la plantilla 1 registra la fecha de notificación inicial (no queda «primer contacto vencido»)');
}

// 25c. Pre-revisión automática de documentos (la abogada solo ve excepciones).
{
  const cs = casos.find((x) => x.estado === 'EN TRÁMITE' && x.actividadId === 'contacto-ok')!;
  const doc = { id: 'dx', tipo: 'ctl-transferencia', nombreArchivo: 'ctl.pdf', tamanoKb: 100, origen: 'PORTAL' as const, cargadoPor: 'portal', fechaCarga: H, estado: 'POR REVISAR' as const };
  const bien = { tipoDetectado: 'ctl-transferencia', confianza: 0.95, fechaExpedicion: H, matricula: cs.matricula, limitaciones: [] };
  const crit = TIPO_DOC['ctl-transferencia'].criterios;
  const ok1 = aplicarPrerevision(doc, cs, bien, 'SIMULADA', crit);
  ok(ok1.prerevision?.resultado === 'PRE-APROBADO' && (ok1.estado === 'REVISADO' || ok1.prerevision.muestraControl), 'Pre-revisión: un CTL vigente, de la matrícula y sin limitaciones queda pre-aprobado sin abogada');
  const vencido = aplicarPrerevision(doc, cs, { ...bien, fechaExpedicion: deDia(aDia(H) - 45) }, 'SIMULADA', crit);
  ok(vencido.prerevision?.resultado === 'DEVUELTO' && vencido.estado === 'FALTA' && !!vencido.observacion?.includes('45 días'), 'Pre-revisión: un CTL de 45 días se devuelve al locatario con el motivo (sin abogada)');
  const otraMat = aplicarPrerevision(doc, cs, { ...bien, matricula: '999-1' }, 'SIMULADA', crit);
  ok(otraMat.prerevision?.resultado === 'EXCEPCION' && otraMat.estado === 'POR REVISAR', 'Pre-revisión: si la matrícula no coincide pasa a la abogada como excepción');
  const hip = aplicarPrerevision(doc, cs, { ...bien, limitaciones: ['Embargo'] }, 'SIMULADA', crit);
  ok(hip.prerevision?.resultado === 'EXCEPCION', 'Pre-revisión: un CTL con embargo o hipoteca pasa a la abogada');
  const acta = aplicarPrerevision({ ...doc, tipo: 'acta-junta' }, cs, { ...bien, tipoDetectado: 'acta-junta' }, 'SIMULADA', []);
  ok(acta.prerevision?.resultado === 'EXCEPCION', 'Pre-revisión: el acta de junta siempre la revisa la abogada (criterio jurídico)');
  const minuta = aplicarPrerevision({ ...doc, tipo: 'minuta' }, cs, bien, 'SIMULADA', []);
  ok(!minuta.prerevision && minuta.estado === 'POR REVISAR', 'Pre-revisión: documentos que elabora GPA (minuta) no se pre-revisan');
}

// 25d. Escalar al banco: la alerta sigue mientras no se escale (no solo la semana 1) y se apaga al marcar «Escalé al banco».
{
  const base0 = casos.find((x) => x.estado === 'EN TRÁMITE' && x.actividadId === 'contacto-no-efectivo')!;
  const c3 = { ...base0, hitos: { notificacionInicial: deDia(aDia(H) - 21) } as typeof base0.hitos };
  ok(alertaContacto(c3, H) === 'Escalar al banco' || alertaContacto(c3, H) === 'Caso crítico sin escalar', 'Escalar al banco: con 2+ semanas sin contacto y sin escalar, la alerta sigue activa');
  const esc = registrarGestion(c3, { comentario: 'Se escala a finainmu pidiendo datos actualizados', escaladoBanco: true }, 'u-sarita', USUARIOS, { hoyIso: H, tabla });
  ok(esc.hitos.notifBancoContactabilidad === H && !['Escalar al banco', 'Caso crítico sin escalar'].includes(alertaContacto(esc, H)), 'Escalar al banco: al marcarlo queda la fecha y se apaga la alerta');
  // Fecha de Bizagi: se registra y, vencida, genera alerta en la cola.
  const bz = registrarGestion(base0, { comentario: 'Gestión copiada en Bizagi', proximaBizagi: H }, 'u-sarita', USUARIOS, { hoyIso: H, tabla });
  const dBz = diagnosticar({ ...bz, proximaGestionBizagi: deDia(aDia(H) - 3) }, { ...base({} as never), proxima: proximaGestion(bz), alertaContacto: '' } as never, {}, [], H);
  ok(bz.proximaGestionBizagi === H && dBz.senales.some((s) => s.id === 'bizagi' && s.gravedad === 'critica') && enCola(dBz), 'Bizagi: la próxima gestión de Bizagi se registra y, si vence, aparece como alerta en la cola');
}

// 25d-bis. Tipificaciones y observación automática.
{
  const b = casos.find((x) => x.estado === 'EN TRÁMITE' && x.actividadId === 'validacion-documentos') ?? casos.find((x) => x.estado === 'EN TRÁMITE' && x.actividadId === 'contacto-ok')!;
  const coment = observacionAutomatica({ actividad: 'docs-incompletos', docsFaltantes: ['cedulas'] });
  ok(validarGestion(b, { comentario: coment, nuevaActividadId: 'docs-incompletos' }, H) === 'Selecciona cuál documento hace falta.', 'Tipificación: Documentos incompletos exige elegir el documento');
  const di = registrarGestion(b, { comentario: coment, nuevaActividadId: 'docs-incompletos', docsFaltantes: ['cedulas'] }, 'u-sarita', USUARIOS, { hoyIso: H, tabla });
  ok(di.docsIncompletos?.[0] === 'cedulas' && di.gestiones.at(-1)?.tipificacion?.tipo === 'DOCS_INCOMPLETOS' && coment.includes('Faltan: '), 'Tipificación: el documento queda en el caso y en la trazabilidad sin digitarlo');
  ok(armarCorreo('P4', di).cuerpo.includes(TIPO_DOC.cedulas.nombre), 'Tipificación: la Plantilla P4 lista el documento elegido');
  const sale = registrarGestion(di, { comentario: 'Documentos recibidos', nuevaActividadId: 'validacion-documentos' }, 'u-sarita', USUARIOS, { hoyIso: H, tabla });
  ok(!sale.docsIncompletos, 'Tipificación: al salir de Documentos incompletos se limpia la lista');
  const c = casos.find((x) => x.estado === 'EN TRÁMITE' && actividadesPermitidas(x.actividadId).etapa.includes('escalado-banco'))!;
  ok(!!validarGestion(c, { comentario: 'x', nuevaActividadId: 'escalado-banco' }, H), 'Tipificación: Escalado al banco exige el motivo');
  ok(!!errorEscalamiento({ motivo: 'AMPLIAR_PLAZO' }, H) && !!errorEscalamiento({ motivo: 'NO_EN_MERCURIO' }, H) && !errorEscalamiento({ motivo: 'DESISTE_PROCESO' }, H), 'Tipificación: ampliar plazo pide fecha y Mercurio pide qué documentos');
  const diaPlazo = sumarHabiles(H, 3);
  const esc = registrarGestion(c, { comentario: 'Escalado', nuevaActividadId: 'escalado-banco', escalamiento: { motivo: 'AMPLIAR_PLAZO', fechaPlazo: diaPlazo } }, 'u-sarita', USUARIOS, { hoyIso: H, tabla });
  ok(esc.gestiones.at(-1)?.avisoBanco?.tipo === 'ESCALAMIENTO' && esc.gestiones.at(-1)?.tipificacion?.detalle.includes('ampliar plazo') === true && proximaGestion(esc) === diaPlazo, 'Tipificación: ampliar plazo deja el motivo, el aviso al banco y la fecha de seguimiento');
  const plazoLargo = sumarHabiles(H, 30);
  ok(proximaGestion(registrarGestion(c, { comentario: 'Escalado', nuevaActividadId: 'escalado-banco', escalamiento: { motivo: 'AMPLIAR_PLAZO', fechaPlazo: plazoLargo } }, 'u-sarita', USUARIOS, { hoyIso: H, tabla })) === plazoLargo, 'Tipificación: el plazo manda aunque sea más lejos que el seguimiento automático');
  {
    const traz = [{ fecha: '2026-03-10', texto: 'Se envia correo de notificacion al locatario' }, { fecha: '2026-04-20', texto: 'Se recibe minuta de notaria' }];
    const dudas = revisarFechas('2026-03-01', { notificacionInicial: '2026-02-20', contactoEfectivo: '2026-03-15', finValidacionDocs: '2026-08-01', finElaboracionMinuta: '2026-04-01', envioMinutaNotaria: '2026-04-05', finFirmaLocatario: '2026-05-01' }, traz, '2026-10-01');
    const ini = dudas.find((d) => d.hito === 'notificacionInicial');
    ok(ini?.tipo === 'ANTES_ASIGNACION' && ini.propuesta === '2026-03-10' && ini.fuente === 'TRAZABILIDAD', 'Fechas: una fecha antes de la asignación se propone desde la trazabilidad');
    ok(dudas.find((d) => d.hito === 'finValidacionDocs')?.tipo === 'DESORDEN' && dudas.every((d) => d.hito === 'notificacionInicial' || d.hito === 'finValidacionDocs'), 'Fechas: solo se marca lo que rompe la secuencia');
    ok(revisarFechas('2026-03-01', { notificacionInicial: '2026-03-02', contactoEfectivo: '2026-03-05' }, [], '2026-10-01').length === 0, 'Fechas: si todo cuadra no hay nada que revisar');
    const inv = revisarFechas('2026-03-01', { notificacionInicial: '2026-02-05', contactoEfectivo: '2026-06-01' }, [], '2026-10-01')[0];
    ok(inv.propuesta === '2026-05-02' && inv.fuente === 'DIA_MES', 'Fechas: propone día y mes invertidos cuando cabe');
    const sin = revisarFechas('2026-03-01', { notificacionInicial: '2026-02-25' }, [], '2026-10-01')[0];
    ok(!sin.propuesta, 'Fechas: sin evidencia no inventa la fecha');
    const base = { ...c, fechaAsignacion: '2026-03-01', actividadId: 'contacto-ok', hitos: { notificacionInicial: '2026-02-20', contactoEfectivo: '2026-03-15' }, historial: [{ actividadId: 'contacto-inicial', responsable: 'LOCATARIO', entrada: '2026-03-01', salida: '2026-03-15', analistaId: null }, { actividadId: 'contacto-ok', responsable: 'LOCATARIO', entrada: '2026-03-15', salida: null, analistaId: 'u-sarita' }], historialBase: 2, gestiones: [], revisionFechas: revisarFechas('2026-03-01', { notificacionInicial: '2026-02-20', contactoEfectivo: '2026-03-15' }, traz, '2026-10-01') } as never as typeof caso;
    ok(base.hitos.notificacionInicial === '2026-02-20' && !base.revisionFechas![0].resolucion, 'Fechas: hasta aprobarse, la fecha sigue como en la base');
    const r1 = resolverDudas(base, [{ id: 'notificacionInicial', accion: 'PROPUESTA' }], 'u-coord', '2026-10-01T09:00');
    ok(r1.hitos.notificacionInicial === '2026-03-10' && r1.revisionFechas![0].original === '2026-02-20' && r1.revisionFechas![0].resolucion?.porId === 'u-coord' && r1.gestiones.at(-1)!.comentario.includes('20-02-2026 → 10-03-2026'), 'Fechas: al aprobar cambia, conserva el original y deja registro');
    const r2 = resolverDudas(base, [{ id: 'notificacionInicial', accion: 'ORIGINAL' }], 'u-coord', '2026-10-01T09:00');
    ok(r2.hitos.notificacionInicial === '2026-02-20' && !!r2.revisionFechas![0].resolucion, 'Fechas: mantener deja la fecha de la base y queda decidida');
    const r3 = resolverDudas(r1, [{ id: 'notificacionInicial', accion: 'ORIGINAL' }], 'u-otro', '2026-10-02T09:00');
    ok(r3.hitos.notificacionInicial === '2026-03-10', 'Fechas: lo decidido no se vuelve a cambiar');
    const conPost = { ...base, historial: [...base.historial.slice(0, 1), { ...base.historial[1], salida: '2026-09-01' }, { actividadId: 'validacion-documentos', responsable: 'GPA', entrada: '2026-09-01', salida: null, analistaId: 'u-sarita' }], actividadId: 'validacion-documentos' } as never as typeof caso;
    const r4 = resolverDudas(conPost, [{ id: 'notificacionInicial', accion: 'PROPUESTA' }], 'u-coord', '2026-10-01T09:00');
    ok(r4.historial.at(-1)!.actividadId === 'validacion-documentos' && r4.historial.at(-1)!.salida === null, 'Fechas: aprobar no daña lo gestionado después del cargue');
  }
  ok(textoEscalamiento({ motivo: 'NO_EN_MERCURIO', documentosBanco: ['Contrato', 'Escritura'] }).includes('Contrato, Escritura'), 'Tipificación: Mercurio admite varios documentos');
  ok(!!errorEscalamiento({ motivo: 'OTRO' }, H) && !errorEscalamiento({ motivo: 'OTRO', otroMotivo: 'Revisar valor' }, H) && textoEscalamiento({ motivo: 'OTRO', otroMotivo: 'Revisar valor' }) === 'Otro motivo: Revisar valor', 'Tipificación: Otro motivo exige escribirlo y queda en el texto');
  const sinAviso = registrarGestion(c, { comentario: 'x', nuevaActividadId: 'escalado-banco', escalamiento: { motivo: 'OTRO', otroMotivo: 'Revisar valor' } }, 'u-sarita', USUARIOS, { hoyIso: H, tabla }).gestiones.at(-1)!;
  const desistir = registrarGestion(c, { comentario: 'x', nuevaActividadId: 'escalado-banco', escalamiento: { motivo: 'DESISTE_PROCESO' } }, 'u-sarita', USUARIOS, { hoyIso: H, tabla }).gestiones.at(-1)!;
  ok(!sinAviso.avisoBanco && desistir.avisoBanco?.asunto.startsWith('VALIDACIÓN DE DESISTIMIENTO') === true, 'Escalado: Otro motivo queda en la trazabilidad sin aviso; Locatario desiste sale con aviso al banco para su validación');
  ok(['AMPLIAR_PLAZO', 'ACTUALIZAR_CORREO', 'ACTUALIZAR_TELEFONO', 'ACTUALIZAR_AMBOS', 'NO_EN_MERCURIO'].every((m) => avisaAlBanco(m as MotivoEscalado)), 'Escalado: Mercurio, datos y ampliar plazo sí avisan a Marbel y Michael');
  const des = revisarFechas('2026-03-01', { notificacionInicial: '2026-03-02', contactoEfectivo: '2026-03-05', finRegistro: '2026-06-01' }, [], '2026-10-01', {}, '2026-04-01');
  ok(des.length === 1 && des[0].hito === 'finRegistro', 'Desistido: se revisa hasta la fecha de desistimiento y avisa lo que quede después');
  ok(revisarFechas('2026-03-01', { notificacionInicial: '2026-03-02', contactoEfectivo: '2026-03-05' }, [], '2026-10-01', {}, '2026-04-01').length === 0, 'Desistido: no pide el resto de la secuencia');
  ok(casos.filter((x) => x.estado === 'DESISTIDO' && x.fechaCierre).every((x) => Object.values(x.hitos).every((f) => !f || f <= x.fechaCierre!)), 'Desistido: en los datos de prueba ninguna fecha va después del desistimiento');
  ok(!motivosDeEtapa(false).some((m) => m.id === 'NO_EN_MERCURIO') && motivosDeEtapa(true).some((m) => m.id === 'NO_EN_MERCURIO'), 'Tipificación: Mercurio solo en contacto');
  ok(ETAPAS.every((et) => ACTIVIDADES.some((a) => a.etapa === et && a.nombre === 'Escalado al banco')), 'Escalado al banco existe en todas las etapas');
  ok(ACTIVIDADES.filter((a) => a.id !== 'mutacion-finalizada' && !esEscalado(a.id)).every((a) => actividadesPermitidas(a.id).etapa.includes(escaladoDeEtapa(a.id))), 'Se puede escalar desde cualquier actividad sin salir de la etapa');
  const enMinuta = casos.find((x) => x.actividadId === 'elaboracion-minuta' && x.estado === 'EN TRÁMITE')!;
  const minEsc = registrarGestion(enMinuta, { comentario: 'x', nuevaActividadId: 'escalado-banco-escrituracion', escalamiento: { motivo: 'DESISTE_PROCESO' } }, 'u-sarita', USUARIOS, { hoyIso: H, tabla });
  ok(ACT[minEsc.actividadId].etapa === 'ESCRITURACIÓN' && minEsc.hitos.finElaboracionMinuta === enMinuta.hitos.finElaboracionMinuta, 'Escalar no cambia la etapa ni marca como terminada la actividad');
  ok(!!validarGestion(c, { comentario: 'x', nuevaActividadId: 'ilocalizado' }, H) && !validarGestion(c, { comentario: 'x', nuevaActividadId: 'ilocalizado', tipificacionIlocalizado: 'NO_CONTESTA' }, H), 'Ilocalizado exige tipificación');
  ok(TIPIFICACION_ILOCALIZADO.length === 8 && !TIPIFICACION_ILOCALIZADO.some((r) => r.grupo === 'Contacto logrado'), 'Ilocalizado usa la misma lista, sin los que lograron contacto');
  let bloqueado = false;
  try { registrarGestion(c, { comentario: 'x', nuevoEstado: 'DESISTIDO', motivo: 'y' }, 'u-sarita', USUARIOS, { hoyIso: H, tabla }); } catch { bloqueado = true; }
  ok(bloqueado, 'El analista no puede desistir: solo con confirmación del banco');
  ok(actividadesPermitidas('pago-rentas').etapa.includes('programacion-funcionario') && actividadesPermitidas('buen-registro').siguienteEtapa.includes('pendiente-radicacion'), 'Corresponsal desde Pago de Rentas y Buen Registro directo a Pendiente Radicación');
  ok(['autorizacion-propietario', 'compra-ctl', 'primer-vobo', 'segundo-vobo', 'novedades-registro', 'doc-mutacion', 'listas-control', 'validacion-juridica', 'ilocalizado', 'programacion-funcionario', 'escalado-banco-registro'].every((id) => !!vistaInternaPortal(id)) && !vistaInternaPortal('contacto-ok'), 'Portal: lo interno no muestra su nombre real');
  const conPlazo = registrarGestion(c, { comentario: 'Pide plazo', contacto: { resultado: 'SOLICITA_PLAZO_MAYOR_5', intento: 1, franja: 'Mañana', fechaCompromiso: H } }, 'u-sarita', USUARIOS, { hoyIso: H, tabla });
  ok(escalamientoSugerido(conPlazo)?.motivo === 'AMPLIAR_PLAZO' && escalamientoSugerido(conPlazo)?.fechaPlazo === H, 'Tipificación: si el locatario pidió plazo, el motivo llega sugerido con su fecha');
  const g = (fecha: string, comentario: string, interno = false) => ({ id: fecha, fecha, usuarioId: 'u', comentario, actividadAnterior: null, actividadNueva: null, origen: 'GPA', interno }) as never;
  const t = { gestiones: [g('2026-10-01T08:00', 'primero'), g('2026-10-03T08:00', 'tercero', true), g('2026-10-02T08:00', 'segundo')] };
  ok(ultimoComentario(t)?.comentario === 'tercero' && ultimoComentario(t, false)?.comentario === 'segundo', 'Tablas: último comentario; el banco no ve los internos');
  const cd = structuredClone(b); const n0 = cd.gestiones.length;
  const gd = { id: 'd', fecha: `${H}T08:00`, usuarioId: 'portal', actividadAnterior: null, actividadNueva: null, origen: 'PORTAL' } as const;
  unirDocumento(cd, gd, 'El locatario adjuntó desde el portal', 'Cédulas'); unirDocumento(cd, gd, 'El locatario adjuntó desde el portal', 'CTL');
  ok(cd.gestiones.length === n0 + 1 && cd.gestiones.at(-1)?.comentario === 'El locatario adjuntó desde el portal: Cédulas; CTL.', 'Trazabilidad: varios documentos del mismo día quedan en un solo comentario');
  const tz = trazabilidadCompleta(t, true, () => 'Ana').split('\n');
  ok(tz.length === 3 && tz[0].endsWith('tercero') && tz[2].endsWith('primero'), 'Informes: toda la trazabilidad en una casilla, la más reciente primero');
  ok(!trazabilidadCompleta(t, false, () => 'Ana').includes('tercero'), 'Informes: el del banco no incluye comentarios internos');
  const largo = trazabilidadCompleta({ gestiones: Array.from({ length: 900 }, (_, i) => g(`2026-${String(1 + (i % 12)).padStart(2, '0')}-01T${String(i % 24).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}`, 'x'.repeat(60))) }, true, () => 'Ana');
  ok(largo.length <= 32767 && largo.includes('más antigua'), 'Informes: si supera el límite de Excel conserva lo más reciente y lo avisa');
}

// 25e. Orden de gestión por contrato: franja de atraso primero; dentro de ella, más PRG primero.
{
  const mk = (cod: string, k: string) => ({ ...casos[0], codigo: cod, contratos: [k] });
  const A = mk('A1', '1'), B = [mk('B1', '2'), mk('B2', '2'), mk('B3', '2')], C = [mk('C1', '3'), mk('C2', '3')];
  const dg = new Map<string, ReturnType<typeof diagnosticar>>();
  const pon = (c: { codigo: string }, nivel: 'vencido' | 'al-dia', dias: number) => dg.set(c.codigo, { codigo: c.codigo, nivel, titular: '', diasAtraso: dias, queHacer: '', senales: [], siguientes: [], puntaje: 0 });
  pon(A, 'vencido', 20); B.forEach((x) => pon(x, 'vencido', 19)); C.forEach((x) => pon(x, 'vencido', 19));
  const orden = ordenGestion([...C, ...B, A], dg).map((g) => g.contrato);
  ok(orden.join() === '2,3,1', `Orden: dentro de la misma franja va el de más PRG, aunque tenga menos atraso (${orden.join(' → ')})`);
  const D = mk('D1', '4'), E = Array.from({ length: 20 }, (_, i) => mk(`E${i}`, '5')), F2 = mk('F1', '6');
  pon(D, 'vencido', 11); E.forEach((x) => pon(x, 'vencido', 10)); pon(F2, 'vencido', 12);
  ok(ordenGestion([...E, D, F2], dg).map((g) => g.contrato).join() === '6,4,5', 'Orden: una franja más vencida va primero aunque tenga 1 PRG; a igual PRG, el más vencido');
  TIEMPOS.franjaAtraso2 = 9;
  ok(ordenGestion([...E, D], dg).map((g) => g.contrato).join() === '5,4', 'Orden: al editar las franjas cambia el resultado');
  TIEMPOS.franjaAtraso2 = 10;
}

// 25f. Creación: Mercurio y destinatarios de la solicitud de documentos.
{
  const cs = casos.find((x) => x.contactos.some((k) => k.correo))!;
  const p1 = armarCorreo('P1', cs, {}, { comercial: ['comercial@banco.co'] });
  ok(p1.para.includes('comercial@banco.co') && p1.cc.includes('finalizacionesinmuebles@gomezpinedaabogados.com') && p1.para.some((x) => cs.contactos.some((k) => k.correo === x)), 'Solicitud de documentos: va al cliente y al comercial del banco, con copia a finalizaciones');
  const sinEsc = { ...cs, mercurio: { contrato: true, escritura: false, anexo: true, cesion: null } };
  ok(faltantesMercurio(sinEsc).length === 1 && armarCorreo('PM', sinEsc).cuerpo.includes('Escritura'), 'Mercurio: si falta la escritura se arma el aviso al banco (Marbel y Michael) con lo que falta');
  ok(faltantesMercurio({ ...cs, mercurio: { contrato: true, escritura: true, anexo: true, cesion: null } }).length === 0, 'Mercurio: con todo descargado (cesión no aplica) no se avisa al banco');
}

// 26. Motor predictivo.
{
  const m = entrenarModelo(casos);
  ok(m.muestra > 20 && Object.keys(m.dur).length > 15, `Pronóstico: aprende de ${m.muestra} casos radicados y ${Object.keys(m.dur).length} actividades`);
  const abiertos = casos.filter((x) => x.estado === 'EN TRÁMITE' && !x.hitos.solicitudMutacion);
  const ps = abiertos.map((x) => [x, pronosticar(x, m, H)] as const).filter(([, p]) => p);
  ok(ps.length === abiertos.length && ps.every(([, p]) => aDia(p!.radicacionPesimista) >= aDia(p!.radicacionProbable) && aDia(p!.radicacionProbable) > aDia(H)), 'Pronóstico: todo caso abierto tiene fecha probable futura y la pesimista nunca es antes');
  const [x1] = ps.find(([x]) => x.actividadId === 'contacto-ok')!; const [x2] = ps.find(([x]) => x.actividadId === 'registro-ep')!;
  ok(pronosticar(x1, m, H)!.faltanHabiles > pronosticar(x2, m, H)!.faltanHabiles, 'Pronóstico: a un caso en contacto le falta más que a uno en registro');
  ok(!pronosticar(casos.find((x) => !!x.hitos.solicitudMutacion)!, m, H), 'Pronóstico: un caso ya radicado no se pronostica (su ANS está cerrado)');
}

// 27. Pronóstico de apoyo por persona y consultas jurídicas del portal (ajustes 29-oct).
{
  const conGrupo = USUARIOS.filter((u) => u.activo && u.grupo);
  const ps = conGrupo.map((u) => pronosticoApoyo(casos, u, USUARIOS, [], H)!);
  ok(ps.every((p) => p && p.ritmo >= 0 && p.metaProyectada >= p.logro && ['apoyo', 'gestion', 'atencion', 'ok'].includes(p.nivel)), `Apoyo: cada persona con equipo tiene pronóstico (${ps.filter((p) => p.nivel === 'apoyo').length} por sobrecarga, ${ps.filter((p) => p.nivel === 'gestion').length} por falta de gestión)`);
  const u0 = conGrupo[0];
  const sinRitmo = casos.map((x) => ({ ...x, historial: x.historial.map((t) => (t.analistaId === u0.id ? { ...t, salida: t.salida && aDia(t.salida) > aDia(H) - 28 ? deDia(aDia(H) - 60) : t.salida } : t)) }));
  const p0 = pronosticoApoyo(sinRitmo, u0, USUARIOS, [], H)!;
  ok(p0.activos === 0 || p0.nivel === 'apoyo' || p0.nivel === 'gestion', 'Apoyo: con casos activos y sin cerrar nada en 4 semanas, queda en alerta');
  const mitad = pronosticoApoyo(casos, { ...u0, horario: { fraccion: 0.5, dias: [1, 2, 3, 4, 5], entrada: '13:00', salida: '17:00' } }, USUARIOS, [], H)!;
  const completo = pronosticoApoyo(casos, u0, USUARIOS, [], H)!;
  ok(mitad.cargaRelativa > completo.cargaRelativa, 'Apoyo: a medio tiempo la misma carga pesa más (la jornada ajusta la capacidad)');
  ok(completo.atrasados.every((a, i, xs) => a.lleva > a.debia && (i === 0 || xs[i - 1].desfase >= a.desfase)), 'Apoyo: contratos desfasados con lo que debían durar y lo que llevan, del más desfasado al menos');
  const sarita = USUARIOS.find((u) => u.id === 'u-sarita')!;
  const sinGestion = casos.map((x) => ({ ...x, gestiones: x.gestiones.filter((g) => g.usuarioId !== sarita.id || aDia((g.fechaReal ?? g.fecha).slice(0, 10)) <= aDia(H) - 28) }));
  const pg = pronosticoApoyo(sinGestion, sarita, USUARIOS, [], H)!;
  ok(pg.gestionRelativa < 0.8 && (pg.nivel === 'gestion' || pg.nivel === 'atencion' || pg.nivel === 'ok'), `Apoyo: con carga normal y sin gestión reciente se clasifica como falta de gestión, no como sobrecarga (${pg.nivel})`);
  ok(tipoMotivo(MOTIVOS_LLAMADA.JURIDICA[0]) === 'JURIDICA' && tipoMotivo('Paz y salvos') === 'ANALISTA', 'Portal: las dudas de minuta/escritura van a jurídico; paz y salvos a la analista');
  const base = casos.find((x) => x.estado === 'EN TRÁMITE' && x.analistaId && ACT_[x.actividadId]?.grupo === 'CONTACTO')!;
  const conSol = { ...structuredClone(base), solicitudPortal: { fecha: H + 'T08:00:00', motivo: MOTIVOS_LLAMADA.JURIDICA[0], telefono: '3000000000', franja: 'Mañana', tipo: 'JURIDICA' as const } };
  const analista = USUARIOS.find((u) => u.id === base.analistaId)!;
  const abogada = USUARIOS.find((u) => u.rol === 'ABOGADO' || u.grupo === 'JURIDICO')!;
  const trasAnalista = registrarGestion(conSol, { comentario: 'Llamé' }, analista.id, USUARIOS, { hoyIso: H });
  ok(!!trasAnalista.solicitudPortal, 'Portal: una gestión de la analista no cierra la consulta jurídica');
  const trasAbogada = registrarGestion(conSol, { comentario: 'Resolví la duda de la minuta' }, abogada.id, USUARIOS, { hoyIso: H });
  ok(!trasAbogada.solicitudPortal, 'Portal: la consulta jurídica la cierra la gestión del equipo jurídico');
  ok(esJuridico(abogada) && !esJuridico(analista), 'Portal: la consulta jurídica llega a la abogada, no a la analista de contacto');
}

console.log(fallas ? `\n${fallas} pruebas FALLARON` : '\nTodas las pruebas pasaron');
// Clasificación automática (Torre de Control, 3-nov).
{
  const base: Caso = { ...nuevo, actividadId: 'contacto-inicial', estado: 'EN TRÁMITE', gestiones: [], contactos: [{ nombre: 'Prueba', correo: 'a@b.co', telefono: '3001234567' }], historial: [{ actividadId: 'contacto-inicial', responsable: 'GPA', analistaId: nuevo.analistaId, entrada: H, salida: null }] };
  const en = (actividadId: string, extra: Partial<Caso> = {}): Caso => ({ ...base, actividadId, historial: [{ actividadId, responsable: 'GPA', analistaId: nuevo.analistaId, entrada: H, salida: null }], ...extra });
  const llamar = (c: Caso, resultado: ResultadoContacto, n: number) => {
    let x = c;
    for (let i = 0; i < n; i++) x = registrarGestion(x, { comentario: 'Llamada', contacto: { resultado, intento: i + 1, franja: 'Mañana' } }, 'u-coord', USUARIOS, { hoyIso: H, fechaHora: `${H}T09:0${i}` });
    return x;
  };
  ok(clasificarLlamada(base, 'CONTACTO_EFECTIVO', undefined, H).actividad === 'contacto-ok', 'Confirmó recibido: pasa a Contacto Ok');
  const f3 = sumarHabiles(H, 3), f8 = sumarHabiles(H, 8);
  const comp = clasificarLlamada(base, 'COMPROMISO_DOCUMENTOS', f3, H);
  ok(comp.actividad === 'contacto-ok' && comp.proxima === f3, 'Acuerda fecha: Contacto Ok y seguimiento en esa fecha');
  ok(clasificarLlamada(en('contacto-ok'), 'COMPROMISO_DOCUMENTOS', f3, H).actividad === null, 'Ya en Contacto Ok: no cambia, solo el seguimiento');
  const largo = clasificarLlamada(base, 'COMPROMISO_DOCUMENTOS', f8, H);
  ok(largo.actividad === 'escalado-banco' && largo.escalamiento?.motivo === 'AMPLIAR_PLAZO' && largo.proxima === f8, 'Fecha a más de 5 días hábiles: escala por ampliar plazo');
  ok(clasificarLlamada(base, 'NO_CONTESTA', undefined, H).actividad === null, 'Primer intento sin contacto: sigue');
  ok(clasificarLlamada(llamar(base, 'NO_CONTESTA', 2), 'NO_CONTESTA', undefined, H).actividad === 'segundo-contacto', 'Contacto inicial, tercer intento: Segundo contacto');
  const seg = llamar(en('segundo-contacto'), 'NO_CONTESTA', 2);
  ok(clasificarLlamada(seg, 'BUZON_VOZ', undefined, H).actividad === 'contacto-no-efectivo', 'Segundo contacto, tercer intento: Contacto no efectivo');
  ok(clasificarLlamada(llamar(en('contacto-no-efectivo'), 'NO_CONTESTA', 2), 'NO_CONTESTA', undefined, H).actividad === null, 'Contacto no efectivo, tercer intento: sigue ahí (ilocalizado no es por reintentos)');
  const movido = registrarGestion(llamar(base, 'NO_CONTESTA', 2), { comentario: 'Llamada', nuevaActividadId: 'segundo-contacto', clasificacionAuto: true, contacto: { resultado: 'NO_CONTESTA', intento: 3, franja: 'Mañana' } }, 'u-coord', USUARIOS, { hoyIso: H, fechaHora: `${H}T09:03` });
  ok(intentosSinContactoEfectivo(movido) === 0 && movido.gestiones.at(-1)?.clasificadaSola === true, 'Al pasar de actividad el mismo día, la cuenta de intentos empieza de nuevo');
  ok(opcionesManuales(movido).anterior === 'contacto-inicial', 'Marcación manual: permite volver si la plataforma movió el caso');
  ok(opcionesManuales(base).sugeridas[0] === 'contacto-ok', 'Marcación manual: sugiere lo que sigue en el flujo');
  const malo = clasificarLlamada(base, 'TELEFONO_INVALIDO', undefined, H);
  ok(malo.actividad === 'escalado-banco' && malo.escalamiento?.motivo === 'ACTUALIZAR_TELEFONO', 'Teléfono malo sin otro número: escala con motivo');
  const conOtro: Caso = { ...base, contactos: [base.contactos[0], { nombre: 'Otro', correo: '', telefono: '3109876543' }] };
  ok(clasificarLlamada(conOtro, 'TELEFONO_INVALIDO', undefined, H).actividad === null, 'Teléfono malo con otro número: sigue');
  const sinAviso = registrarGestion(conOtro, { comentario: 'Llamada', contacto: { resultado: 'TELEFONO_INVALIDO', intento: 1, franja: 'Mañana' } }, 'u-coord', USUARIOS, { hoyIso: H });
  ok(!sinAviso.gestiones.at(-1)?.avisoBanco && !sinAviso.hitos.avisoDatosContactoBanco, 'Teléfono malo con otro número: no avisa al banco');
  ok(clasificarLlamada(conOtro, 'REBOTE_CORREO', undefined, H).escalamiento?.motivo === 'ACTUALIZAR_CORREO', 'Correo rebotado: escala aunque haya otro teléfono');
  const doc = (tipo: string, estado: Documento['estado'] = 'POR REVISAR'): Documento => ({ id: tipo, tipo, nombreArchivo: 'x.pdf', tamanoKb: 1, origen: 'GPA', cargadoPor: 'u', fechaCarga: H, estado });
  ok(clasificarPorDocumento(en('seguimiento-entrega-minuta'), 'minuta-notaria')?.actividad === 'primer-vobo', 'Minuta de notaría: Primer visto bueno');
  ok(clasificarPorDocumento(en('pago-rentas'), 'boleta-registro')?.actividad === 'registro-ep', 'Boleta: Seguimiento registro');
  ok(clasificarPorDocumento(en('registro-ep'), 'nota-devolutiva')?.actividad === 'novedades-registro', 'Nota devolutiva: Novedades de registro');
  ok(clasificarPorDocumento(en('registro-ep'), 'escritura-registrada')?.actividad === 'recuperacion-ep', 'Escritura registrada: Recuperación EP');
  ok(clasificarPorDocumento(en('firma-locatario'), 'minuta-notaria') === null, 'Un documento en otra actividad no mueve el caso');
  const tipos = documentosDelLocatario(base).filter((t) => t.obligatorio && !DOCS_DIFERIBLES.includes(t.id)).map((t) => t.id);
  ok(clasificarPorDocumento(en('contacto-ok', { documentos: tipos.slice(1).map((t) => doc(t)) }), tipos[1]) === null, 'Faltan obligatorios: no pasa a validación');
  ok(clasificarPorDocumento(en('contacto-ok', { documentos: tipos.map((t) => doc(t)) }), tipos[0])?.actividad === 'validacion-documentos', 'Todos los obligatorios: pasa a validación');
  ok(clasificarPorRevision(en('validacion-documentos', { documentos: tipos.map((t) => doc(t)) })) === null, 'Revisión sin terminar: no mueve');
  ok(clasificarPorRevision(en('validacion-documentos', { documentos: tipos.map((t) => doc(t, 'REVISADO')) }))?.actividad === 'elaboracion-minuta', 'Todo aprobado: Elaboración minuta');
  ok(clasificarPorRevision(en('validacion-documentos', { transferenciaTercero: true, documentos: [...documentosDelLocatario({ ...base, transferenciaTercero: true }).filter((t) => t.obligatorio && !DOCS_DIFERIBLES.includes(t.id)).map((t) => doc(t.id, 'REVISADO'))] }))?.actividad === 'listas-control', 'Todo aprobado con tercero: Listas de control');
  const rech = clasificarPorRevision(en('validacion-documentos', { documentos: tipos.map((t, i) => doc(t, i ? 'REVISADO' : 'RECHAZADO')) }));
  ok(rech?.actividad === 'docs-incompletos' && rech.docsFaltantes?.[0] === tipos[0], 'Algo rechazado: Documentos incompletos con ese documento');

  const obs1 = observacionAutomatica({ llamada: { resultado: 'NO_CONTESTA', intento: 2 }, plantilla: 'Plantilla P2', seguimiento: f3 });
  ok(obs1.includes('no contestó') && obs1.includes('reiteración de solicitud de documentos') && obs1.includes('Se reagenda el seguimiento') && obs1.indexOf('reiteración') < obs1.indexOf('reagenda'), 'Trazabilidad: no contestó, correo de reiteración y se reagenda');
  const obs2 = observacionAutomatica({ llamada: { resultado: 'SOLICITA_PLAZO_MAYOR_5', intento: 1, fechaCompromiso: f8 }, actividad: 'escalado-banco', escalamiento: { motivo: 'AMPLIAR_PLAZO', fechaPlazo: f8 }, seguimiento: f8 });
  ok(obs2.includes('solicita plazo') && obs2.includes('Escalado al banco') && obs2.includes(`Se hará seguimiento el ${fmt(f8)}`), 'Trazabilidad: plazo con fecha, escalamiento y se hará seguimiento');

  // Informe al banco: regla de alerta del informe manual, fechas y Excel con gráficos (solo datos de ejemplo).
  const conDias = (estado: Caso['estado'], asig: string, fin?: string): Caso => ({ ...base, estado, fechaAsignacion: asig, hitos: fin ? { solicitudMutacion: fin } : {} });
  ok(alertaGestion(conDias('FINALIZADO', '2026-01-02', '2026-02-02'), H) === 'FINALIZADO =< 3 Meses', 'Alerta: finalizado hasta 90 días');
  ok(alertaGestion(conDias('FINALIZADO', '2025-01-22', '2025-06-17'), H) === `FINALIZADO > ${Math.ceil(diasEnGestion(conDias('FINALIZADO', '2025-01-22', '2025-06-17'), H) / 30)} Meses`, 'Alerta: finalizado por días en gestión ÷ 30');
  ok(alertaGestion(conDias('SUSPENDIDO', '2024-01-02'), '2026-01-02').startsWith('EN TRÁMITE >'), 'Alerta: suspendido se nombra en trámite, como el informe manual');
  ok(alertaGestion(conDias('DESISTIDO', '2024-01-02'), H) === '', 'Alerta: desistido queda vacío');
  ok(fechaHora12('2026-11-03T14:05') === '03-11-2026 2:05 p. m.' && fechaHora12('2026-11-03T00:30') === '03-11-2026 12:30 a. m.' && fechaHora12('2026-11-03') === '03-11-2026', 'Fecha día-mes-año y hora de 12 horas');
  ok(fmt('2026-11-03') === '03-11-2026', 'Fecha en pantalla día-mes-año');
  const cortes = cortesQuincenales(4, '2026-11-03');
  ok(cortes.every((c) => new Date(`${c}T00:00:00Z`).getUTCDay() === 1) && aDia(cortes[3]) - aDia(cortes[2]) === 14 && cortes[3] < '2026-11-03', 'Cortes del comparativo: lunes cada 15 días');
  ok(cambioDeActividad(movido, deDia(aDia(H) + 1)) === 'Sin cambio', 'Comparativo: sin cambio');
  ok(cambioDeActividad({ ...base, fechaAsignacion: H }, deDia(aDia(H) - 3)).startsWith('Caso nuevo'), 'Comparativo: caso nuevo después del corte');
  const hoja = hojaGraficos(casos, H, normasPorEtapa(casos));
  ok(hoja.graficos.length === 6 && hoja.graficos.every((g) => g.filaFin >= g.filaIni), 'Hoja de gráficos: 6 gráficos con datos');
  // Configuración editable
  const nuevaAct: ActividadNueva = { id: 'act-prueba', nombre: 'Actividad de prueba', etapa: 'ESCRITURACIÓN', actividadBanco: 'BANCO PRUEBA', responsable: 'GPA', grupo: 'ESCRITURACION', seguimiento: 4, ansDias: null, despuesDe: 'primer-vobo', bizagi: 'Etapa nueva Bizagi' };
  aplicarCambio({ c: 'actividad-nueva', a: nuevaAct });
  ok(etapaBizagi('act-prueba') === 'Etapa nueva Bizagi' && (ETAPAS_BIZAGI as readonly string[]).includes('Etapa nueva Bizagi'), 'Actividad nueva: queda con su etapa de Bizagi y la etapa en la lista');
  ok(actividadesPermitidas('primer-vobo').etapa.includes('act-prueba') && ACTIVIDADES.some((a) => a.id === 'act-prueba'), 'Actividad nueva: se puede marcar desde las otras de su etapa');
  aplicarCambio({ c: 'actividad-retirar', id: 'act-prueba' });
  ok(!ACTIVIDADES.some((a) => a.id === 'act-prueba') && !actividadesPermitidas('primer-vobo').etapa.includes('act-prueba'), 'Actividad retirada: desaparece de la tabla y de los pasos');
  (ETAPAS_BIZAGI as unknown as string[]).pop();
  const conNot = { ...base, contratos: ['123'], escritura: { ...base.escritura, notariaId: undefined } };
  const dat = { nombre: 'NOTARÍA DE LA BASE', protocolista: 'PERSONA PROTOCOLISTA', telefonos: '6041234567' };
  const p9 = correoHtml('P9', armarCorreo('P9', conNot, dat).valores)!;
  ok(p9.includes('NOTARÍA DE LA BASE') && p9.includes('PERSONA PROTOCOLISTA') && p9.includes('6041234567') && !p9.includes('en la dirección'), 'Reclamar escritura: los datos salen de la base y sin dirección se omite la frase');
  aplicarCambio({ c: 'plantilla', id: 'P9', v: { asunto: 'ASUNTO {{OP}}', html: '<!doctype html><html><body>Reclama en {{NOTARIA}} {{FIRMA}}</body></html>' } });
  const editado = armarCorreo('P9', conNot, dat);
  ok(editado.asunto === 'ASUNTO 123' && correoHtml('P9', editado.valores)!.includes('Reclama en NOTARÍA DE LA BASE') && editado.cuerpo.includes('Reclama en NOTARÍA DE LA BASE'), 'Plantilla editada: asunto y cuerpo se llenan con el caso');
  ok(correoHtml('P9', armarCorreo('P9', conNot, dat).valores)!.includes('Reclama') && !correoHtml('P9', { ...editado.valores, V: '' })!.includes('Reclama en'), 'Plantilla editada: lo enviado antes se sigue viendo con la versión con la que salió');
  aplicarCambio({ c: 'plantilla', id: 'P9', v: {} });
  ok(armarCorreo('P9', conNot, dat).asunto.startsWith('FINALIZACIÓN LEASING') && correoHtml('P9', armarCorreo('P9', conNot, dat).valores)!.includes('Te contamos'), 'Plantilla: «volver a la original» funciona');
  aplicarCambio({ c: 'parametro', clave: 'metaContractual', valor: '95' });
  ok(META_CONTRACTUAL_VIVA === 95, 'Parámetro: el ANS contractual se puede cambiar');
  aplicarCambio({ c: 'parametro', clave: 'metaContractual', valor: '90' });
  ok(ACT['pendiente-radicacion'].pasoPortal === 5 && tiempoPasoPortal(4) === '~5 días hábiles', 'Portal: los 5 días hábiles son la radicación de la mutación');
  ok(ACT['mutacion-radicada'].pasoPortal === 6 && tiempoPasoPortal(5) === '~90 días calendario', 'Portal: ya radicada, la finalización tarda ~90 días');
  if (process.env.INFORME_PRUEBA) {
    const zip = armarXlsx([{ nombre: 'Informe', filas: [['FECHA', 'TRAZABILIDAD', 'ALGO'], ['2026-11-03', '2026-11-03T14:05', 'texto']] }, hoja]);
    writeFileSync(process.env.INFORME_PRUEBA, await zip.generateAsync({ type: 'nodebuffer' }));
  }
}


// Pedido 3-nov: ANS del banco y catastro separados, tiempos editables, locatario desiste, cargue masivo y recorrido.
{
  const H2 = '2026-11-03';
  const r = generarRecorrido(USUARIOS, { hoy: H2 });
  ok(r.casos.length === 20 && new Set(r.casos.map((c) => c.contratos[0])).size === 17, 'Recorrido: 20 casos en 17 contratos');
  ok(new Set(r.casos.map((c) => c.prgs.at(-1)!.prg)).size === 20, 'Recorrido: cada caso con su PRG');
  ok(ETAPAS.every((e) => r.casos.some((c) => ACT[c.actividadId].etapa === e)), 'Recorrido: hay casos en todas las etapas');
  const de = (k: string) => r.casos.find((c) => c.contratos[0] === k)!;
  const norm = normasPorActividad(r.casos);
  const diag = new Map(r.casos.map((c) => [c.codigo, diagnosticar(c, { alerta: alertaActualizacion(c, H2), alertaContacto: alertaContacto(c, H2), proxima: proximaGestion(c), estacionado: diasEstacionado(c, H2), ans: resumenANS(c, H2) }, norm, [], H2)]));
  for (const g of GUION_RECORRIDO) if (g.atraso > 0 && g.contrato !== '900109') ok(diag.get(de(g.contrato).codigo)!.diasAtraso === g.atraso, `Recorrido: ${g.contrato} con ${g.atraso} días de atraso`);
  const orden = ordenGestion(r.casos.filter((c) => ['900101', '900105', '900106', '900107'].includes(c.contratos[0])), diag).map((x) => x.contrato);
  ok(orden.join() === '900106,900101,900105,900107', 'Prioridad: primero la franja más vencida; dentro de ella, el contrato con más PRG');
  const activos = r.casos.filter((c) => c.estado !== 'SUSPENDIDO' && c.estado !== 'DESISTIDO' && c.actividadId !== 'mutacion-finalizada');
  const cuenta = (nv: string) => activos.filter((c) => diag.get(c.codigo)!.nivel === nv).length;
  console.log(`   Mezcla: vencido ${cuenta('vencido')}, hoy ${cuenta('hoy')}, pronto ${cuenta('pronto')}, al día ${cuenta('al-dia')}, estados ${[...new Set(r.casos.map((c) => c.estado))].join(' / ')}`);
  ok(cuenta('vencido') === 7 && cuenta('hoy') === 4 && cuenta('pronto') === 3 && cuenta('al-dia') === 3, 'Recorrido: hay vencidos, de hoy, próximos y al día');
  ok(r.casos.filter((c) => c.estado === 'SUSPENDIDO').length === 1 && r.casos.filter((c) => c.estado === 'DESISTIDO').length === 1, 'Recorrido: un caso suspendido y uno desistido');
  ok(numContratos(r.casos) === 17, 'Coordinación: los 20 PRG del recorrido cuentan como 17 contratos');
  {
    const gestion = { id: 'g', fecha: `${H2}T10:00`, usuarioId: 'u-sarita', comentario: 'Gestión masiva', actividadAnterior: null, actividadNueva: null };
    const par = r.casos.filter((c) => c.contratos[0] === '900101').map((c) => ({ ...c, gestiones: [gestion] }));
    ok(par.length === 3 && gestionesUnicas(par).length === 1, 'Coordinación: una gestión masiva sobre 3 PRG del contrato cuenta como una sola');
    ok(gestionesUnicas([par[0], { ...de('900102'), gestiones: [gestion] }]).length === 2, 'Coordinación: la misma hora en contratos distintos son dos gestiones');
  }
  const desiste = de('900109');
  ok(esEscalado(desiste.actividadId) && desiste.gestiones.at(-1)!.avisoBanco?.asunto.startsWith('VALIDACIÓN DE DESISTIMIENTO') === true && desiste.estado === 'EN TRÁMITE', 'Locatario desiste: escalado, con aviso al banco y sin cerrarse');
  const clas = clasificarLlamada(de('900102'), 'DESISTE_PROCESO', undefined, H2);
  ok(clas.actividad === 'escalado-banco' && clas.escalamiento?.motivo === 'DESISTE_PROCESO', 'Llamada «desiste» clasifica en Escalado al banco');
  ok(MOTIVOS_ESCALADO.some((m) => m.etiqueta === 'Locatario desiste del proceso') && avisaAlBanco('DESISTE_PROCESO'), 'Tipificación renombrada y con aviso al banco');
  // El ANS del banco cierra al radicar: seguir en catastro no lo aumenta.
  const rad = de('900116');
  ok(resumenANS(rad, H2).cerradoANS && resumenANS(rad, H2).diasCalendario === resumenANS(rad, '2027-06-01').diasCalendario, 'ANS: cierra al radicar y catastro no suma');
  // Parámetros editables
  aplicarCambio({ c: 'parametro', clave: 'mutacion', valor: '60' }); aplicarCambio({ c: 'parametro', clave: 'unidadMutacion', valor: 'hábiles' });
  ok(tiempoPasoPortal(5) === '~60 días hábiles' && diasMutacion('2026-11-02', '2026-11-09') === diasHabiles('2026-11-02', '2026-11-09'), 'Catastro: número y unidad editables, también en el portal');
  aplicarCambio({ c: 'parametro', clave: 'mutacion', valor: '90' }); aplicarCambio({ c: 'parametro', clave: 'unidadMutacion', valor: 'calendario' });
  aplicarCambio({ c: 'parametro', clave: 'paso|MUTACIÓN CATASTRAL|0', valor: '8' });
  ok(TIEMPOS.ansRadicacion === 8 && tiempoPasoPortal(4) === '~8 días hábiles' && ACT['pendiente-radicacion'].ansDias === 8, 'Tiempo de etapa: ANS de radicación editable');
  aplicarCambio({ c: 'parametro', clave: 'paso|MUTACIÓN CATASTRAL|0', valor: '5' });
  // Plantilla de cargue
  ok([1, 2, 3, 4, 5].every((n) => COLUMNAS_CARGUE.includes(`GERENTE COMERCIAL ${n}`) && COLUMNAS_CARGUE.includes(`CONTACTO ${n} NOMBRE`)), 'Cargue masivo: 5 gerentes y 5 contactos, como la creación manual');
}

if (fallas) process.exit(1);

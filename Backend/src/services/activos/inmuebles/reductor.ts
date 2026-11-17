// =====================================
// REDUCTOR DE FINALIZACIONES LEASING INMUEBLES (servidor)
// Copia de lib/datos/store.tsx del prototipo (tipos Op y Mundo, líneas 48-81, y la función aplicar con
// sus ayudantes, líneas 204-513), extraída con un script y sin cambiar la lógica. Diferencias:
//   · rutas de importación (aquí las reglas están en ./lib/) y sin React ni localStorage;
//   · la carga por usuario sale de m.carga (contada en la base) cuando viene: el mundo que carga el
//     servidor solo tiene el caso y sus hermanos de contrato, no todos los casos;
//   · Op, Mundo, aplicar y hermanosDe se exportan.
// Si el prototipo cambia, se vuelve a extraer igual (ver el resumen técnico, etapa 2b).
// =====================================
import { normasPorEtapa, type NormaEtapa } from './lib/dominio/plazos';
import { motivoPorDatos, textoEscalamiento, unirDocumento } from './lib/dominio/tipificacion';
import { ACT } from './lib/dominio/actividades';
import { contratoClave, esElegible, reasignarContrato, tablaVacia, type RegistroAsignacion, type TablaAsignaciones } from './lib/dominio/asignacion';
import { ahora, hoy } from './lib/dominio/calendario';
import {
  alertaActualizacion, alertaContacto, diasEstacionado, diasSinGestion, proximaGestion, resumenANS, tiemposActor,
  type ResumenANS, type TiemposActor,
} from './lib/dominio/indicadores';
import { gestionesUnicas as gestionesUnicasIndicador } from './lib/dominio/indicadores';
import { diagnosticar, diagnosticoPara, enCola, normasPorActividad, ordenGestion, type Diagnostico, type NormaActividad } from './lib/dominio/prioridad';
import { entrenarModelo, pronosticar, type ModeloTiempos, type Pronostico } from './lib/dominio/prediccion';
import { aplicarPrerevision } from './lib/dominio/prerevision';

// NODEX: diferencia con el prototipo. Se prende cuando llegue la lectura real de documentos (OCR)
const PRE_REVISION_ACTIVA = false;
import { TIPO_DOC, DOCS_DIFERIBLES } from './lib/dominio/documentos';
import { armarCorreo, faltantesMercurio, PLANTILLA_AL_ENTRAR } from './lib/dominio/notificaciones';
import { sumarHabiles } from './lib/dominio/calendario';
import { clasificarPorCitaFirma, clasificarPorDocumento, clasificarPorRevision, type ClasificacionEvento } from './lib/dominio/clasificacion';
import { celularValido, diagnosticoContacto, fijoValido } from './lib/dominio/contactabilidad';
import { asegurarAsignacion, cargaPorUsuario, crearCaso, nuevoId, reasignar as reasignarCaso, registrarGestion, esJuridico, prgActual, tipoMotivo, type DatosNuevoCaso, type EntradaGestion } from './lib/dominio/motor';
import type { Actividad, AlertaActualizacion, Ausencia, Caso, Comercial, Documento, Etapa, Gestion, Grupo, Horario, MetaMensual, MovimientoEquipo, Usuario } from './lib/dominio/tipos';
import { resolverDudas, type DecisionFecha } from './lib/datos/coherencia-fechas';
import { COM, quitarComercialesMigrados, registrarComercial, tarifaPara, USUARIOS, NOTARIAS } from './lib/datos/catalogos';
import { aplicarCambio, type AreaConfig, type CambioConfig } from './lib/datos/configuracion';

/**
 * Estado de la versión de pruebas. Los casos ficticios se generan al abrir y las acciones de los usuarios
 * se guardan como un registro de operaciones en el navegador (localStorage) que se vuelve a aplicar.
 * En producción esta capa se reemplaza por llamadas a la API / base de datos PostgreSQL.
 */

export interface Derivados {
  alerta: AlertaActualizacion;
  alertaContacto: string;
  proxima: string | null;
  diasSinGestion: number;
  estacionado: number;
  tiempos: TiemposActor;
  ans: ResumenANS;
  /** Pronóstico de radicación, ANS y facturación (motor predictivo). */
  pronostico: Pronostico | null;
}

export interface ConsultaPortal { fecha: string; contrato: string; documento: string; estado: string; exito: boolean }

export type Op =
  | { t: 'crear'; datos: DatosNuevoCaso; codigo: string; usuarioId: string; fechaHora: string; notificar?: boolean }
  | { t: 'gestion'; codigo: string; e: EntradaGestion; usuarioId: string; fechaHora: string; hoyIso: string }
  | { t: 'datos'; codigo: string; patch: Partial<Caso>; usuarioId: string; fechaHora: string; resumen: string }
  | { t: 'reasignar'; codigo: string; nuevoId: string | null; usuarioId: string; motivo: string; fecha?: string }
  /** `espejo`: copia del documento en otro PRG del mismo contrato, con el resultado ya calculado en el PRG donde se cargó. */
  | { t: 'doc'; codigo: string; doc: Documento; espejo?: Documento }
  | { t: 'revisar'; codigo: string; docId: string; estado: Documento['estado']; obs?: string; usuarioId: string; fecha: string; checklist?: Record<string, boolean>; espejo?: boolean }
  | { t: 'consulta'; c: ConsultaPortal }
  | { t: 'portal-solicitud'; codigo: string; s: NonNullable<Caso['solicitudPortal']> }
  | { t: 'portal-avisos'; codigo: string; a: NonNullable<Caso['avisosPortal']> }
  /** NODEX (no está en el prototipo): nota de la plataforma —recordatorio automático o correo rebotado—.
   *  Queda como gestión automática: se ve en la trazabilidad y no cuenta como seguimiento de la analista. */
  | { t: 'sistema'; codigo: string; comentario: string; fechaHora: string; interno?: boolean; notificacion?: Gestion['notificacion'] }
  | { t: 'ausencia'; a: Ausencia }
  | { t: 'ausencia-fin'; id: string; fecha: string }
  | { t: 'usuario-nuevo'; u: Usuario }
  | { t: 'equipo'; m: MovimientoEquipo }
  | { t: 'comercial-nuevo'; c: Comercial }
  | { t: 'meta'; m: MetaMensual }
  | { t: 'coordinacion'; usuarioId: string; porId: string; fecha: string; motivo?: string }
  | { t: 'eliminar'; codigo: string; usuarioId: string; fechaHora: string }
  | { t: 'horario'; usuarioId: string; h: Horario | null }
  | { t: 'cita-firma'; codigos: string[]; fecha: string; registrada: string }
  | { t: 'corte-factura'; mes: string; fecha: string }
  | { t: 'revision-fechas'; lotes: { codigo: string; decisiones: DecisionFecha[] }[]; usuarioId: string; fechaHora: string }
  | { t: 'actividad-config'; id: string; patch: Partial<Pick<Actividad, 'grupo' | 'responsable' | 'seguimiento' | 'ansDias'>>; porId: string; fecha: string }
  | { t: 'config'; cambio: CambioConfig; area: AreaConfig; resumen: string; porId: string; fecha: string }
  | { t: 'usuario-editar'; id: string; patch: Partial<Pick<Usuario, 'nombre' | 'correo' | 'cargo' | 'rol'>>; resumen: string; porId: string; fecha: string };


/** Todo lo que cambia con las operaciones: casos, tabla de asignaciones por contrato y equipo. */
export interface Mundo { casos: Caso[]; tabla: TablaAsignaciones; usuarios: Usuario[]; /** Servidor: casos activos por analista, contados en la base. */ carga?: Record<string, number> }

const siguienteCodigo = (casos: Caso[]) => `COD${casos.reduce((m, c) => Math.max(m, Number(c.codigo.slice(3)) || 0), 0) + 1}`;

/** Registro de nombres para nombreUsuario (incluye a las personas agregadas desde Configuración). */
let REGISTRO_USUARIOS: Usuario[] = USUARIOS;

const conCaso = (m: Mundo, codigo: string, f: (c: Caso) => Caso): Mundo => {
  const i = m.casos.findIndex((c) => c.codigo === codigo);
  if (i < 0) return m;
  const casos = [...m.casos]; casos[i] = f(m.casos[i]);
  return { ...m, casos };
};

/** El mensaje automático queda un minuto después de la creación (orden lógico en la trazabilidad). */
const unMinutoDespues = (fh: string) => { const d = new Date(fh.length <= 16 ? fh + ':00' : fh); d.setMinutes(d.getMinutes() + 1); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };

/** La plataforma mueve el caso sola: queda en la trazabilidad con el correo de la actividad. Si una regla no lo deja, avisa y no lo mueve. */
/** Otros PRG vigentes del mismo contrato (van en una sola escritura y comparten carpeta). */
export const hermanosDe = (m: Mundo, codigo: string): Caso[] => {
  const contrato = m.casos.find((c) => c.codigo === codigo)?.contratos[0];
  if (!contrato) return [];
  return m.casos.filter((c) => c.codigo !== codigo && c.contratos[0] === contrato && c.estado !== 'DESISTIDO');
};

const clasificarSolo = (m: Mundo, codigo: string, cl: ClasificacionEvento | null, hoyIso: string, fechaHora: string): Mundo => {
  if (!cl) return m;
  const caso = m.casos.find((c) => c.codigo === codigo);
  if (!caso || caso.estado === 'DESISTIDO' || caso.actividadId === cl.actividad) return m;
  const tabla = asegurarAsignacion(m.tabla, { contratos: caso.contratos, estado: caso.estado }, cl.actividad, m.usuarios, hoyIso, 'sistema');
  return { ...conCaso(m, codigo, (c) => {
    const plantilla = PLANTILLA_AL_ENTRAR[cl.actividad];
    const an = m.usuarios.find((u) => u.id === c.analistaId);
    const nt = NOTARIAS.find((n) => n.id === c.escritura.notariaId);
    const correo = plantilla ? armarCorreo(plantilla, { ...c, docsIncompletos: cl.docsFaltantes ?? c.docsIncompletos }, { nombre: nt?.nombre ?? c.escritura.notariaNombre, telefonos: c.escritura.notariaTelefonos ?? nt?.telefonos, correo: c.escritura.notariaCorreo ?? nt?.correo, protocolista: c.escritura.protocolista, direccion: c.escritura.notariaDireccion ?? nt?.direccion }, { comercial: c.comerciales.map((k) => COM[k]?.correo ?? ''), firma: an ? { nombre: an.nombre, cargo: an.cargo, correo: an.correo } : undefined }) : null;
    try {
      return registrarGestion(c, { comentario: cl.texto, nuevaActividadId: cl.actividad, docsFaltantes: cl.docsFaltantes, datos: cl.datos, origen: 'SISTEMA', clasificacionAuto: true, notificacion: correo?.para.length ? { plantilla: correo.plantilla, asunto: correo.asunto, para: correo.para, cc: correo.cc, adjuntos: correo.adjuntos, cuerpo: correo.cuerpo, valores: correo.valores, automatica: true } : undefined }, 'sistema', m.usuarios, { hoyIso, fechaHora, tarifa: tarifaPara(hoyIso), carga: (m.carga ?? cargaPorUsuario(m.casos)), tabla, casos: m.casos });
    } catch (err) {
      return { ...c, gestiones: [...c.gestiones, { id: nuevoId('g'), fecha: fechaHora, fechaReal: hoyIso, usuarioId: 'sistema', comentario: `La plataforma no pudo pasar el caso a ${ACT[cl.actividad].nombre}: ${(err as Error).message}`, actividadAnterior: null, actividadNueva: null, origen: 'SISTEMA', interno: true }] };
    }
  }), tabla };
};

/** Fecha de firma confirmada, sea por Erika o por el portal: un solo aviso a la notaría por contrato y fecha. */
const avisoFirmaANotaria = (m: Mundo, codigo: string, fecha: string, fechaHora: string): Mundo => {
  const caso = m.casos.find((c) => c.codigo === codigo); if (!caso) return m;
  const txt = fecha.split('-').reverse().join('-');
  const delContrato = m.casos.filter((c) => c.contratos.some((k) => caso.contratos.includes(k)));
  if (delContrato.some((c) => c.gestiones.some((g) => g.notificacion?.plantilla === 'PF' && g.notificacion.cuerpo?.includes(txt)))) return m;
  return conCaso(m, codigo, (c) => {
    const nt = NOTARIAS.find((n) => n.id === c.escritura.notariaId);
    const correo = armarCorreo('PF', c, { nombre: nt?.nombre ?? c.escritura.notariaNombre, correo: c.escritura.notariaCorreo ?? nt?.correo }, { matriculas: delContrato.map((x) => x.matricula) });
    return { ...c, gestiones: [...c.gestiones, { id: nuevoId('g'), fecha: fechaHora, fechaReal: fechaHora.slice(0, 10), usuarioId: 'sistema', comentario: `Aviso a la notaría: firma confirmada para el ${txt}.`, actividadAnterior: null, actividadNueva: null, origen: 'SISTEMA' as const, notificacion: { plantilla: 'PF' as const, asunto: correo.asunto, para: correo.para, cc: correo.cc, adjuntos: [], cuerpo: correo.cuerpo, automatica: true } }] };
  });
};

export const aplicar = (m: Mundo, op: Op): Mundo => {
  switch (op.t) {
    case 'crear': {
      const tabla = asegurarAsignacion(m.tabla, { contratos: op.datos.contratos }, 'contacto-inicial', m.usuarios, op.datos.fechaAsignacion, op.usuarioId);
      let caso = crearCaso(op.datos, op.codigo, op.usuarioId, m.usuarios, op.fechaHora, (m.carga ?? cargaPorUsuario(m.casos)), tabla);
      const contacto = caso.contactos[0];
      const dc = diagnosticoContacto(caso.contactos);
      const correoOk = dc.correoOk;
      const celDig = contacto?.telefono?.replace(/\D/g, '') ?? '', fijoDig = contacto?.telefonoFijo?.replace(/\D/g, '') ?? '';
      const datosPorActualizar = [
        !dc.nombreOk && 'Nombre del contacto principal',
        !celDig && !fijoDig && 'Actualizar teléfono del locatario: no se informó celular ni teléfono fijo',
        celDig && !celularValido(contacto?.telefono) && 'Actualizar celular del locatario: debe tener exactamente 10 dígitos',
        fijoDig && !fijoValido(contacto?.telefonoFijo) && 'Actualizar teléfono fijo del locatario: formato o longitud no válida (incluya el indicativo)',
        !contacto?.correo?.trim() && 'Actualizar correo electrónico del locatario: no informado',
        contacto?.correo?.trim() && !correoOk && 'Actualizar correo electrónico del locatario: el formato registrado no es válido',
      ].filter(Boolean) as string[];
      caso = { ...caso, validacionDatosContacto: dc.incompleto ? 'SIN_VALIDACION_DATOS_CONTACTO' : 'VALIDADO' };
      // Plantilla 1: un solo correo por contrato. Los demás PRG del contrato registran el mismo envío en su línea de tiempo.
      if (op.notificar && correoOk) {
        const previo = m.casos.find((c) => c.contratos.some((k) => caso.contratos.includes(k)) && c.gestiones.some((g) => g.notificacion?.plantilla === 'P1'));
        const fecha = op.fechaHora.slice(0, 10);
        const notifPrevia = previo?.gestiones.find((g) => g.notificacion?.plantilla === 'P1')?.notificacion;
        if (previo && notifPrevia) {
          caso = { ...caso, hitos: { ...caso.hitos, notificacionInicial: caso.hitos.notificacionInicial ?? fecha }, gestiones: [...caso.gestiones, { id: nuevoId('g'), fecha: unMinutoDespues(unMinutoDespues(op.fechaHora)), fechaReal: fecha, usuarioId: 'sistema', comentario: `Correo inicial del contrato ${caso.contratos.join(' / ')}: es el mismo enviado con ${prgActual(previo)} (un solo correo por contrato).`, actividadAnterior: null, actividadNueva: null, origen: 'SISTEMA', notificacion: { ...notifPrevia, automatica: true } }] };
        } else {
          const an = m.usuarios.find((u) => u.id === caso.analistaId);
          const correo = armarCorreo('P1', caso, {}, { comercial: caso.comerciales.map((k) => COM[k]?.correo ?? ''), firma: an ? { nombre: an.nombre, cargo: an.cargo, correo: an.correo } : undefined });
          // Anexo Operativo («Contacto inicial», 2 días hábiles): el primer contacto ES el correo al cliente → queda la fecha (columna AT).
          caso = { ...caso, hitos: { ...caso.hitos, notificacionInicial: caso.hitos.notificacionInicial ?? fecha }, gestiones: [...caso.gestiones, { id: nuevoId('g'), fecha: unMinutoDespues(unMinutoDespues(op.fechaHora)), fechaReal: fecha, usuarioId: 'sistema', comentario: 'Solicitud de documentos enviada automáticamente al locatario y al comercial del banco, con copia a finalizaciones (3 formatos adjuntos).', actividadAnterior: null, actividadNueva: null, origen: 'SISTEMA', notificacion: { plantilla: correo.plantilla, asunto: correo.asunto, para: correo.para, cc: correo.cc, adjuntos: correo.adjuntos, cuerpo: correo.cuerpo, valores: correo.valores, automatica: true } }] };
        }
      }
      // Sin correo o sin ningún teléfono no se puede contactar: queda en Escalado al banco, con su tipificación y el botón para notificar.
      const sinCorreo = !dc.correoOk, sinTelefono = !dc.telPrincipalOk && !dc.otroTelefono;
      if (sinCorreo || sinTelefono) {
        const fecha = op.fechaHora.slice(0, 10);
        const motivo = motivoPorDatos(sinCorreo, sinTelefono);
        const etiqueta = textoEscalamiento({ motivo });
        const tramo = caso.historial[caso.historial.length - 1];
        caso = {
          ...caso, actividadId: 'escalado-banco', notificarBancoPendiente: motivo,
          historial: [...caso.historial.slice(0, -1), { ...tramo, salida: fecha }, { actividadId: 'escalado-banco', responsable: 'BANCO', analistaId: caso.analistaId, entrada: fecha, salida: null, fechaBizagi: tramo.fechaBizagi ?? null }],
          gestiones: [...caso.gestiones, { id: nuevoId('g'), fecha: unMinutoDespues(op.fechaHora), fechaReal: fecha, usuarioId: 'sistema', comentario: `Escalado al banco al crear el caso. Motivo: ${etiqueta}. Falta pulsar «Notificar al banco».${correoOk ? ' El correo inicial sí sale, porque hay un correo válido.' : ' No se genera el correo inicial porque falta un correo válido.'}`, actividadAnterior: 'contacto-inicial', actividadNueva: 'escalado-banco', origen: 'SISTEMA', tipificacion: { tipo: 'ESCALADO', detalle: etiqueta } }],
        };
      } else if (datosPorActualizar.length) {
        const fecha = op.fechaHora.slice(0, 10);
        const detalle = datosPorActualizar.join(' · ');
        if (dc.requiereBanco) {
          const solicitud = { id: nuevoId('g'), fecha: unMinutoDespues(op.fechaHora), fechaReal: fecha, usuarioId: 'sistema', comentario: `Clasificación operativa: SIN VALIDACIÓN DE DATOS DE CONTACTO. Solicitud generada: ${detalle}. Aviso solo a Marbel y Michael.${correoOk ? ' P1 sí se envía porque el correo principal es válido.' : ' No se genera P1 porque falta un correo principal válido.'}`, actividadAnterior: null, actividadNueva: null, origen: 'SISTEMA' as const, avisoBanco: { tipo: 'ACTUALIZACION_CONTACTO' as const, asunto: `ACTUALIZACIÓN DE DATOS DE CONTACTO - CONTRATO ${caso.contratos.join(' / ')}`, para: ['finainmu@bancolombia.com.co', 'mcalvo@bancolombia.com.co'], detalle, cuerpo: `Buen día, Marbel y Michael:\n\nSolicitamos actualizar los datos de contacto del locatario para el caso ${caso.codigo}, contrato(s) ${caso.contratos.join(' / ')}.\n\nLocatario: ${caso.locatario}\nDatos por actualizar:\n${datosPorActualizar.map((x) => `  • ${x}`).join('\n')}\nCelular registrado: ${contacto?.telefono || 'No informado'}\nTeléfono fijo registrado: ${contacto?.telefonoFijo || 'No informado'}\nCorreo registrado: ${contacto?.correo || 'No informado'}\n\nPor favor confirmar los datos actualizados para continuar la gestión.` } };
          caso = { ...caso, hitos: { ...caso.hitos, avisoDatosContactoBanco: fecha }, gestiones: [...caso.gestiones, solicitud] };
        } else {
          // Hay otro número para llamar: no se molesta al banco todavía; queda la alerta para actualizar el dato.
          caso = { ...caso, gestiones: [...caso.gestiones, { id: nuevoId('g'), fecha: unMinutoDespues(op.fechaHora), fechaReal: fecha, usuarioId: 'sistema', comentario: `Dato por actualizar: ${detalle}. No se avisa al banco porque hay otro número: llamar a ${dc.otroTelefono?.nombre || 'otro contacto'} (${dc.otroTelefono?.telefono || dc.otroTelefono?.telefonoFijo}).`, actividadAnterior: null, actividadNueva: null, origen: 'SISTEMA', interno: true }] };
        }
      }
      return { ...m, tabla, casos: [...m.casos, caso] };
    }
    case 'gestion': {
      const caso = m.casos.find((c) => c.codigo === op.codigo); if (!caso) return m;
      const estado = op.e.nuevoEstado ?? caso.estado;
      const tabla = op.e.nuevaActividadId ? asegurarAsignacion(m.tabla, { contratos: caso.contratos, estado }, op.e.nuevaActividadId, m.usuarios, op.e.fechaReal || op.hoyIso, op.usuarioId) : m.tabla;
      const tras = { ...conCaso(m, op.codigo, (c) => registrarGestion(c, op.e, op.usuarioId, m.usuarios, { fechaHora: op.fechaHora, hoyIso: op.hoyIso, tarifa: tarifaPara(op.e.fechaReal || op.hoyIso), carga: (m.carga ?? cargaPorUsuario(m.casos)), tabla, casos: m.casos })), tabla };
      const fNueva = op.e.datos?.fechaFirmaAcordada;
      return fNueva && fNueva !== caso.escritura.fechaFirmaAcordada ? avisoFirmaANotaria(tras, op.codigo, fNueva, op.fechaHora) : tras;
    }
    case 'eliminar':
      return { ...m, casos: m.casos.filter((c) => c.codigo !== op.codigo) };
    case 'datos':
      return conCaso(m, op.codigo, (x) => {
        const c = { ...structuredClone(x), ...structuredClone(op.patch) } as Caso;
        if (op.patch.contactos) {
          const principal = c.contactos[0];
          const cel = principal?.telefono?.replace(/\D/g, '') ?? '';
          const fijo = principal?.telefonoFijo?.replace(/\D/g, '') ?? '';
          const telOk = (cel.length === 10 && /^\d+$/.test(cel)) || (fijo.length >= 7 && fijo.length <= 12 && /^[\d\s+()-]+$/.test(principal?.telefonoFijo ?? ''));
          const correoOk = !!principal?.correo && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(principal.correo.trim());
          c.validacionDatosContacto = principal?.nombre?.trim() && telOk && correoOk ? 'VALIDADO' : 'SIN_VALIDACION_DATOS_CONTACTO';
        }
        c.gestiones = [...c.gestiones, { id: nuevoId('g'), fecha: op.fechaHora, usuarioId: op.usuarioId, comentario: op.resumen.startsWith('Revisión de Mercurio') ? op.resumen : `Datos actualizados: ${op.resumen}`, actividadAnterior: null, actividadNueva: null, interno: true }];
        // El aviso al Banco solo se evalúa después de que el analista registra la descarga desde Mercurio.
        if (op.patch.mercurio && c.mercurioRevisionCompleta && !x.avisoMercurioEnviado && faltantesMercurio(c).length) {
          const pm = armarCorreo('PM', c);
          c.avisoMercurioEnviado = true;
          c.gestiones.push({ id: nuevoId('g'), fecha: unMinutoDespues(op.fechaHora), fechaReal: op.fechaHora.slice(0, 10), usuarioId: 'sistema', comentario: `Escalado al banco sin frenar el contacto: ${textoEscalamiento({ motivo: 'NO_EN_MERCURIO', documentosBanco: faltantesMercurio(c).map((d) => d.nombre.split(' (')[0]) })}.`, actividadAnterior: null, actividadNueva: null, origen: 'SISTEMA', tipificacion: { tipo: 'ESCALADO', detalle: textoEscalamiento({ motivo: 'NO_EN_MERCURIO', documentosBanco: faltantesMercurio(c).map((d) => d.nombre.split(' (')[0]) }) }, notificacion: { plantilla: 'PM', asunto: pm.asunto, para: pm.para, cc: pm.cc, adjuntos: [], cuerpo: pm.cuerpo, valores: pm.valores, automatica: true } });
        }
        return c;
      });
    case 'reasignar': {
      const caso = m.casos.find((c) => c.codigo === op.codigo); if (!caso) return m;
      const fecha = op.fecha ?? hoy();
      // Dentro de la regla de reparto por contrato se reasigna el CONTRATO: todos sus PRG en esas actividades.
      if (op.nuevoId && esElegible(caso.estado, caso.actividadId)) {
        const clave = contratoClave(caso.contratos, m.tabla);
        if (clave) {
          const tabla = reasignarContrato(m.tabla, clave, op.nuevoId, op.usuarioId, fecha, op.motivo);
          const nombre = (id: string | null) => m.usuarios.find((u) => u.id === id)?.nombre ?? 'sin asignar';
          const casos = m.casos.map((c) => {
            if (!c.contratos.some((k) => k.replace(/\D/g, '') === clave) || !esElegible(c.estado, c.actividadId) || c.analistaId === op.nuevoId) return c;
            const n = structuredClone(c);
            const antes = n.analistaId;
            n.analistaId = op.nuevoId;
            const t = n.historial[n.historial.length - 1]; if (t && !t.salida) t.analistaId = op.nuevoId;
            n.gestiones.push({ id: nuevoId('g'), fecha: ahora(), fechaReal: fecha, usuarioId: op.usuarioId, comentario: `Reasignación del contrato ${clave}: ${nombre(antes)} → ${nombre(op.nuevoId)}. ${op.motivo}`.trim(), actividadAnterior: null, actividadNueva: null, interno: true });
            return n;
          });
          return { ...m, tabla, casos };
        }
      }
      const grupo = ACT[caso.actividadId].grupo;
      const delContrato = (c: Caso) => c.contratos.some((k) => caso.contratos.includes(k));
      return { ...m, casos: m.casos.map((c) => {
        if (c.codigo === op.codigo || (op.nuevoId && delContrato(c) && ACT[c.actividadId].grupo === grupo && c.analistaId !== op.nuevoId && c.estado !== 'DESISTIDO' && c.actividadId !== 'mutacion-finalizada')) return reasignarCaso(c, op.nuevoId, op.usuarioId, m.usuarios, op.motivo);
        return op.nuevoId && delContrato(c) && m.usuarios.find((u) => u.id === op.nuevoId)?.grupo === grupo ? { ...c, responsableManualId: op.nuevoId } : c;
      }) };
    }
    case 'doc': {
      const tras = conCaso(m, op.codigo, (x) => {
        const c = structuredClone(x);
        // Pre-revisión automática al cargar (portal o GPA): la abogada solo ve las excepciones.
        // NODEX: apagada (PRE_REVISION_ACTIVA). La del prototipo es una lectura SIMULADA que aprobaría
        // documentos sin que nadie los mire; el diseño deja el OCR para después y la abogada revisa todo.
        const doc = op.espejo ?? (PRE_REVISION_ACTIVA ? aplicarPrerevision(op.doc, c, undefined, 'SIMULADA', TIPO_DOC[op.doc.tipo]?.criterios ?? []) : op.doc);
        c.documentos.push(doc);
        const p = doc.prerevision;
        const res = !p ? 'Queda por revisar.' : p.resultado === 'DEVUELTO' ? `Revisión automática: no cumple (${p.motivo}); se le pidió cargarlo de nuevo.` : p.resultado === 'EXCEPCION' ? `Revisión automática: pasa a la abogada (${p.motivo}).` : p.muestraControl ? 'Revisión automática: pre-aprobado; va a la abogada como muestra de control.' : 'Revisión automática: pre-aprobado.';
        // Carga de GPA: la plataforma deja la observación (Mercurio ya deja su línea al guardar la revisión).
        const nombreDoc = TIPO_DOC[op.doc.tipo]?.nombre.split(' (')[0] ?? op.doc.nombreArchivo;
        const itemDoc = `${nombreDoc} (${res.replace(/\.$/, '').replace('Revisión automática: ', '')})`;
        if (op.doc.origen !== 'PORTAL' && !op.doc.tipo.startsWith('mercurio-') && op.doc.tipo !== 'soporte-mutacion') unirDocumento(c, { id: nuevoId('g'), fecha: `${op.doc.fechaCarga}T${new Date().toTimeString().slice(0, 5)}`, usuarioId: op.doc.cargadoPor, actividadAnterior: null, actividadNueva: null, origen: 'SISTEMA', interno: true, automatica: true }, 'Documentos cargados', itemDoc);
        if (op.doc.origen === 'PORTAL') unirDocumento(c, { id: nuevoId('g'), fecha: op.doc.fechaCarga, usuarioId: 'portal', actividadAnterior: null, actividadNueva: null, origen: 'PORTAL' }, 'El locatario adjuntó desde el portal', itemDoc);
        // Documento que no cumple en la pre-revisión: el caso pasa de una vez a Documentos incompletos, con el aviso al locatario
        // (sin esperar el ciclo de 5 días). Los paz y salvos que se pueden entregar hasta la firma no lo disparan.
        const enContacto = ['contacto-inicial', 'segundo-contacto', 'contacto-no-efectivo', 'contacto-ok', 'validacion-documentos'].includes(c.actividadId);
        if (op.doc.origen === 'PORTAL' && p?.resultado === 'DEVUELTO' && enContacto && !DOCS_DIFERIBLES.includes(op.doc.tipo)) {
          try {
            const an = m.usuarios.find((u) => u.id === c.analistaId);
            const correo = armarCorreo('P4', c, {}, { comercial: c.comerciales.map((k) => COM[k]?.correo ?? ''), firma: an ? { nombre: an.nombre, cargo: an.cargo, correo: an.correo } : undefined });
            return registrarGestion(c, { comentario: `Pre-revisión: ${TIPO_DOC[op.doc.tipo]?.nombre ?? op.doc.nombreArchivo} no cumple (${p.motivo}). Pasa a Documentos incompletos; llama al locatario.`, nuevaActividadId: 'docs-incompletos', docsFaltantes: [op.doc.tipo], origen: 'PORTAL', notificacion: { plantilla: correo.plantilla, asunto: correo.asunto, para: correo.para, cc: correo.cc, adjuntos: correo.adjuntos, cuerpo: correo.cuerpo, valores: correo.valores, automatica: true } }, 'sistema', m.usuarios, { hoyIso: op.doc.fechaCarga.slice(0, 10), tabla: m.tabla });
          } catch { /* si la regla no permite el cambio, queda el documento marcado */ }
        }
        return c;
      });
      const cargado = tras.casos.find((c) => c.codigo === op.codigo);
      const devuelto = [...(cargado?.documentos ?? [])].reverse().find((d) => d.tipo === op.doc.tipo)?.prerevision?.resultado === 'DEVUELTO';
      const fecha = op.doc.fechaCarga.slice(0, 10);
      const clasificado = clasificarSolo(tras, op.codigo, cargado && !devuelto ? clasificarPorDocumento(cargado, op.doc.tipo, fecha) : null, fecha, `${fecha}T${new Date().toTimeString().slice(0, 5)}`);
      if (op.espejo) return clasificado;
      // La carpeta es del contrato: el documento queda en todos sus PRG, una sola vez y con el mismo resultado.
      const base = cargado?.documentos.find((d) => d.id === op.doc.id);
      if (!base || op.doc.tipo === 'soporte-mutacion') return clasificado;
      return hermanosDe(clasificado, op.codigo).reduce((mm, h) => {
        if (h.documentos.some((d) => d.tipo === op.doc.tipo && d.nombreArchivo === op.doc.nombreArchivo && d.fechaCarga === op.doc.fechaCarga)) return mm;
        const id = `${op.doc.id}@${h.codigo}`;
        return aplicar(mm, { t: 'doc', codigo: h.codigo, doc: { ...op.doc, id }, espejo: { ...base, id } });
      }, clasificado);
    }
    case 'portal-solicitud':
      return conCaso(m, op.codigo, (x) => {
        const c = structuredClone(x); const tipo = op.s.tipo ?? tipoMotivo(op.s.motivo); c.solicitudPortal = { ...op.s, tipo };
        // Si eligió un día, la llamada queda agendada para ese día (y es la próxima gestión del caso).
        // (Las consultas jurídicas no mueven la agenda de la analista: van a la cola del equipo jurídico.)
        if (op.s.dia && tipo === 'ANALISTA') { c.llamadaAgendada = { fecha: op.s.dia, franja: op.s.franja.split(' (')[0], nota: `${op.s.motivo} · tel. ${op.s.telefono}`, porId: 'portal', registrada: op.s.fecha.slice(0, 10), origen: 'PORTAL' }; c.agenda = [...(c.agenda ?? []), { ...c.llamadaAgendada, estado: 'PENDIENTE' }]; }
        c.gestiones.push({ id: nuevoId('g'), fecha: op.s.fecha, usuarioId: 'portal', comentario: `El locatario pidió que lo contacten${tipo === 'JURIDICA' ? ' del área jurídica (abogada)' : ''}${op.s.dia ? ` el ${op.s.dia.split('-').reverse().join('-')}` : ''} (${op.s.franja}) al ${op.s.telefono}. Motivo: ${op.s.motivo}`, actividadAnterior: null, actividadNueva: null, origen: 'PORTAL' });
        return c;
      });
    case 'sistema':
      return conCaso(m, op.codigo, (x) => {
        const c = structuredClone(x);
        c.gestiones.push({ id: nuevoId('g'), fecha: op.fechaHora, fechaReal: op.fechaHora.slice(0, 10), usuarioId: 'sistema', comentario: op.comentario, actividadAnterior: null, actividadNueva: null, origen: 'SISTEMA', automatica: true, interno: op.interno, notificacion: op.notificacion });
        return c;
      });
    case 'portal-avisos':
      return conCaso(m, op.codigo, (x) => ({ ...structuredClone(x), avisosPortal: op.a }));
    case 'revisar': {
      const tras = conCaso(m, op.codigo, (x) => {
        const c = structuredClone(x); const d = c.documentos.find((y) => y.id === op.docId);
        if (d) {
        d.estado = op.estado; d.observacion = op.obs; d.revisadoPor = op.usuarioId; d.fechaRevision = op.fecha; d.checklist = op.checklist;
        // La revisión queda en la trazabilidad sin que la abogada tenga que digitarla.
        const nombre = TIPO_DOC[d.tipo]?.nombre.split(' (')[0] ?? d.nombreArchivo;
        unirDocumento(c, { id: nuevoId('g'), fecha: `${op.fecha.slice(0, 10)}T${new Date().toTimeString().slice(0, 5)}`, usuarioId: op.usuarioId, actividadAnterior: null, actividadNueva: null, origen: 'SISTEMA', interno: true, automatica: true }, 'Revisión jurídica', op.estado === 'REVISADO' ? `${nombre}: cumple` : `${nombre}: ${op.estado === 'RECHAZADO' ? 'rechazado' : 'con novedad'}${op.obs ? ` (${op.obs.replace(/\.$/, '')})` : ''}`);
      }
        return c;
      });
      const revisado = tras.casos.find((c) => c.codigo === op.codigo);
      const clasificado = clasificarSolo(tras, op.codigo, revisado ? clasificarPorRevision(revisado) : null, op.fecha.slice(0, 10), `${op.fecha.slice(0, 10)}T${new Date().toTimeString().slice(0, 5)}`);
      if (op.espejo) return clasificado;
      // La revisión de la abogada vale para el documento en todos los PRG del contrato.
      const raiz = op.docId.split('@')[0];
      return hermanosDe(clasificado, op.codigo).reduce((mm, h) => {
        const copia = h.documentos.find((d) => d.id === raiz || d.id.startsWith(`${raiz}@`));
        return copia ? aplicar(mm, { ...op, codigo: h.codigo, docId: copia.id, espejo: true }) : mm;
      }, clasificado);
    }
    case 'comercial-nuevo':
      registrarComercial(op.c);
      return m;
    case 'coordinacion':
      // La coordinación es un permiso de UNA persona: pasa a la nueva y la anterior vuelve a su rol de equipo.
      return { ...m, usuarios: m.usuarios.map((u) => (u.id === op.usuarioId ? { ...u, rol: 'COORDINADOR', activo: true } : u.rol === 'COORDINADOR' ? { ...u, rol: u.grupo === 'JURIDICO' ? 'ABOGADO' : 'ANALISTA' } : u)) };
    case 'cita-firma': {
      // La fecha queda en todos los PRG del contrato; el correo a la notaría sale una sola vez, con el primero.
      let enviado = false;
      const tras: typeof m = { ...m, casos: m.casos.map((x) => {
        if (!op.codigos.includes(x.codigo)) return x;
        const c = structuredClone(x);
        const antes = c.citaFirma;
        c.citaFirma = { fecha: op.fecha, registrada: op.registrada, historial: antes ? [...antes.historial, { fecha: antes.fecha, registrada: antes.registrada }] : [] };
        const nt = NOTARIAS.find((n) => n.id === c.escritura.notariaId);
        const correo = armarCorreo('PF', c, { nombre: nt?.nombre ?? c.escritura.notariaNombre, correo: c.escritura.notariaCorreo ?? nt?.correo }, { matriculas: m.casos.filter((y) => y.contratos.some((k) => c.contratos.includes(k))).map((y) => y.matricula) });
        const fechaTxt = op.fecha.split('-').reverse().join('-');
        c.gestiones.push({ id: nuevoId('g'), fecha: op.registrada, usuarioId: 'portal', comentario: antes ? `El locatario cambió por el portal su fecha de firma: ${antes.fecha.split('-').reverse().join('-')} → ${fechaTxt}.` : `El locatario agendó por el portal la firma para el ${fechaTxt}.`, actividadAnterior: null, actividadNueva: null, origen: 'PORTAL', notificacion: enviado ? undefined : { plantilla: 'PF', asunto: correo.asunto, para: correo.para, cc: correo.cc, adjuntos: [], cuerpo: correo.cuerpo, automatica: true } });
        if (c.actividadId === 'firma-locatario') {
          c.escritura.fechaFirmaAcordada = op.fecha;
          if (c.llamadaAgendada) c.agenda = (c.agenda ?? []).map((x) => (x.estado === 'PENDIENTE' ? { ...x, estado: 'REPROGRAMADA' as const } : x));
          const dia = sumarHabiles(op.fecha, 1);
          c.llamadaAgendada = { fecha: dia, franja: 'Durante la jornada', nota: `El locatario agendó por el portal: verificar si firmó el ${fechaTxt}`, porId: 'portal', registrada: op.registrada.slice(0, 10), origen: 'PORTAL', tipo: 'VERIFICAR_FIRMA' };
          c.agenda = [...(c.agenda ?? []), { ...c.llamadaAgendada, estado: 'PENDIENTE' }];
          c.proximaGestionManual = dia;
        }
        enviado = true;
        return c;
      }) };
      const movidos = op.codigos.reduce((mundo, codigo) => {
        const c = mundo.casos.find((x) => x.codigo === codigo);
        return clasificarSolo(mundo, codigo, c ? clasificarPorCitaFirma(c, op.fecha) : null, op.registrada.slice(0, 10), op.registrada);
      }, tras);
      // Queda claro en la vista de Erika que lo agendó el locatario.
      return { ...movidos, casos: movidos.casos.map((c) => (op.codigos.includes(c.codigo) && c.llamadaAgendada?.tipo === 'VERIFICAR_FIRMA' && c.llamadaAgendada.origen !== 'PORTAL' ? { ...c, llamadaAgendada: { ...c.llamadaAgendada, origen: 'PORTAL' as const, nota: `El locatario agendó por el portal: ${c.llamadaAgendada.nota}` } } : c)) };
    }
    case 'corte-factura':
      return m;
    case 'revision-fechas': {
      const porCodigo = new Map(op.lotes.map((l) => [l.codigo, l.decisiones]));
      return { ...m, casos: m.casos.map((c) => { const d = porCodigo.get(c.codigo); return d ? resolverDudas(c, d, op.usuarioId, op.fechaHora) : c; }) };
    }
    case 'actividad-config':
      Object.assign(ACT[op.id], op.patch);
      return { ...m };
    case 'config':
      // Se recalculan los indicadores: plazos, ANS y tarifa pueden haber cambiado.
      aplicarCambio(op.cambio);
      return { ...m, casos: [...m.casos] };
    case 'usuario-editar':
      // La lista base también se actualiza para que el cambio no se pierda al subir otra base.
      Object.assign(USUARIOS.find((u) => u.id === op.id) ?? {}, op.patch);
      return { ...m, usuarios: m.usuarios.map((u) => (u.id === op.id ? { ...u, ...op.patch } : u)) };
    case 'horario':
      return { ...m, usuarios: m.usuarios.map((u) => (u.id === op.usuarioId ? { ...u, horario: op.h ?? undefined } : u)) };
    case 'usuario-nuevo':
      return m.usuarios.some((u) => u.id === op.u.id) ? m : { ...m, usuarios: [...m.usuarios, op.u] };
    case 'equipo':
      return {
        ...m,
        usuarios: m.usuarios.map((u) => {
          if (u.id !== op.m.usuarioId) return u;
          if (op.m.accion === 'RETIRAR') return { ...u, activo: false };
          const orden = op.m.grupo === 'CONTACTO' ? u.ordenReparto ?? Math.max(0, ...m.usuarios.filter((x) => x.grupo === 'CONTACTO').map((x) => x.ordenReparto ?? 0)) + 1 : u.ordenReparto;
          return { ...u, grupo: op.m.grupo, activo: true, ordenReparto: orden };
        }),
      };
    default: return m;
  }
};

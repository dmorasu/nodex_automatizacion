'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
import { Encabezado } from '@/components/inmuebles/shell';
import { avisar, Boton, Buscable, miles, Campo, cx, Entrada, Icon, Modal, Pestanas, Pildora, Selector, Tarjeta } from '@/components/inmuebles/ui';
import { analistaPara, cargaPorUsuario, validarNuevoCaso, type DatosNuevoCaso } from '@/lib/inmuebles/dominio/motor';
import type { Caso, Contacto } from '@/lib/inmuebles/dominio/tipos';
import { FLUJOS_ASIGNACION } from '@/lib/inmuebles/dominio/actividades';
import { COM, COMERCIALES, MUNICIPIOS, etiquetaMunicipio, regionalDe, TIPOS_INMUEBLE } from '@/lib/inmuebles/datos/catalogos';
import { descargarXlsx, leerLibro } from '@/lib/inmuebles/datos/excel';
import { HOJA_CARGUE, hojasPlantillaCargue, MARCA_EJEMPLO, OBLIGATORIAS_CARGUE } from '@/lib/inmuebles/datos/plantilla-cargue';
import { celularValido, correoValido, diagnosticoContacto, errorCelular, errorCorreo, errorFijo, fijoValido } from '@/lib/inmuebles/dominio/contactabilidad';
import { nombreUsuario, useDatos } from '@/components/inmuebles/store';
import { alertasCreacion, buscarParaActualizarPrg, separarDerivados, sugerirLocatarios } from '@/lib/inmuebles/dominio/creacion';

const VACIO: DatosNuevoCaso = {
  fechaAsignacion: '', flujoAsignacion: '', prg: '', tipoContrato: 'LF', contratos: [''], locatario: '', tipoDocumento: 'NIT', documento: '', municipioLocatario: '',
  contactos: [{ nombre: '', correo: '', telefono: '', telefonoFijo: '' }], comerciales: [''], opcionCompra: 0, tipoInmueble: 'Apartamento', descripcionInmueble: '', matricula: '', municipio: '', regional: '',
};

/** Casos ya registrados que comparten contrato, matrícula o documento con los datos nuevos. */
const relacionadosCon = (d: Partial<DatosNuevoCaso>, casos: Caso[]) => {
  const k = new Set((d.contratos ?? []).filter(Boolean));
  const mat = d.matricula?.trim().toUpperCase();
  return casos.filter((c) => c.contratos.some((x) => k.has(x)) || (mat && c.matricula === mat) || (d.documento && c.documento === d.documento));
};

/* ------------------------------------ Individual ------------------------------------ */
function Individual() {
  const { casos, usuarios, crear, crearVarios, hoy, asignaciones, crearComercial, actualizarDatos } = useDatos();
  const router = useRouter();
  const [d, setD] = useState<DatosNuevoCaso>(VACIO);
  const [extras, setExtras] = useState<{ prg: string; matricula: string; municipio: string; tipoInmueble: string; descripcionInmueble: string; opcionCompra: number }[]>([]);
  const [intento, setIntento] = useState(false);
  const [paso, setPaso] = useState(0);
  const [confirmarSinContacto, setConfirmarSinContacto] = useState(false);
  // Confirmación expresa de que el dato llegó así del banco: se pide una sola vez, al salir del paso de contacto.
  const [contactoConfirmado, setContactoConfirmado] = useState(false);
  const set = <K extends keyof DatosNuevoCaso>(k: K, v: DatosNuevoCaso[K]) => { setD((x) => ({ ...x, [k]: v })); setConfirmarSinContacto(false); if (k === 'contactos') setContactoConfirmado(false); };
  const dc = useMemo(() => diagnosticoContacto(d.contactos), [d.contactos]);
  const errores = useMemo(() => validarNuevoCaso({ ...d, contratos: d.contratos.filter(Boolean) }, casos, hoy), [d, casos, hoy]);
  const err = (k: string) => (intento ? errores[k] : undefined);
  const munOpts = useMemo(() => MUNICIPIOS.map((m) => ({ v: etiquetaMunicipio(m), t: etiquetaMunicipio(m), d: m.r })), []);
  const comOpts = COMERCIALES.map((c) => ({ v: c.id, t: c.nombre, d: c.correo }));
  const rel = useMemo(() => relacionadosCon(d, casos), [d.contratos.join(), d.matricula, d.documento, casos]);
  const alertas = useMemo(() => alertasCreacion(casos, { contrato: d.contratos[0], prg: d.prg, matricula: d.matricula, documento: d.documento, locatario: d.locatario }), [casos, d.contratos.join(), d.prg, d.matricula, d.documento, d.locatario]);
  const sugeridos = useMemo(() => (d.locatario.trim().length >= 3 || d.documento.length >= 3 ? [...new Map([...sugerirLocatarios(casos, d.documento), ...sugerirLocatarios(casos, d.locatario)].map((c) => [c.documento, c])).values()].filter((c) => c.documento !== d.documento) : []), [casos, d.locatario, d.documento]);
  const cambioPrg = useMemo(() => (d.contratos[0] && d.matricula && d.prg ? buscarParaActualizarPrg(casos, d.contratos[0], d.matricula, d.prg).caso : undefined), [casos, d.contratos.join(), d.matricula, d.prg]);
  const actualizarPrg = async () => { const c = cambioPrg!; if (!(await actualizarDatos(c.codigo, { prgs: [...c.prgs, { ...c.prgs[c.prgs.length - 1], prg: d.prg, fecha: hoy }] }, `Banco cambia PRG: ${c.prgs.at(-1)?.prg} → ${d.prg}.`))) return; avisar('PRG actualizado. El caso sigue en su actividad, con el mismo responsable y su tiempo.'); router.push(`/inmuebles/caso?id=${c.codigo}`); };
  const usarLocatario = (c: Caso) => setD((x) => ({ ...x, locatario: c.locatario, tipoDocumento: c.tipoDocumento as 'NIT' | 'CC', documento: c.documento, municipioLocatario: c.municipioLocatario ?? x.municipioLocatario, contactos: structuredClone(c.contactos), comerciales: c.comerciales.length ? [...c.comerciales] : x.comerciales }));
  const analista = useMemo(() => analistaPara({ contratos: d.contratos.filter(Boolean), responsableManualId: null }, 'contacto-inicial', usuarios, cargaPorUsuario(casos), asignaciones), [d.contratos.join(), usuarios, casos, asignaciones]);
  const n = Object.keys(errores).length;
  const pasos = [
    { titulo: 'Asignación', campos: ['flujoAsignacion', 'fechaAsignacion', 'prg', 'contratos'] },
    { titulo: 'Locatario y contacto', campos: ['locatario', 'documento'] },
    { titulo: 'Inmueble', campos: ['matricula', 'municipio', 'opcionCompra'] },
    { titulo: 'Gerente comercial', campos: ['comerciales'] },
  ];
  const avanzar = () => {
    setIntento(true);
    const faltantes = pasos[paso].campos.filter((k) => errores[k]);
    if (faltantes.length) return avisar(`Completa los datos obligatorios de este paso: ${faltantes.map((k) => errores[k]).join(' ')}`, 'error');
    if (paso === 1 && errores.contactos && !contactoConfirmado) { setConfirmarSinContacto(true); return; }
    setIntento(false); setPaso((p) => Math.min(p + 1, pasos.length - 1));
  };
  const guardar = async () => {
    setIntento(true);
    const bloqueantes = Object.keys(errores).filter((k) => k !== 'contactos');
    if (bloqueantes.length) return avisar(`Revisa ${bloqueantes.length} ${bloqueantes.length === 1 ? 'campo' : 'campos'} marcados en rojo.`, 'error');
    if (errores.contactos && !contactoConfirmado) { setPaso(1); setConfirmarSinContacto(true); return; }
    if (extras.some((x) => !x.prg.trim() || !x.matricula.trim() || !x.municipio)) return avisar('Completa PRG, matrícula y municipio de cada inmueble adicional.', 'error');
    const base = { ...d, contratos: d.contratos.filter(Boolean), comerciales: d.comerciales.filter(Boolean), regional: regionalDe(d.municipio) };
    // El servidor valida y crea: si rechaza, se muestra el motivo y no se sale de la pantalla
    if (extras.length) {
      try {
        const r = await crearVarios([base, ...extras.map((x) => ({ ...base, ...x, regional: regionalDe(x.municipio) }))]);
        if (r.errores.length) return avisar(r.errores.map((e) => `Inmueble ${e.fila}: ${e.error}`).join(' · '), 'error');
      } catch (e) { return avisar((e as Error).message, 'error'); }
    }
    const yaExiste = casos.some((c) => c.contratos.includes(d.contratos[0]));
    let codigo = '';
    if (!extras.length) { try { codigo = await crear(base, [], !yaExiste); } catch (e) { return avisar((e as Error).message, 'error'); } }
    if (extras.length) { avisar(`${extras.length + 1} inmuebles creados en el contrato ${d.contratos[0]}, con un solo correo inicial.`); router.push('/inmuebles'); return; }
    avisar(`Caso creado y asignado a ${nombreUsuario(analista)}. ${!dc.correoOk || (!dc.telPrincipalOk && !dc.otroTelefono) ? `Quedó en Escalado al banco: usa «Notificar al banco» para que actualice los datos.${dc.correoOk ? ' El correo inicial sí salió.' : ''}` : 'El correo inicial ya salió: llama al locatario para apoyarlo.'} Carga los documentos de Mercurio cuando puedas; no frenan el contacto.`);
    router.push(`/inmuebles/caso?id=${codigo}&tab=docs`);
  };
  const lista = <T,>(arr: T[], i: number, v: T) => arr.map((x, j) => (j === i ? v : x));
  const [nuevoCom, setNuevoCom] = useState<{ nombre: string; correo: string } | null>(null);
  const crearGerente = async () => {
    if (!nuevoCom?.nombre.trim()) return avisar('Escribe el nombre del gerente.', 'error');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(nuevoCom.correo)) return avisar('Escribe un correo válido.', 'error');
    if (COMERCIALES.some((c) => c.nombre.toLowerCase().replace(' [ejemplo]', '') === nuevoCom.nombre.trim().toLowerCase())) return avisar('Ese gerente ya está en el listado: búscalo.', 'error');
    let id: string;
    try { id = await crearComercial(nuevoCom.nombre, nuevoCom.correo); } catch (e) { return avisar((e as Error).message, 'error'); }
    const i = d.comerciales.findIndex((x) => !x);
    set('comerciales', i >= 0 ? lista(d.comerciales, i, id) : [...d.comerciales, id].slice(0, 5));
    setNuevoCom(null); avisar('Gerente comercial creado y agregado al listado.');
  };
  return (
    <div>
      <ol className="mb-5 grid grid-cols-2 gap-2 md:grid-cols-4" aria-label="Pasos para crear un caso">
        {pasos.map((p, i) => <li key={p.titulo} className={cx('rounded-lg border px-3 py-2 text-sm', i === paso ? 'border-primario bg-primario-suave font-semibold text-tinta' : i < paso ? 'border-green-300 bg-green-50 text-green-800' : 'border-borde-suave text-tinta-tenue')}><span className="mr-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-white text-xs">{i < paso ? '✓' : i + 1}</span>{p.titulo}</li>)}
      </ol>
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-5">
        {paso === 0 && <>
        <Tarjeta titulo="Datos de Bizagi">
          <div className="grid gap-4 md:grid-cols-3">
            <Campo etiqueta="Flujo Asignación" req error={err('flujoAsignacion')}><Selector value={d.flujoAsignacion ?? ''} onChange={(e) => set('flujoAsignacion', e.target.value as DatosNuevoCaso['flujoAsignacion'])}><option value="">Selecciona…</option>{FLUJOS_ASIGNACION.map((x) => <option key={x}>{x}</option>)}</Selector></Campo>
            <Campo etiqueta="Fecha de asignación" req error={err('fechaAsignacion')} ayuda="La fecha en que Bizagi asignó el caso; desde ella corren los ANS."><Entrada type="date" max={hoy} value={d.fechaAsignacion} onChange={(e) => set('fechaAsignacion', e.target.value)} /></Campo>
            <Campo etiqueta="PRG" req error={err('prg')}><Entrada value={d.prg} onChange={(e) => set('prg', e.target.value.toUpperCase())} placeholder="PRG_2026_1234567" /></Campo>
            <Campo etiqueta="Tipo de contrato"><Selector value={d.tipoContrato} onChange={(e) => set('tipoContrato', e.target.value as 'LF' | 'AO')}><option value="LF">LF · Leasing financiero</option><option value="AO">AO · Arrendamiento operativo</option></Selector></Campo>
            <Campo etiqueta="Contrato principal y derivados" req error={err('contratos')} ayuda="El primero es el principal: con él consulta el locatario en el portal. Hasta 4 derivados. Solo números." className="md:col-span-3">
              <div className="flex flex-wrap gap-2">
                {d.contratos.map((k, i) => (
                  <div key={i} className="flex items-center gap-1">
                    <Entrada className="w-36" inputMode="numeric" placeholder={i === 0 ? 'Principal' : 'Derivado'} value={k} onChange={(e) => set('contratos', lista(d.contratos, i, e.target.value.replace(/\D/g, '')))} />
                    {d.contratos.length > 1 && <button onClick={() => set('contratos', d.contratos.filter((_, j) => j !== i))} className="text-tinta-tenue hover:text-rojo" aria-label="Quitar"><Icon n="x" /></button>}
                  </div>
                ))}
                {d.contratos.length < 5 && <Boton v="fantasma" icono="plus" onClick={() => set('contratos', [...d.contratos, ''])}>Agregar contrato derivado</Boton>}
              </div>
            </Campo>
          </div>
        </Tarjeta>
        </>}
        {paso === 1 && <>
        <Tarjeta titulo="Locatario">
          {sugeridos.length > 0 && <div className="mb-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900"><b>Este locatario ya existe.</b> Elígelo para no volver a digitar: <span className="mt-1 flex flex-wrap gap-1.5">{sugeridos.slice(0, 5).map((c) => <button key={c.documento} type="button" onClick={() => usarLocatario(c)} className="rounded-md bg-white px-2 py-1 font-medium ring-1 ring-blue-200 hover:bg-blue-100">{c.locatario} · {c.tipoDocumento} {c.documento}</button>)}</span></div>}
          <div className="grid gap-4 md:grid-cols-3">
            <Campo etiqueta="Nombre o razón social" req error={err('locatario')} className="md:col-span-2"><Entrada value={d.locatario} onChange={(e) => set('locatario', e.target.value)} /></Campo>
            <Campo etiqueta="Ciudad del locatario"><Buscable opciones={munOpts} valor={d.municipioLocatario} onCambio={(v) => set('municipioLocatario', v)} placeholder="Escribe la ciudad" /></Campo>
            <Campo etiqueta="Tipo de documento"><Selector value={d.tipoDocumento} onChange={(e) => set('tipoDocumento', e.target.value as 'NIT' | 'CC')}><option>NIT</option><option>CC</option></Selector></Campo>
            <Campo etiqueta="Número de documento" req error={err('documento') ?? (d.tipoDocumento === 'NIT' && d.documento.length > 10 ? 'El NIT admite máximo 10 dígitos en total, incluido el dígito de verificación.' : undefined)} ayuda={d.tipoDocumento === 'NIT' ? 'Solo números. Máximo 10 dígitos en total, incluido el dígito de verificación.' : 'Solo números.'}><Entrada inputMode="numeric" maxLength={d.tipoDocumento === 'NIT' ? 10 : undefined} value={d.documento} onChange={(e) => set('documento', d.tipoDocumento === 'NIT' ? e.target.value.replace(/\D/g, '').slice(0, 10) : e.target.value.replace(/\D/g, ''))} /></Campo>
          </div>
          <div className="mt-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-semibold">Contacto principal <span className="ml-1 rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-red-700">Obligatorio</span><span className="block text-xs font-normal text-tinta-tenue">Nombre, correo y teléfono son necesarios para enviar la solicitud inicial al locatario.</span></span>{d.contactos.length < 5 && <Boton v="fantasma" icono="plus" onClick={() => set('contactos', [...d.contactos, { nombre: '', correo: '', telefono: '' }])}>Agregar contacto</Boton>}</div>
            {err('contactos') && <p className="mb-2 text-xs text-rojo">{err('contactos')}</p>}
            <p className="mb-2 text-xs font-medium text-tinta-suave">Teléfono de contacto obligatorio: registra celular o teléfono fijo. Si diligencias celular, debe tener 10 dígitos.</p>
            <div className="space-y-2">
                {d.contactos.map((c, i) => {
                const up = (k: keyof Contacto, v: string) => set('contactos', lista(d.contactos, i, { ...c, [k]: v }));
                return (
                  <div key={i} className="grid items-end gap-2 md:grid-cols-[1fr_1fr_150px_170px_auto]">
                    <Campo etiqueta={i === 0 ? 'Nombre del contacto principal' : 'Nombre'} req={i === 0} error={i === 0 && intento && !c.nombre.trim() ? 'Obligatorio.' : undefined}><Entrada placeholder={i === 0 ? 'Nombre completo' : 'Nombre'} value={c.nombre} onChange={(e) => up('nombre', e.target.value)} /></Campo>
                    <Campo etiqueta={i === 0 ? 'Correo del contacto principal' : 'Correo'} req={i === 0} error={errorCorreo(c.correo) ?? (i === 0 && intento && !c.correo.trim() ? 'Obligatorio.' : undefined)}><Entrada type="email" placeholder="nombre@empresa.com" value={c.correo} onChange={(e) => up('correo', e.target.value.trim())} /></Campo>
                    <Campo etiqueta="Celular · 10 dígitos" error={errorCelular(c.telefono) ?? (i === 0 && intento && !c.telefono.trim() && !c.telefonoFijo?.trim() ? 'Ingresa celular o teléfono fijo.' : undefined)}><Entrada inputMode="numeric" maxLength={10} placeholder="3001234567" value={c.telefono} onChange={(e) => up('telefono', e.target.value.replace(/\D/g, '').slice(0, 10))} /></Campo>
                    <Campo etiqueta="Teléfono fijo · con indicativo" error={errorFijo(c.telefonoFijo)}><Entrada inputMode="tel" placeholder="604 604 1990" value={c.telefonoFijo ?? ''} onChange={(e) => up('telefonoFijo', e.target.value.replace(/[^\d\s+()-]/g, '').slice(0, 20))} /></Campo>
                    {i > 0 ? <button onClick={() => set('contactos', d.contactos.filter((_, j) => j !== i))} className="text-tinta-tenue hover:text-rojo" aria-label="Quitar"><Icon n="x" /></button> : <span className="w-4" />}
                  </div>
                );
              })}
            </div>
          </div>
        </Tarjeta>
        </>}
        {paso === 2 && <>
        <Tarjeta titulo="Inmueble">
          <div className="grid gap-4 md:grid-cols-3">
            <Campo etiqueta="Matrícula inmobiliaria" req error={err('matricula')}><Entrada value={d.matricula} onChange={(e) => set('matricula', e.target.value.toUpperCase())} placeholder="50C-123456" /></Campo>
            <Campo etiqueta="Municipio del inmueble" req error={err('municipio')} ayuda={d.municipio ? `Regional: ${regionalDe(d.municipio)} (automática)` : 'La regional se asigna sola.'}><Buscable opciones={munOpts} valor={d.municipio} onCambio={(v) => set('municipio', v)} placeholder="Escribe el municipio" /></Campo>
            <Campo etiqueta="Tipo de inmueble"><Selector value={d.tipoInmueble} onChange={(e) => set('tipoInmueble', e.target.value)}>{TIPOS_INMUEBLE.map((t) => <option key={t}>{t}</option>)}</Selector></Campo>
            <Campo etiqueta="Descripción" className="md:col-span-2"><Entrada value={d.descripcionInmueble} onChange={(e) => set('descripcionInmueble', e.target.value)} placeholder="Ej.: Apto 203 Torre 2, parqueadero 15" /></Campo>
            <Campo etiqueta="Opción de compra ($)" req error={err('opcionCompra')}><Entrada inputMode="numeric" value={d.opcionCompra ? miles(d.opcionCompra) : ''} onChange={(e) => set('opcionCompra', Number(e.target.value.replace(/\D/g, '')) || 0)} /></Campo>
          </div>
          {extras.map((x, i) => { const up = (cambio: Partial<typeof x>) => setExtras((l) => l.map((y, j) => (j === i ? { ...y, ...cambio } : y))); return (
            <div key={i} className="mt-4 rounded-lg border border-borde p-3">
              <div className="mb-2 flex items-center justify-between text-sm font-semibold">Inmueble {i + 2}<button type="button" onClick={() => setExtras((l) => l.filter((_, j) => j !== i))} className="text-tinta-tenue hover:text-rojo" aria-label="Quitar"><Icon n="x" /></button></div>
              <div className="grid gap-3 md:grid-cols-3">
                <Campo etiqueta="PRG" req><Entrada value={x.prg} onChange={(e) => up({ prg: e.target.value.toUpperCase() })} placeholder="PRG_2026_1234567" /></Campo>
                <Campo etiqueta="Matrícula inmobiliaria" req><Entrada value={x.matricula} onChange={(e) => up({ matricula: e.target.value.toUpperCase() })} /></Campo>
                <Campo etiqueta="Municipio del inmueble" req><Buscable opciones={munOpts} valor={x.municipio} onCambio={(v) => up({ municipio: v })} placeholder="Escribe el municipio" /></Campo>
                <Campo etiqueta="Tipo de inmueble"><Selector value={x.tipoInmueble} onChange={(e) => up({ tipoInmueble: e.target.value })}>{TIPOS_INMUEBLE.map((t) => <option key={t}>{t}</option>)}</Selector></Campo>
                <Campo etiqueta="Descripción"><Entrada value={x.descripcionInmueble} onChange={(e) => up({ descripcionInmueble: e.target.value })} /></Campo>
                <Campo etiqueta="Opción de compra ($)"><Entrada inputMode="numeric" value={x.opcionCompra ? miles(x.opcionCompra) : ''} onChange={(e) => up({ opcionCompra: Number(e.target.value.replace(/\D/g, '')) || 0 })} /></Campo>
              </div>
              {alertasCreacion(casos, { prg: x.prg, matricula: x.matricula, contrato: d.contratos[0] }).map((a) => <p key={a.texto} className="mt-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">{a.texto}</p>)}
            </div>
          ); })}
          <Boton v="fantasma" icono="plus" className="mt-3" onClick={() => setExtras((l) => [...l, { prg: '', matricula: '', municipio: d.municipio, tipoInmueble: d.tipoInmueble, descripcionInmueble: '', opcionCompra: 0 }])}>Agregar otro PRG y matrícula a este contrato</Boton>
        </Tarjeta>
        </>}
        {paso === 3 && <>
        <Tarjeta titulo="Gerente(s) comercial(es) del banco *">
          {err('comerciales') && <p className="mb-2 text-xs text-rojo">{err('comerciales')}</p>}
          <div className="space-y-2">
            {d.comerciales.map((id, i) => (
              <div key={i} className="grid items-center gap-2 md:grid-cols-[1fr_1fr_auto]">
                <Buscable opciones={comOpts} valor={id} onCambio={(v) => set('comerciales', lista(d.comerciales, i, v))} placeholder="Buscar gerente comercial" />
                <Entrada disabled value={COM[id]?.correo ?? ''} placeholder="Correo (automático)" />
                {i > 0 ? <button onClick={() => set('comerciales', d.comerciales.filter((_, j) => j !== i))} className="text-tinta-tenue hover:text-rojo" aria-label="Quitar"><Icon n="x" /></button> : <span className="w-4" />}
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-2">
              {d.comerciales.length < 5 && <Boton v="fantasma" icono="plus" onClick={() => set('comerciales', [...d.comerciales, ''])}>Otro gerente</Boton>}
              {!nuevoCom && <button type="button" onClick={() => setNuevoCom({ nombre: '', correo: '' })} className="text-xs font-medium text-primario hover:underline">¿No está en el listado? Crear gerente comercial</button>}
            </div>
            {nuevoCom && (
              <div className="grid items-end gap-2 rounded-lg border border-primario/40 bg-primario-suave/40 p-3 md:grid-cols-[1fr_1fr_auto]">
                <Campo etiqueta="Nombre del gerente" req><Entrada value={nuevoCom.nombre} onChange={(e) => setNuevoCom({ ...nuevoCom, nombre: e.target.value })} /></Campo>
                <Campo etiqueta="Correo" req><Entrada type="email" value={nuevoCom.correo} onChange={(e) => setNuevoCom({ ...nuevoCom, correo: e.target.value.trim() })} placeholder="nombre@bancolombia.com.co" /></Campo>
                <div className="flex gap-1"><Boton v="fantasma" onClick={() => setNuevoCom(null)}>Cancelar</Boton><Boton onClick={crearGerente}>Crear</Boton></div>
              </div>
            )}
          </div>
        </Tarjeta>
        </>}
        <div className="flex items-center justify-between gap-3">
          <Boton v="secundario" disabled={paso === 0} onClick={() => { setIntento(false); setPaso((p) => Math.max(0, p - 1)); }}>Anterior</Boton>
          {paso < pasos.length - 1 && <Boton icono="arrow-right" onClick={avanzar}>Continuar</Boton>}
        </div>
      </div>
      <div className="xl:sticky xl:top-20 xl:self-start">
        <Tarjeta titulo="Antes de crear">
          <ul className="space-y-3 text-sm">
            {intento && dc.requiereBanco && <li className="flex gap-2 rounded-md bg-amber-50 p-2 text-amber-900"><Icon n="flag" className="mt-0.5 h-4 w-4 shrink-0" /><span>Falta correo o teléfono del contacto principal: quedaría en <b>Escalado al banco</b>.</span></li>}
            <li className="flex gap-2"><Icon n="user" className="mt-0.5 h-4 w-4 shrink-0 text-primario" /><span>{d.contratos.some(Boolean) ? <>Queda asignado a <b>{nombreUsuario(analista)}</b>{rel.length > 0 && ' (misma persona que los demás casos del contrato)'}.</> : 'Al escribir el contrato verás a quién queda asignado.'}</span></li>
          </ul>
          {alertas.length > 0 && <div className="mt-4 space-y-1.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">{alertas.map((a) => <p key={a.texto}>{a.caso ? <Link href={`/inmuebles/caso?id=${a.caso.codigo}`} className="font-semibold hover:underline">{a.texto}</Link> : a.texto}</p>)}{alertas.some((a) => a.tipo === 'CONTRATO') && <p>Si el banco cambió el número de PRG de un inmueble que ya está, usa <b>Actualizar PRG masivo</b> o el botón de abajo. Si es un inmueble nuevo, continúa: entra en Contacto inicial con la misma analista, sin nuevo correo inicial.</p>}{cambioPrg && <Boton v="secundario" className="mt-1 w-full" icono="edit" onClick={actualizarPrg}>Es cambio de PRG: actualizar {cambioPrg.prgs.at(-1)?.prg}</Boton>}</div>}
          {intento && n > 0 && <div className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-rojo">Faltan {n} {n === 1 ? 'dato' : 'datos'}: {Object.values(errores).slice(0, 3).join(' ')}</div>}
          <p className="mt-4 rounded-lg bg-fondo p-3 text-sm text-tinta-suave"><b className="text-tinta">Al crear</b> sale la Plantilla 1 si el correo es válido. <b className="text-tinta">Luego:</b> llama al locatario y carga Mercurio.</p>
          {paso === pasos.length - 1 && <Boton className="mt-3 w-full" icono="check" onClick={guardar}>Crear caso</Boton>}
          <button className="mt-2 w-full text-center text-xs text-tinta-tenue hover:text-tinta" onClick={() => { setD(VACIO); setIntento(false); }}>Limpiar formulario</button>
        </Tarjeta>
      </div>
      <Modal abierto={confirmarSinContacto && !!errores.contactos} onCerrar={() => setConfirmarSinContacto(false)} titulo="Revisa los datos del contacto principal" pie={<><Boton v="secundario" onClick={() => setConfirmarSinContacto(false)}>Corregir ahora</Boton><Boton v={dc.requiereBanco ? 'peligro' : 'primario'} icono="check" onClick={() => { setContactoConfirmado(true); setConfirmarSinContacto(false); setIntento(false); if (paso === 1) setPaso(2); }}>{dc.requiereBanco ? 'Llegó así: continuar y avisar al banco' : 'Llegó así: continuar con alerta'}</Boton></>}>
        <p className="text-sm font-medium text-rojo">{errores.contactos}</p>
        <p className="mt-3 text-sm">Si el dato está mal escrito, corrígelo. Si el caso llegó así del banco, puedes continuar:</p>
        {dc.requiereBanco ? (
          <p className="mt-2 rounded-md bg-amber-50 p-2 text-xs text-amber-900">El caso queda en <b>Escalado al banco</b> con su tipificación, y en la ficha aparece el botón <b>Notificar al banco</b>. {dc.correoOk ? 'El correo inicial sí sale, porque el correo principal es válido.' : 'El correo inicial NO sale al locatario ni al comercial, porque falta un correo principal válido.'}</p>
        ) : (
          <p className="mt-2 rounded-md bg-blue-50 p-2 text-xs text-blue-900">Hay otro número en el caso ({dc.otroTelefono?.nombre || 'otro contacto'}), así que <b>no se avisa al banco</b>: llama a ese número y queda una alerta para actualizar el dato. El correo inicial sale con normalidad.</p>
        )}
        <p className="mt-2 text-xs text-tinta-tenue">Queda en la línea de tiempo. Esta versión no transmite correos reales.</p>
      </Modal>
    </div>
    </div>
  );
}

/* -------------------------------- Actualización de PRG ------------------------------- */
/** El banco cambia el PRG de un inmueble: el caso sigue igual (actividad, analista, historial y tiempo). */
function ActualizarPrgMasivo() {
  const { casos, actualizarDatos, hoy } = useDatos();
  const [abierto, setAbierto] = useState(false);
  const [filas, setFilas] = useState<{ fila: number; contrato: string; matricula: string; prg: string; caso?: Caso; error?: string }[] | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const plantilla = () => descargarXlsx('plantilla_actualizar_prg.xlsx', [{ nombre: 'PRG', filas: [['CONTRATO', 'MATRICULA', 'PRG NUEVO']], anchos: [18, 20, 26] }]);
  const leer = async (f: File) => {
    const libro = await leerLibro(f);
    const raw = Object.values(libro)[0] ?? [];
    const cab = (raw[0] ?? []).map(n2);
    const iC = cab.indexOf('CONTRATO'), iM = cab.indexOf('MATRICULA'), iP = cab.indexOf('PRGNUEVO');
    if (iC < 0 || iM < 0 || iP < 0) return avisar('El archivo debe traer CONTRATO, MATRICULA y PRG NUEVO. Descarga la plantilla.', 'error');
    const vistos = new Set<string>();
    setFilas(raw.slice(1).filter((r) => r.some(Boolean)).map((r, i) => {
      const contrato = (r[iC] ?? '').trim(), matricula = (r[iM] ?? '').trim().toUpperCase(), prg = (r[iP] ?? '').trim().toUpperCase();
      const res = buscarParaActualizarPrg(casos, contrato, matricula, prg);
      const error = res.error ?? (vistos.has(prg) ? 'PRG repetido en el archivo.' : undefined);
      vistos.add(prg);
      return { fila: i + 2, contrato, matricula, prg, caso: res.caso, error };
    }));
  };
  const validas = filas?.filter((f) => !f.error) ?? [];
  const aplicar = async () => {
    let n = 0;
    for (const f of validas) { const c = f.caso!; const ant = c.prgs.at(-1)?.prg; if (await actualizarDatos(c.codigo, { prgs: [...c.prgs, { ...c.prgs[c.prgs.length - 1], prg: f.prg, fecha: hoy }] }, `Banco cambia PRG: ${ant} → ${f.prg}.`)) n++; }
    if (n) avisar(`${n} PRG actualizados. Los casos siguen en su misma actividad.`); setAbierto(false); setFilas(null);
  };
  return <>
    <Boton v="secundario" icono="edit" onClick={() => setAbierto(true)}>Actualizar PRG masivo</Boton>
    <Modal abierto={abierto} onCerrar={() => setAbierto(false)} ancho="max-w-3xl" titulo="Actualizar PRG masivo" pie={<><Boton v="secundario" onClick={() => setAbierto(false)}>Cancelar</Boton><Boton icono="check" disabled={!validas.length} onClick={aplicar}>Actualizar {validas.length} PRG</Boton></>}>
      <p className="text-sm text-tinta-suave">El caso conserva actividad, responsable, historial y tiempo. En la trazabilidad queda «Banco cambia PRG».</p>
      <div className="mt-3 flex flex-wrap gap-2"><Boton v="secundario" icono="download" onClick={plantilla}>Descargar plantilla</Boton><input ref={ref} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void leer(f); e.target.value = ''; }} /><Boton icono="upload" onClick={() => ref.current?.click()}>Subir archivo</Boton></div>
      {filas && <div className="mt-3 max-h-72 overflow-auto rounded-lg border border-borde"><table className="w-full text-xs"><thead className="sticky top-0 bg-fondo text-left"><tr>{['Fila', 'Contrato', 'Matrícula', 'PRG actual', 'PRG nuevo', 'Resultado'].map((h) => <th key={h} className="px-2 py-1.5 font-medium">{h}</th>)}</tr></thead><tbody>{filas.map((f) => <tr key={f.fila} className={cx('border-t border-borde-suave', f.error && 'bg-red-50/60')}><td className="px-2 py-1">{f.fila}</td><td className="px-2 py-1">{f.contrato}</td><td className="px-2 py-1">{f.matricula}</td><td className="px-2 py-1">{f.caso?.prgs.at(-1)?.prg ?? '—'}</td><td className="px-2 py-1">{f.prg}</td><td className="px-2 py-1">{f.error ? <span className="text-rojo">{f.error}</span> : <span className="text-green-700">Lista</span>}</td></tr>)}</tbody></table></div>}
    </Modal>
  </>;
}

/* ---------------------------------- Cargue masivo ---------------------------------- */
const n2 = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const buscarMunicipio = (txt: string) => {
  const t = n2(txt);
  if (!t) return '';
  const exact = MUNICIPIOS.find((m) => n2(etiquetaMunicipio(m)) === t || n2(m.m) === t);
  return exact ? etiquetaMunicipio(exact) : '';
};

interface FilaCargue { fila: number; datos: DatosNuevoCaso; errores: string[]; avisos: string[]; sinBanco?: boolean }

function Cargue() {
  const { casos, crearVarios, hoy, crearComercial } = useDatos();
  const [filas, setFilas] = useState<FilaCargue[] | null>(null);
  const [archivo, setArchivo] = useState('');
  const [creados, setCreados] = useState<string[] | null>(null);
  const [rechazados, setRechazados] = useState<FilaCargue[]>([]);
  const [confirmarMasivo, setConfirmarMasivo] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const plantilla = () => descargarXlsx('plantilla_cargue_casos.xlsx', hojasPlantillaCargue(hoy, 'ninguno'));
  const leer = async (f: File) => {
    setArchivo(f.name); setCreados(null); setRechazados([]); setFilas(null);
    const libro = await leerLibro(f);
    const raw = libro[HOJA_CARGUE] ?? Object.values(libro)[0] ?? [];
    // Los encabezados van después de las instrucciones: es la primera fila que trae la columna PRG.
    const iCab = raw.findIndex((r) => r.map(n2).includes('PRG'));
    if (iCab < 0) return avisar('El archivo no tiene la fila de encabezados de la plantilla. Descarga la plantilla y úsala.', 'error');
    const cab = raw[iCab].map(n2);
    const col = (nombre: string) => cab.indexOf(n2(nombre));
    const faltan = OBLIGATORIAS_CARGUE.filter((c) => col(c) < 0);
    if (faltan.length) return avisar(`Al archivo le faltan columnas: ${faltan.join(', ')}. Descarga la plantilla y úsala.`, 'error');
    const prgsArchivo = new Map<string, number>();
    const out: FilaCargue[] = [];
    raw.forEach((r, idx) => {
      if (idx <= iCab || !r.some((x) => x)) return;
      const v = (c: string) => (col(c) >= 0 ? r[col(c)] ?? '' : '').trim();
      if (v('LOCATARIO').toUpperCase().startsWith(MARCA_EJEMPLO)) return; // fila de muestra de la plantilla
      const fila = idx + 1;
      const contactos: Contacto[] = [1, 2, 3, 4, 5].map((n) => ({ nombre: v(`CONTACTO ${n} NOMBRE`), telefono: v(`CONTACTO ${n} CELULAR`).replace(/\D/g, ''), telefonoFijo: v(`CONTACTO ${n} FIJO`), correo: v(`CONTACTO ${n} CORREO`) }))
        .filter((c, i) => i === 0 || c.nombre || c.correo || c.telefono || c.telefonoFijo);
      const municipio = buscarMunicipio(v('MUNICIPIO INMUEBLE'));
      // Hasta 5 gerentes, igual que la creación manual. Uno que no esté en el listado necesita su correo para crearse.
      const gerentes = [1, 2, 3, 4, 5].map((n) => ({ n, nombre: v(`GERENTE COMERCIAL ${n}`), correo: v(`CORREO GERENTE COMERCIAL ${n}`), com: COMERCIALES.find((c) => n2(c.nombre) === n2(v(`GERENTE COMERCIAL ${n}`))) })).filter((g) => g.nombre);
      // Los valores de lista se comparan contra la hoja Listas: si no coinciden, la fila no se crea con un dato inventado.
      const flujo = FLUJOS_ASIGNACION.find((x) => n2(x) === n2(v('FLUJO ASIGNACION')));
      const tipoInmueble = TIPOS_INMUEBLE.find((x) => n2(x) === n2(v('TIPO INMUEBLE')));
      const d: DatosNuevoCaso = {
        fechaAsignacion: v('FECHA ASIGNACION').slice(0, 10), flujoAsignacion: flujo ?? '', prg: v('PRG').toUpperCase(), tipoContrato: v('TIPO CONTRATO').toUpperCase() === 'AO' ? 'AO' : 'LF',
        contratos: [v('CONTRATO'), ...separarDerivados(v('CONTRATOS DERIVADOS'))].filter(Boolean), locatario: v('LOCATARIO'), tipoDocumento: v('TIPO DOCUMENTO').toUpperCase() === 'CC' ? 'CC' : 'NIT',
        documento: v('DOCUMENTO').replace(/\D/g, ''), municipioLocatario: buscarMunicipio(v('CIUDAD LOCATARIO')), contactos,
        comerciales: [...new Set(gerentes.flatMap((g) => (g.com ? [g.com.id] : correoValido(g.correo) ? [`nuevo:${g.nombre}|${g.correo}`] : [])))],
        opcionCompra: Number(v('OPCION DE COMPRA').replace(/\D/g, '')) || 0, tipoInmueble: tipoInmueble ?? '', descripcionInmueble: v('DESCRIPCION INMUEBLE'),
        matricula: v('MATRICULA').toUpperCase(), municipio, regional: regionalDe(municipio),
      };
      const CAMPO: Record<string, string> = { flujoAsignacion: 'FLUJO ASIGNACION', fechaAsignacion: 'FECHA ASIGNACION', prg: 'PRG', contratos: 'CONTRATO', locatario: 'LOCATARIO', documento: 'DOCUMENTO', opcionCompra: 'OPCION DE COMPRA', comerciales: 'GERENTE COMERCIAL 1', matricula: 'MATRICULA', municipio: 'MUNICIPIO INMUEBLE' };
      const validacion = validarNuevoCaso(d, casos, hoy);
      const errs = Object.entries(validacion).filter(([campo]) => campo !== 'contactos').map(([campo, mensaje]) => `${CAMPO[campo] ?? campo}: ${mensaje}`);
      const deLista = (col: string, ok: boolean) => { if (!ok) errs.push(`${col}: «${v(col) || 'vacío'}» no está en la hoja Listas; cópialo de allí tal cual.`); };
      if (v('FLUJO ASIGNACION') && !flujo) { errs.splice(0, errs.length, ...errs.filter((x) => !x.startsWith('FLUJO ASIGNACION'))); deLista('FLUJO ASIGNACION', false); }
      deLista('TIPO CONTRATO', ['LF', 'AO'].includes(v('TIPO CONTRATO').toUpperCase()));
      deLista('TIPO DOCUMENTO', ['NIT', 'CC'].includes(v('TIPO DOCUMENTO').toUpperCase()));
      deLista('TIPO INMUEBLE', !!tipoInmueble);
      if (v('CIUDAD LOCATARIO') && !d.municipioLocatario) deLista('CIUDAD LOCATARIO', false);
      if (/[;,\s]/.test(v('PRG'))) errs.push('PRG: registra un solo PRG por fila.');
      if (/[;,\s]/.test(v('CONTRATO'))) errs.push('CONTRATO: un solo contrato principal por fila; los demás van en CONTRATOS DERIVADOS.');
      if (separarDerivados(v('CONTRATOS DERIVADOS')).length > 4) errs.push('CONTRATOS DERIVADOS: máximo 4.');
      if (separarDerivados(v('CONTRATOS DERIVADOS')).some((x) => /\D/.test(x))) errs.push('CONTRATOS DERIVADOS: solo números, separados por punto y coma (;).');
      if (/[;,]/.test(v('MATRICULA'))) errs.push('MATRICULA: una sola matrícula por fila, la de ese PRG.');
      if (v('MUNICIPIO INMUEBLE') && !municipio) errs.push(`MUNICIPIO INMUEBLE: «${v('MUNICIPIO INMUEBLE')}» no está en la hoja Listas; cópialo de allí tal cual.`);
      if (d.prg && prgsArchivo.has(d.prg)) errs.push(`PRG: repetido en el archivo (fila ${prgsArchivo.get(d.prg)}).`);
      if (d.prg) prgsArchivo.set(d.prg, fila);
      const avisos: string[] = [];
      contactos.forEach((c, i) => {
        const n = i + 1;
        if (c.telefono && !celularValido(c.telefono)) avisos.push(`CONTACTO ${n} CELULAR: debe tener 10 dígitos; tiene ${c.telefono.length}.`);
        if (c.telefonoFijo && !fijoValido(c.telefonoFijo)) avisos.push(`CONTACTO ${n} FIJO: 7 a 12 dígitos, con indicativo.`);
        if (c.correo && !correoValido(c.correo)) avisos.push(`CONTACTO ${n} CORREO: formato no válido.`);
      });
      const dc = diagnosticoContacto(contactos);
      if (validacion.contactos || dc.incompleto) avisos.unshift(dc.requiereBanco ? `Contacto: ${validacion.contactos ?? 'datos por actualizar'} Queda en Escalado al banco.${dc.correoOk ? '' : ' No sale el correo inicial.'}` : `Contacto: teléfono por actualizar; hay otro número (${dc.otroTelefono?.nombre || 'otro contacto'}), así que no se avisa al banco.`);
      for (const g of gerentes) if (!g.com) { if (correoValido(g.correo)) avisos.push(`GERENTE COMERCIAL ${g.n}: «${g.nombre}» no está en el listado; se creará con el correo indicado.`); else errs.push(`GERENTE COMERCIAL ${g.n}: «${g.nombre}» no está en el listado; escribe su correo en CORREO GERENTE COMERCIAL ${g.n}.`); }
      for (const al of alertasCreacion(casos, { contrato: d.contratos[0], prg: undefined, matricula: d.matricula, documento: d.documento, locatario: d.locatario })) avisos.push(al.texto);
      const otraRazon = out.find((x) => x.datos.documento === d.documento && x.datos.locatario.trim().toUpperCase() !== d.locatario.trim().toUpperCase());
      if (d.documento && otraRazon) avisos.push(`DOCUMENTO: en la fila ${otraRazon.fila} este documento es de ${otraRazon.datos.locatario}.`);
      out.push({ fila, datos: d, errores: [...new Set(errs)].filter((e) => !(gerentes.length && e.startsWith('Elige el gerente'))), avisos, sinBanco: !dc.requiereBanco });
    });
    if (!out.length) return avisar('El archivo no trae casos: las filas de «EJEMPLO -» se ignoran.', 'error');
    setFilas(out);
  };
  const validas = filas?.filter((f) => !f.errores.length) ?? [];
  const conAvisoContacto = validas.filter((f) => f.avisos.some((a) => a.startsWith('Contacto:')) && !f.sinBanco).length;
  const crearTodos = async (confirmado = false) => {
    if (conAvisoContacto > 0 && !confirmado) { setConfirmarMasivo(true); return; }
    // Gerentes nuevos (no estaban en el listado): se crean una sola vez y se reemplazan en las filas.
    const nuevos = new Map<string, string>();
    try {
      for (const f of validas) for (const id of f.datos.comerciales) {
        if (id.startsWith('nuevo:') && !nuevos.has(id)) { const [nombre, correo] = id.slice(6).split('|'); nuevos.set(id, await crearComercial(nombre, correo)); }
      }
      const datos = validas.map((f) => ({ ...f.datos, comerciales: f.datos.comerciales.map((id) => nuevos.get(id) ?? id) }));
      const r = await crearVarios(datos);
      // Las filas que rechazó el servidor se suman a las que ya tenían errores en la vista previa
      const delServidor = r.errores.map((e) => ({ ...validas[e.fila - 1], errores: [e.error] }));
      setRechazados([...(filas?.filter((f) => f.errores.length > 0) ?? []), ...delServidor]);
      setCreados(r.creados); setFilas(null);
    } catch (e) { avisar((e as Error).message, 'error'); }
  };
  const porContrato = useMemo(() => new Set(validas.map((f) => f.datos.contratos[0])).size, [filas]);
  return (
    <div className="space-y-5">
      <Tarjeta titulo="Cargue masivo desde Excel">
        <div className="flex flex-wrap items-center gap-3">
          <Boton v="secundario" icono="download" onClick={plantilla}>Descargar plantilla</Boton>
          <input ref={ref} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void leer(f); e.target.value = ''; }} />
          <Boton icono="upload" onClick={() => ref.current?.click()}>Subir archivo (.xlsx o .csv)</Boton>
          {archivo && <span className="text-sm text-tinta-suave">{archivo}</span>}
          <ActualizarPrgMasivo />
        </div>
        <p className="mt-3 text-xs text-tinta-tenue">La plantilla trae tres hojas: Instrucciones, Casos (la que se llena, una fila por PRG) y Listas (valores para copiar y pegar tal cual).</p>
      </Tarjeta>
      {filas && (
        <Tarjeta titulo={`Vista previa · ${filas.length} ${filas.length === 1 ? 'fila' : 'filas'}`} sub={`${validas.length} listas para crear (${porContrato} ${porContrato === 1 ? 'contrato' : 'contratos'}, un solo correo inicial por contrato) · ${filas.length - validas.length} con errores: corrígelas en el Excel y vuelve a subirlo.`} acciones={<Boton icono="check" disabled={!validas.length} onClick={() => crearTodos()}>Crear {validas.length} casos</Boton>} cuerpo="p-0">
          <div className="max-h-[520px] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-fondo text-left text-xs text-tinta-suave"><tr>{['Fila', 'Estado', 'Contrato', 'PRG', 'Matrícula', 'Locatario', 'Municipio', 'Contactos', 'Gerentes', 'Qué corregir o revisar'].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.fila} className={cx('border-t border-borde-suave align-top', f.errores.length > 0 && 'bg-red-50/50')}>
                    <td className="px-3 py-2 tabular-nums text-tinta-tenue">{f.fila}</td>
                    <td className="px-3 py-2">{f.errores.length ? <Pildora className="bg-red-100 text-red-700">Rechazada</Pildora> : f.avisos.some((a) => a.startsWith('Contacto:')) ? <Pildora className="bg-amber-50 text-amber-800">Lista · revisar contacto</Pildora> : <Pildora className="bg-green-50 text-green-700">Lista</Pildora>}</td>
                    <td className="px-3 py-2 tabular-nums">{f.datos.contratos.join(', ')}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs">{f.datos.prg}</td>
                    <td className="whitespace-nowrap px-3 py-2">{f.datos.matricula}</td>
                    <td className="px-3 py-2">{f.datos.locatario}</td>
                    <td className="px-3 py-2 text-xs">{f.datos.municipio}{f.datos.regional && <span className="block text-tinta-tenue">{f.datos.regional}</span>}</td>
                    <td className="px-3 py-2 text-xs tabular-nums">{f.datos.contactos.length}</td>
                    <td className="px-3 py-2 text-xs tabular-nums">{f.datos.comerciales.length}</td>
                    <td className="px-3 py-2 text-xs">{f.errores.map((e) => <div key={e} className="text-rojo">{e}</div>)}{f.avisos.map((a) => <div key={a} className="text-tinta-suave">{a}</div>)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Tarjeta>
      )}
      {creados && (
        <Tarjeta titulo={rechazados.length ? 'Resultado de la carga' : 'Carga realizada exitosamente'}>
          <p className="text-sm text-tinta-suave">Registros cargados: <b>{creados.length}</b> · Rechazados: <b>{rechazados.length}</b>. Quedaron en Contacto inicial, con la llamada agendada. El correo inicial sale uno por contrato, a los que tienen correo válido.</p>
          {rechazados.length > 0 && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs"><b className="text-red-800">Corrige estos registros y vuelve a cargarlos:</b><ul className="mt-1 list-disc space-y-1 pl-5 text-red-800">{rechazados.map((f) => <li key={f.fila}>Fila {f.fila}{f.datos.prg ? ` (${f.datos.prg})` : ''}: {f.errores.join(' · ')}</li>)}</ul></div>}
          {creados.length > 0 && <>
            <p className="mt-3 rounded-lg bg-primario-suave/50 p-2.5 text-sm"><b>Siguiente paso interno:</b> descarga de Mercurio los documentos de cada contrato y cárgalos en su caso. No bloquea las llamadas; la alerta queda hasta que se complete.</p>
            <div className="mt-2 flex flex-wrap gap-2">{creados.map((c) => <Link key={c} href={`/inmuebles/caso?id=${c}&tab=docs`} className="rounded-md bg-fondo px-2 py-1 text-sm font-medium text-primario hover:underline">{casos.find((x) => x.codigo === c)?.prgs.at(-1)?.prg ?? c} · cargar Mercurio</Link>)}</div>
          </>}
        </Tarjeta>
      )}
      <Modal abierto={confirmarMasivo} onCerrar={() => setConfirmarMasivo(false)} titulo="Hay datos de contacto que irían al banco" pie={<><Boton v="secundario" onClick={() => setConfirmarMasivo(false)}>Revisar archivo</Boton><Boton v="peligro" icono="check" onClick={() => { setConfirmarMasivo(false); crearTodos(true); }}>Continuar con {conAvisoContacto} caso(s)</Boton></>}>
        <p className="text-sm">{conAvisoContacto} caso(s) quedarán <b>Sin validación de datos de contacto</b> y se registrará un aviso simulado a <b>Marbel y Michael</b>, porque no hay ningún número válido o falta el correo o el nombre principal.</p>
        <p className="mt-2 text-xs text-tinta-tenue">Queda en la trazabilidad. Esta versión de pruebas no transmite correos reales.</p>
      </Modal>
    </div>
  );
}

export default function NuevoCaso() {
  const [tab, setTab] = useState<'elegir' | 'uno' | 'cargue'>('elegir');
  const router = useRouter();
  const { usuario, hoy } = useDatos();
  // Solo el equipo de contacto (y la coordinación) crea casos: escrituración, catastro y jurídico no.
  if (usuario && usuario.rol !== 'COORDINADOR' && usuario.grupo !== 'CONTACTO') return <Tarjeta><p className="text-sm text-tinta-suave">La creación de casos la hace el equipo de contacto con el locatario.</p></Tarjeta>;
  return (
    <>
      <Encabezado titulo="Nuevo caso" />
      {tab === 'elegir' && <div className="grid gap-4 md:grid-cols-2">
        <Tarjeta titulo="Crear un caso">
          <Boton icono="plus" onClick={() => setTab('uno')}>Crear caso individual</Boton>
        </Tarjeta>
        <Tarjeta titulo="Cargue masivo desde Excel">
          <div className="flex flex-wrap gap-2">
            <Boton v="secundario" icono="download" onClick={() => descargarXlsx('plantilla_cargue_casos.xlsx', hojasPlantillaCargue(hoy, 'ninguno'))}>Descargar plantilla Excel</Boton>
            <Boton icono="upload" onClick={() => setTab('cargue')}>Ir al cargue masivo</Boton>
          </div>
        </Tarjeta>
      </div>}
      {tab === 'uno' && <Modal abierto onCerrar={() => setTab('elegir')} titulo="Crear un caso · paso a paso" ancho="max-w-6xl" pie={<div className="flex w-full justify-between gap-2"><Boton v="secundario" icono="upload" onClick={() => setTab('cargue')}>Cambiar a cargue masivo</Boton><Boton v="secundario" onClick={() => setTab('elegir')}>Volver a opciones</Boton></div>}><div className="max-h-[76vh] overflow-y-auto p-1"><Individual /></div></Modal>}
      {tab === 'cargue' && <><div className="mb-4 flex flex-wrap gap-2"><Boton v="secundario" onClick={() => setTab('elegir')}>Volver a opciones de creación</Boton><Boton v="secundario" icono="plus" onClick={() => setTab('uno')}>Crear un caso individual</Boton></div><Cargue /></>}
    </>
  );
}


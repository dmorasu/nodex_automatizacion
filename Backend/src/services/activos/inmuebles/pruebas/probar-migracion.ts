// Prueba del cargue inicial contra la base real (solo imprime conteos y validaciones; no guarda datos).
import fs from 'node:fs';
import { USUARIOS } from '../lib/datos/catalogos';
import { fechaCelda, HOJA_BASE, leerHojaPorNombre, migrarFilas } from '../lib/datos/migracion';
import { diasCalendario, hoy } from '../lib/dominio/calendario';
import { resumenANS } from '../lib/dominio/indicadores';
const ruta = process.argv[2];
const t0 = Date.now();
const filas = await leerHojaPorNombre(fs.readFileSync(ruta), HOJA_BASE);
const r = migrarFilas(filas, USUARIOS, hoy());
const ok = r.filas.filter((f) => f.caso), err = r.filas.filter((f) => !f.caso);
console.log('filas leídas', filas.length, '| casos', r.filas.length, '| cargables', ok.length, '| con error', err.length, '| con avisos', ok.filter((f) => f.avisos.length).length, '| ms', Date.now() - t0);
const cnt = (xs: string[]) => Object.entries(xs.reduce<Record<string, number>>((m, x) => ((m[x] = (m[x] ?? 0) + 1), m), {})).sort((a, b) => b[1] - a[1]).slice(0, 12);
console.log('estados', cnt(r.casos.map((c) => c.estado)));
console.log('actividades', cnt(r.casos.map((c) => c.actividadId)));
console.log('analistas', cnt(r.casos.map((c) => c.analistaId ?? 'sin asignar')));
console.log('errores (tipo)', cnt(err.flatMap((f) => f.errores.map((e) => e.replace(/«.*?»|\(.*?\)/g, '…')))));
console.log('avisos (tipo)', cnt(ok.flatMap((f) => f.avisos.map((e) => e.replace(/«.*?»|\(.*?\)|\d{4}-\d\d-\d\d/g, '…')))));
console.log('gestiones migradas', r.casos.reduce((s, c) => s + c.gestiones.length, 0), '| tramos prom', (r.casos.reduce((s, c) => s + c.historial.length, 0) / r.casos.length).toFixed(1));
console.log('contratos en tabla de asignación', r.tabla.actual.size, cnt([...r.tabla.actual.values()].map((x) => x.analistaId)));
console.log('comerciales nuevos', r.comercialesNuevos.length);
const fin = r.casos.filter((c) => c.hitos.solicitudMutacion);
const res = fin.map((c) => resumenANS(c, hoy()));
console.log('radicados', fin.length, '| cumplen 90d', res.filter((x) => x.cumpleContractual).length);
// Validación: días calendario asignación→radicación vs columna CD de la base
const porCod = new Map(filas.map((x) => [x.c.A?.trim().toUpperCase(), x.c]));
let igual = 0, dif1 = 0, distinto = 0; const ejemplos: string[] = [];
for (const c of fin) { const cd = Number(porCod.get(c.codigo)?.CD); if (!cd) continue; const nuestro = resumenANS(c, hoy()).diasCalendario; if (nuestro === cd) igual++; else if (Math.abs(nuestro - cd) === 1) dif1++; else { distinto++; if (ejemplos.length < 5) ejemplos.push(` vs `); } }
console.log('días a radicación (BU) vs CD: iguales', igual, '| ±1 día', dif1, '| distintos', distinto);
// ¿Hasta qué fecha cuenta la base la columna CD? Probar BT (buen registro), BW (fecha fin cierre) y BU (radicación).
for (const col of ['BT', 'BW', 'BU']) {
  let ok2 = 0, tot = 0;
  for (const [, c] of porCod) { const cd = Number(c?.CD); const fa = fechaCelda(c?.B); const f = fechaCelda(c?.[col]); if (!cd || !fa || !f) continue; tot++; if (diasCalendario(fa, f) + 1 === cd) ok2++; }
  console.log(`CD = asignación → ${col} + 1: ${ok2} de ${tot}`);
}
const act = r.casos.filter((c) => c.estado === 'EN TRÁMITE' || c.estado === 'SUSPENDIDO');
console.log('errores en casos activos', err.filter((f) => /TRAMITE|TRÁMITE|SUSPENDIDO/i.test(porCod.get(f.codigo)?.AE ?? '')).length);
console.log('activos', act.length, '| activos sin analista', act.filter((c) => !c.analistaId).length, cnt(act.filter((c) => !c.analistaId).map((c) => c.actividadId)));
console.log('JSON KB', Math.round(JSON.stringify(r.casos).length / 1024));
/**
 * Alertas al crear un caso (individual o masivo): lo que ya existe en la plataforma. Ninguna bloquea por sí sola,
 * salvo el PRG repetido: es la persona quien decide con la información a la vista.
 */
import type { Caso } from './tipos';

const norm = (s?: string | null) => (s ?? '').toString().trim().toUpperCase();
const soloDig = (s?: string | null) => (s ?? '').toString().replace(/\D/g, '');

export interface AlertaCreacion { tipo: 'PRG' | 'CONTRATO' | 'MATRICULA' | 'DOCUMENTO'; texto: string; caso?: Caso }

export const prgsDe = (c: Caso) => c.prgs.map((p) => norm(p.prg));

export const alertasCreacion = (casos: Caso[], f: { contrato?: string; prg?: string; matricula?: string; documento?: string; locatario?: string }): AlertaCreacion[] => {
  const out: AlertaCreacion[] = [];
  const contrato = norm(f.contrato), prg = norm(f.prg), matricula = norm(f.matricula), doc = soloDig(f.documento), nombre = norm(f.locatario);
  const conPrg = prg ? casos.find((c) => prgsDe(c).includes(prg)) : undefined;
  if (conPrg) out.push({ tipo: 'PRG', caso: conPrg, texto: `El PRG ${f.prg} ya existe en el contrato ${conPrg.contratos[0] ?? conPrg.codigo} (${conPrg.locatario}).` });
  if (contrato) { const c = casos.find((x) => x.contratos.map(norm).includes(contrato)); if (c) out.push({ tipo: 'CONTRATO', caso: c, texto: `El contrato ${f.contrato} ya existe (${c.locatario}).` }); }
  if (matricula) { const c = casos.find((x) => norm(x.matricula) === matricula && !x.contratos.map(norm).includes(contrato)); if (c) out.push({ tipo: 'MATRICULA', caso: c, texto: `La matrícula ${f.matricula} ya está en el contrato ${c.contratos[0] ?? c.codigo} (${c.locatario}).` }); }
  if (doc && nombre) { const c = casos.find((x) => soloDig(x.documento) === doc && norm(x.locatario) !== nombre); if (c) out.push({ tipo: 'DOCUMENTO', caso: c, texto: `El documento ${f.documento} ya está asociado a ${c.locatario} (contrato ${c.contratos[0] ?? c.codigo}).` }); }
  return out;
};

/** Locatarios ya creados que coinciden con lo que se está digitando (por nombre o número de documento). */
export const sugerirLocatarios = (casos: Caso[], texto: string, max = 6): Caso[] => {
  const t = norm(texto); const d = soloDig(texto);
  if (t.length < 3) return [];
  const vistos = new Map<string, Caso>();
  for (const c of casos) {
    if ((d.length >= 3 && soloDig(c.documento).includes(d)) || norm(c.locatario).includes(t)) { const k = soloDig(c.documento) || norm(c.locatario); if (!vistos.has(k)) vistos.set(k, c); }
    if (vistos.size >= max) break;
  }
  return [...vistos.values()];
};

/** Contratos derivados de una celda: separados por «;» (también admite «,»), sin espacios ni repetidos. Hasta 4. */
export const separarDerivados = (v?: string | number | null) => [...new Set(String(v ?? '').split(/[;,]/).map((x) => x.trim()).filter(Boolean))];

/**
 * Actualización de PRG: el banco cambia el número, el caso es el mismo (misma actividad, analista, historial y tiempo).
 * Devuelve el caso con el PRG nuevo como vigente, o un motivo de rechazo.
 */
export const buscarParaActualizarPrg = (casos: Caso[], contrato: string, matricula: string, prgNuevo: string): { caso?: Caso; error?: string } => {
  const k = norm(contrato), m = norm(matricula), p = norm(prgNuevo);
  if (!k || !m || !p) return { error: 'Faltan datos: contrato, matrícula y PRG nuevo son obligatorios.' };
  const yaExiste = casos.find((c) => prgsDe(c).includes(p));
  if (yaExiste) return { error: `El PRG ${prgNuevo} ya existe en el contrato ${yaExiste.contratos[0] ?? yaExiste.codigo}.` };
  const delContrato = casos.filter((c) => c.contratos.map(norm).includes(k));
  if (!delContrato.length) return { error: `El contrato ${contrato} no existe.` };
  const caso = delContrato.find((c) => norm(c.matricula) === m);
  if (!caso) return { error: `La matrícula ${matricula} no está en el contrato ${contrato}.` };
  return { caso };
};

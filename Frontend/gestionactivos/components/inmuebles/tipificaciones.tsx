'use client';
import { fmt } from '@/lib/inmuebles/dominio/calendario';
import { ultimoDoc } from '@/lib/inmuebles/dominio/documentos';
import { avisaAlBanco, DOCS_BANCO, documentosDeVarios, motivosDeEtapa, TIPIFICACION_ILOCALIZADO, type Escalamiento, type MotivoEscalado } from '@/lib/inmuebles/dominio/tipificacion';
import type { Caso, ResultadoContacto } from '@/lib/inmuebles/dominio/tipos';
import { CalendarioHabil } from './calendario-habil';
import { Campo, cx, Entrada, Selector } from './ui';

/** Documentos incompletos: se elige, del listado que aporta el locatario, cuál hace falta. Igual en individual, contrato y masiva. */
export function TipificarDocs({ casos, valor, onCambio }: { casos: Caso[]; valor: string[]; onCambio: (v: string[]) => void }) {
  const tipos = documentosDeVarios(casos);
  const estado = (id: string) => { if (casos.length !== 1) return ''; const d = ultimoDoc(casos[0], id); return d ? d.estado.toLowerCase() : 'sin cargar'; };
  return (
    <div className="rounded-lg border border-primario/40 bg-primario-suave/30 p-3">
      <div className="text-sm font-semibold">¿Qué documento hace falta? <span className="text-rojo">*</span></div>
      <p className="mb-2 text-[11px] text-tinta-tenue">{casos.length > 1 ? `Se marca lo mismo en los ${casos.length} casos. ` : ''}Quedan en la trazabilidad, en el correo al locatario y en su portal.</p>
      <div className="space-y-1">
        {tipos.map((t) => {
          const marcado = valor.includes(t.id);
          return (
            <label key={t.id} className={cx('flex cursor-pointer items-start gap-2 rounded-md px-2 py-1 text-xs', marcado && 'bg-white')}>
              <input type="checkbox" className="mt-0.5" checked={marcado} onChange={(e) => onCambio(e.target.checked ? [...valor, t.id] : valor.filter((x) => x !== t.id))} />
              <span className="min-w-0 flex-1">{t.nombre}</span>
              {estado(t.id) && <span className="shrink-0 text-[11px] text-tinta-tenue">{estado(t.id)}</span>}
            </label>
          );
        })}
      </div>
    </div>
  );
}

/** Locatario ilocalizado: por qué queda así. La misma lista de resultados de contacto, sin los que lograron contacto. */
export function TipificarIlocalizado({ valor, onCambio, sugerido }: { valor: ResultadoContacto | ''; onCambio: (v: ResultadoContacto | '') => void; sugerido?: boolean }) {
  return (
    <div className="rounded-lg border border-primario/40 bg-primario-suave/30 p-3">
      <Campo etiqueta="¿Por qué queda ilocalizado?" req ayuda={sugerido ? 'Sugerido por la última llamada. Puedes cambiarlo.' : undefined}>
        <Selector value={valor} onChange={(e) => onCambio(e.target.value as ResultadoContacto | '')}>
          <option value="">Selecciona la tipificación</option>
          {[...new Set(TIPIFICACION_ILOCALIZADO.map((r) => r.grupo))].map((g) => <optgroup key={g} label={g}>{TIPIFICACION_ILOCALIZADO.filter((r) => r.grupo === g).map((r) => <option key={r.id} value={r.id}>{r.etiqueta}</option>)}</optgroup>)}
        </Selector>
      </Campo>
    </div>
  );
}

/** Escalado al banco: por qué se escala. Si la última llamada ya lo dice, llega seleccionado (plazo, teléfono, correo). */
export function TipificarEscalado({ valor, onCambio, hoy, sugerido, enContacto = true }: { valor: Escalamiento | null; onCambio: (v: Escalamiento | null) => void; hoy: string; sugerido?: boolean; enContacto?: boolean }) {
  const motivos = motivosDeEtapa(enContacto);
  const docs = valor?.documentosBanco ?? [];
  return (
    <div className="space-y-2 rounded-lg border border-primario/40 bg-primario-suave/30 p-3">
      <Campo etiqueta="¿Por qué se escala al banco?" req ayuda={sugerido ? 'Sugerido por la última llamada. Puedes cambiarlo.' : undefined}>
        <Selector value={valor?.motivo ?? ''} onChange={(e) => onCambio(e.target.value ? { motivo: e.target.value as MotivoEscalado, fechaPlazo: valor?.fechaPlazo } : null)}>
          <option value="">Selecciona el motivo</option>
          {[...new Set(motivos.map((m) => m.grupo))].map((g) => <optgroup key={g} label={g}>{motivos.filter((m) => m.grupo === g).map((m) => <option key={m.id} value={m.id}>{m.etiqueta}</option>)}</optgroup>)}
        </Selector>
      </Campo>
      {valor?.motivo === 'AMPLIAR_PLAZO' && <Campo etiqueta="¿Para qué fecha pidió el plazo?" req ayuda={valor.fechaPlazo ? `El seguimiento queda para el ${fmt(valor.fechaPlazo)} y sale en el aviso al banco.` : 'Esa fecha será la del seguimiento.'}><CalendarioHabil sinTope hoy={hoy} minimo={hoy} valor={valor.fechaPlazo ?? ''} onCambio={(d) => onCambio({ ...valor, fechaPlazo: d })} /></Campo>}
      {valor?.motivo === 'NO_EN_MERCURIO' && <div><div className="text-xs font-medium">¿Qué no se encontró en Mercurio? <span className="text-rojo">*</span></div><div className="mt-1 space-y-1">{DOCS_BANCO.map((d) => <label key={d} className="flex cursor-pointer items-center gap-2 text-xs"><input type="checkbox" checked={docs.includes(d)} onChange={(e) => onCambio({ ...valor, documentosBanco: e.target.checked ? [...docs, d] : docs.filter((x) => x !== d) })} />{d}</label>)}</div></div>}
      {valor?.motivo === 'OTRO' && <Campo etiqueta="¿Cuál es el motivo?" req><Entrada value={valor.otroMotivo ?? ''} maxLength={300} onChange={(e) => onCambio({ ...valor, otroMotivo: e.target.value })} /></Campo>}
      {valor?.motivo === 'DESISTE_PROCESO' && <p className="text-[11px] text-ambar">Sale aviso a Marbel y Michael para que validen. El caso queda en Escalado al banco y solo pasa a Desistido con su confirmación.</p>}
      {valor && !avisaAlBanco(valor.motivo) && <p className="text-[11px] text-tinta-tenue">Este motivo queda en la trazabilidad y no genera aviso automático a Marbel y Michael.</p>}
    </div>
  );
}

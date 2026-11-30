'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from './store';
import { Entrada, Icon } from './ui';

// =====================================
// DIRECCIÓN DEL TRÁMITE CON GOOGLE (pedido del usuario, 2026-11-23: «tal cual lo hace Trámites»)
// Copia de CampoDireccion de Nodex Trámites: sugerencias de Google mientras se escribe (dirección o lugar)
// o un enlace de Google Maps pegado. Al elegir guarda el punto exacto y propone el municipio. Usa la API de
// la línea (/activos/inmuebles/direcciones), no /api/direcciones (esa pide perfil en Trámites).
// Sin Google configurado funciona como un campo normal.
// =====================================

export type LugarElegido = { latitud: number; longitud: number; nombre: string | null; municipioId: number | null };
type Sugerencia = { placeId: string; principal: string; secundario: string };
type Lugar = { direccion: string; nombre: string | null; latitud: number; longitud: number; municipio: { id: number } | null };

const esEnlaceMaps = (texto: string) => /^https?:\/\/\S*(google\.[a-z.]+\/maps|maps\.google\.|maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(texto.trim());
const nuevaSesion = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now()));
const mensaje = (e: unknown) => (e instanceof Error ? e.message : 'No se pudo consultar la dirección');

export function CampoDireccion({ valor, onCambio, onLugar }: {
  valor: string;
  onCambio: (texto: string) => void;
  // null = el texto cambió después de elegir: el punto ya no aplica
  onLugar: (lugar: LugarElegido | null) => void;
}) {
  const [disponible, setDisponible] = useState(false);
  const [sugerencias, setSugerencias] = useState<Sugerencia[]>([]);
  const [abierto, setAbierto] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [elegido, setElegido] = useState<string | null | undefined>(undefined); // nombre del lugar elegido
  const sesion = useRef(nuevaSesion());
  const recienElegido = useRef(false);

  useEffect(() => {
    api<{ disponible: boolean }>('/direcciones/disponible').then((r) => setDisponible(Boolean(r.disponible))).catch(() => setDisponible(false));
  }, []);

  // Sugerencias mientras escribe (espera a que deje de escribir)
  useEffect(() => {
    if (!disponible || recienElegido.current || valor.trim().length < 3 || esEnlaceMaps(valor)) {
      setSugerencias([]);
      return;
    }
    let vigente = true;
    const espera = setTimeout(async () => {
      try {
        setCargando(true);
        const r = await api<Sugerencia[]>(`/direcciones/sugerencias?q=${encodeURIComponent(valor.trim())}&sesion=${sesion.current}`);
        if (!vigente) return;
        setSugerencias(Array.isArray(r) ? r : []);
        setAbierto(true);
      } catch {
        /* sin conexión o sin Google: se deja escribir normal */
      } finally {
        if (vigente) setCargando(false);
      }
    }, 350);
    return () => { vigente = false; clearTimeout(espera); };
  }, [valor, disponible]);

  const aplicar = (lugar: Lugar) => {
    recienElegido.current = true;
    onCambio(lugar.direccion.slice(0, 100));
    onLugar({ latitud: lugar.latitud, longitud: lugar.longitud, nombre: lugar.nombre, municipioId: lugar.municipio?.id ?? null });
    setElegido(lugar.nombre);
    setSugerencias([]);
    setAbierto(false);
    sesion.current = nuevaSesion();
  };

  const elegir = async (s: Sugerencia) => {
    setCargando(true);
    setError(null);
    try {
      aplicar(await api<Lugar>(`/direcciones/lugares/${encodeURIComponent(s.placeId)}?sesion=${sesion.current}`));
    } catch {
      setError('No se pudo tomar la ubicación de ese lugar. Elija otra opción o pegue el enlace de Google Maps.');
    } finally {
      setCargando(false);
    }
  };

  const usarEnlace = async (url: string) => {
    setCargando(true);
    try {
      aplicar(await api<Lugar>('/direcciones/enlace', { method: 'POST', json: { url } }));
    } catch (e) {
      setError(mensaje(e));
    } finally {
      setCargando(false);
    }
  };

  return (
    <div className="relative">
      <div className="relative">
        <Entrada
          value={valor}
          maxLength={esEnlaceMaps(valor) ? 2000 : 100}
          autoComplete="off"
          className="pr-8"
          placeholder={disponible ? 'Dirección o lugar, o enlace de Google Maps' : undefined}
          onChange={(e) => {
            const texto = e.target.value;
            recienElegido.current = false;
            if (elegido !== undefined) { setElegido(undefined); onLugar(null); }
            setError(null);
            onCambio(texto);
            if (disponible && esEnlaceMaps(texto)) void usarEnlace(texto);
          }}
          onFocus={() => sugerencias.length > 0 && setAbierto(true)}
          onBlur={() => setTimeout(() => setAbierto(false), 150)}
        />
        {cargando && <span className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin rounded-full border-2 border-slate-300 border-t-transparent" />}
      </div>

      {elegido !== undefined && (
        <p className="mt-1 flex items-center gap-1 text-[11px] text-emerald-700">
          <Icon n="check" className="h-3 w-3" /> Ubicación tomada de Google Maps{elegido ? ` · ${elegido}` : ''}
        </p>
      )}
      {error && (
        <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-700">
          <Icon n="alert" className="h-3 w-3 shrink-0" /> {error}
        </p>
      )}

      {abierto && sugerencias.length > 0 && (
        <ul className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg" role="listbox">
          {sugerencias.map((s) => (
            <li key={s.placeId}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void elegir(s)}
                className="flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-cyan-50"
              >
                <Icon n="map" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="min-w-0">
                  <span className="block truncate text-xs font-medium text-slate-700">{s.principal}</span>
                  {s.secundario && <span className="block truncate text-[11px] text-slate-400">{s.secundario}</span>}
                </span>
              </button>
            </li>
          ))}
          <li className="px-3 pb-1 pt-1.5 text-[10px] text-slate-400">También puede pegar un enlace de Google Maps</li>
        </ul>
      )}
    </div>
  );
}

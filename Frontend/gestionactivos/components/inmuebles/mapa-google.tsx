'use client';
// MAPA DE CASOS POR MUNICIPIO CON GOOGLE MAPS (pedido del usuario, 2026-12-03: reemplaza el contorno de Colombia
// dibujado con D3). Usa la misma clave de navegador de Nodex Trámites (NEXT_PUBLIC_GOOGLE_MAPS_API_KEY), que debe
// permitir el dominio de Gestión de Activos. Sin clave, o si Google la rechaza, se muestra el mapa anterior.
import { useEffect, useMemo, useRef, useState } from 'react';
import { colorRiesgo } from './graficos';

export type PuntoMapa = { nombre: string; clave: string; lat: number; lon: number; valor: number; vencidos: number; riesgo: number; color?: string };

const claveMapa = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? '';
// Los marcadores avanzados piden un Map ID; «DEMO_MAP_ID» sirve mientras no haya uno propio (igual que Trámites)
const mapId = process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID';

// Google llama a window.gm_authFailure si rechaza la clave (p. ej. dominio no autorizado); el script carga igual
const EVENTO_RECHAZO = 'activos-google-clave-rechazada';
let rechazada = false;
if (typeof window !== 'undefined') {
  (window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => { rechazada = true; window.dispatchEvent(new Event(EVENTO_RECHAZO)); };
}

let carga: Promise<typeof google.maps> | null = null;
const cargarGoogle = () => {
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  if (carga) return carga;
  carga = new Promise((resolver, rechazar) => {
    const llamada = `__activosMapas${Date.now()}`;
    (window as unknown as Record<string, unknown>)[llamada] = () => resolver(window.google.maps);
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key: claveMapa, v: 'weekly', loading: 'async', libraries: 'marker', language: 'es', region: 'CO', callback: llamada })}`;
    script.async = true;
    script.onerror = () => { carga = null; rechazar(new Error('No se pudo cargar Google Maps')); };
    document.head.appendChild(script);
  });
  return carga;
};

const num = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Círculo del municipio: tamaño según los casos, color según el riesgo y el número adentro. */
const circulo = (p: PuntoMapa, max: number, clic: boolean) => {
  const tam = Math.round(16 + 34 * Math.sqrt(p.valor / Math.max(1, max)));
  const el = document.createElement('div');
  el.textContent = num(p.valor);
  el.style.cssText = `display:flex;align-items:center;justify-content:center;width:${tam}px;height:${tam}px;border-radius:9999px;`
    + `background:${colorRiesgo(p)};opacity:.85;border:2px solid #fff;box-shadow:0 1px 4px rgba(15,23,42,.35);color:#fff;`
    + `font:700 ${tam < 24 ? 10 : 12}px system-ui;cursor:${clic ? 'pointer' : 'default'};transform:translateY(50%)`;
  return el;
};

const detalle = (p: PuntoMapa, clic: boolean) =>
  `<div style="font:12px system-ui;color:#0f172a;min-width:150px"><div style="font-weight:700;margin-bottom:4px">${p.nombre}</div>`
  + `<div>Casos: <b>${num(p.valor)}</b></div><div style="color:#d03b3b">ANS vencido: <b>${num(p.vencidos)}</b></div>`
  + `<div style="color:#b77a00">En riesgo: <b>${num(p.riesgo)}</b></div>${clic ? '<div style="margin-top:4px;color:#0e7490">Clic para ver los casos</div>' : ''}</div>`;

/** Mapa de Google con los casos por municipio; `respaldo` es el mapa a mostrar si Google no está disponible. */
export function MapaGoogleCasos({ puntos, alto = 420, onClick, respaldo }: { puntos: PuntoMapa[]; alto?: number; onClick?: (clave: string) => void; respaldo: React.ReactNode }) {
  const caja = useRef<HTMLDivElement>(null);
  const mapa = useRef<google.maps.Map | null>(null);
  const info = useRef<google.maps.InfoWindow | null>(null);
  const marcas = useRef<google.maps.marker.AdvancedMarkerElement[]>([]);
  const alClic = useRef(onClick);
  const [listo, setListo] = useState(false);
  const [falla, setFalla] = useState(!claveMapa || rechazada);
  useEffect(() => { alClic.current = onClick; }, [onClick]);

  useEffect(() => {
    const avisar = () => setFalla(true);
    window.addEventListener(EVENTO_RECHAZO, avisar);
    return () => window.removeEventListener(EVENTO_RECHAZO, avisar);
  }, []);

  useEffect(() => {
    if (!claveMapa) return;
    let cancelado = false;
    cargarGoogle().then((maps) => {
      if (cancelado || !caja.current) return;
      mapa.current = new maps.Map(caja.current, {
        center: { lat: 4.4, lng: -73.6 }, zoom: 5, mapId, streetViewControl: false, mapTypeControl: false, fullscreenControl: true, gestureHandling: 'cooperative',
        // Colombia y un poco alrededor
        restriction: { latLngBounds: { north: 16.5, south: -6, west: -84, east: -64 }, strictBounds: false },
      });
      info.current = new maps.InfoWindow({ disableAutoPan: true });
      setListo(true);
    }).catch(() => setFalla(true));
    return () => { cancelado = true; };
  }, []);

  // Se repintan los círculos solo cuando cambian los datos (no en cada render del tablero)
  const huella = useMemo(() => JSON.stringify(puntos.map((p) => [p.clave, p.valor, p.vencidos, p.riesgo])), [puntos]);
  useEffect(() => {
    const m = mapa.current;
    if (!listo || !m) return;
    for (const x of marcas.current) x.map = null;
    const max = Math.max(1, ...puntos.map((p) => p.valor));
    const clic = !!alClic.current;
    const limites = new google.maps.LatLngBounds();
    // Los grandes primero, para que los pequeños queden encima y se puedan tocar
    marcas.current = [...puntos].sort((a, b) => b.valor - a.valor).map((p) => {
      const el = circulo(p, max, clic);
      const marca = new google.maps.marker.AdvancedMarkerElement({ map: m, position: { lat: p.lat, lng: p.lon }, content: el, title: `${p.nombre}: ${p.valor} casos` });
      el.addEventListener('mouseenter', () => { info.current?.setContent(detalle(p, clic)); info.current?.open({ map: m, anchor: marca }); });
      el.addEventListener('mouseleave', () => info.current?.close());
      marca.addListener('click', () => alClic.current?.(p.clave));
      limites.extend({ lat: p.lat, lng: p.lon });
      return marca;
    });
    if (puntos.length > 1) m.fitBounds(limites, 40);
    else if (puntos.length === 1) { m.setCenter({ lat: puntos[0].lat, lng: puntos[0].lon }); m.setZoom(9); }
  }, [listo, huella]);

  if (falla) return <>{respaldo}</>;
  return (
    <div className="relative w-full overflow-hidden rounded-lg">
      <div ref={caja} style={{ height: alto }} className="w-full bg-slate-100" />
      <div className="absolute bottom-6 left-2 flex gap-3 rounded-md bg-white/90 px-2 py-1 text-[10.5px] text-tinta-suave shadow-sm">
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#1baf7a]" />al día</span><span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#eda100]" />con riesgo</span><span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#d03b3b]" />más de la mitad con ANS vencido</span>
      </div>
    </div>
  );
}

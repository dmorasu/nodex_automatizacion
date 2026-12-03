'use client';
// MAPA DE CASOS CON OPENSTREETMAP (gratis y sin clave; pedido del usuario, 2026-12-03): se usa mientras no esté la
// clave de Google Maps para este dominio. Mismo esquema que el mapa de municipios del tablero de Trámites. Va en
// su propio archivo porque Leaflet solo funciona en el navegador (se carga con dynamic).
import 'leaflet/dist/leaflet.css';
import { useEffect } from 'react';
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { colorRiesgo } from './graficos';
import type { PuntoMapa } from './mapa-google';

const num = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Encuadra el mapa en los municipios con casos cada vez que cambian. */
function Encuadre({ puntos }: { puntos: PuntoMapa[] }) {
  const mapa = useMap();
  const huella = puntos.map((p) => p.clave).join('|');
  useEffect(() => {
    if (puntos.length > 1) mapa.fitBounds(puntos.map((p) => [p.lat, p.lon] as [number, number]), { padding: [30, 30] });
    else if (puntos.length === 1) mapa.setView([puntos[0].lat, puntos[0].lon], 9);
  }, [huella]);
  return null;
}

export default function MapaOsmCasos({ puntos, alto = 420, onClick }: { puntos: PuntoMapa[]; alto?: number; onClick?: (clave: string) => void }) {
  const max = Math.max(1, ...puntos.map((p) => p.valor));
  return (
    <div className="relative w-full overflow-hidden rounded-lg" style={{ height: alto }}>
      <MapContainer center={[4.6, -74.3]} zoom={5} scrollWheelZoom={false} className="isolate h-full w-full" attributionControl>
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' />
        <Encuadre puntos={puntos} />
        {/* Los grandes primero, para que los pequeños queden encima y se puedan tocar */}
        {[...puntos].sort((a, b) => b.valor - a.valor).map((p) => (
          <CircleMarker key={p.clave} center={[p.lat, p.lon]} radius={6 + Math.sqrt(p.valor / max) * 20}
            pathOptions={{ color: '#ffffff', weight: 2, fillColor: colorRiesgo(p), fillOpacity: 0.8 }}
            eventHandlers={onClick ? { click: () => onClick(p.clave) } : undefined}>
            <Tooltip direction="top" offset={[0, -4]}>
              <span className="block text-xs font-semibold">{p.nombre}</span>
              <span className="block text-xs">Casos: <b>{num(p.valor)}</b></span>
              <span className="block text-xs text-red-700">ANS vencido: <b>{num(p.vencidos)}</b></span>
              <span className="block text-xs text-amber-700">En riesgo: <b>{num(p.riesgo)}</b></span>
              {onClick && <span className="block text-[11px] text-cyan-700">Clic para ver los casos</span>}
            </Tooltip>
          </CircleMarker>
        ))}
      </MapContainer>
      <div className="absolute bottom-2 left-2 z-[1000] flex gap-3 rounded-md bg-white/90 px-2 py-1 text-[10.5px] text-tinta-suave shadow-sm">
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#1baf7a]" />al día</span><span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#eda100]" />con riesgo</span><span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#d03b3b]" />más de la mitad con ANS vencido</span>
      </div>
    </div>
  );
}

'use client';
import { arc, curveMonotoneX, geoArea, geoMercator, geoPath, hierarchy, line, pie, scaleBand, scaleLinear, scaleSqrt, treemap, treemapSquarify } from 'd3';
import React, { useEffect, useRef, useState } from 'react';
import { cx, num } from './ui';

/**
 * Gráficos de la versión de pruebas (D3 para escalas y formas, React para el SVG).
 * Reglas: marcas delgadas, extremos redondeados de 4px, 2px de separación, un solo eje,
 * leyenda con ≥2 series, tooltip al pasar el mouse y texto siempre en tinta (no en el color de la serie).
 * Paleta categórica validada (CVD) en orden fijo: azul, naranja, aguamarina, amarillo, magenta, verde, violeta, rojo.
 */
export const SERIE = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'];
export const ACTOR_COLOR: Record<string, string> = { GPA: SERIE[0], LOCATARIO: SERIE[1], BANCO: SERIE[2], NOTARIA: SERIE[3], REGISTRO: SERIE[4], CATASTRO: SERIE[5] };
export const ESTADO_COLOR = { bueno: '#0ca30c', aviso: '#fab219', serio: '#ec835a', critico: '#d03b3b' };
const TINTA = '#0f172a', TINTA2 = '#475569', TENUE = '#94a3b8', REJILLA = '#e2e8f0';

const useAncho = (min = 240) => {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((e) => setW(Math.max(min, Math.floor(e[0].contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [min]);
  return [ref, w] as const;
};

interface Tip { x: number; y: number; contenido: React.ReactNode }
const Tooltip = ({ t }: { t: Tip | null }) =>
  t ? (
    <div className="pointer-events-none absolute z-20 min-w-[120px] -translate-x-1/2 -translate-y-[calc(100%+10px)] rounded-lg border border-borde bg-white px-3 py-2 text-xs shadow-lg" style={{ left: t.x, top: t.y }}>
      {t.contenido}
    </div>
  ) : null;

export const Leyenda = ({ items, className }: { items: { nombre: string; color: string; valor?: React.ReactNode }[]; className?: string }) => (
  <div className={cx('flex flex-wrap gap-x-4 gap-y-1 text-xs text-tinta-suave', className)}>
    {items.map((i) => (
      <span key={i.nombre} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />{i.nombre}{i.valor !== undefined && <b className="font-semibold text-tinta">{i.valor}</b>}</span>
    ))}
  </div>
);

const FilaTip = ({ color, nombre, valor }: { color?: string; nombre: string; valor: React.ReactNode }) => (
  <div className="flex items-center justify-between gap-3 py-0.5">
    <span className="inline-flex items-center gap-1.5 text-tinta-suave">{color && <span className="h-2 w-2 rounded-sm" style={{ background: color }} />}{nombre}</span>
    <b className="tabular-nums text-tinta">{valor}</b>
  </div>
);

const rectRedondeado = (x: number, y: number, w: number, h: number, r: number) => {
  // redondea solo el extremo de datos (arriba); la base queda recta sobre el eje
  r = Math.min(r, w / 2, h);
  if (h <= 0 || w <= 0) return '';
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
};

export interface SerieDef { id: string; nombre: string; color: string }

/** Barras verticales: agrupadas o apiladas. Un solo eje. */
export function Barras({ categorias, series, valores, apilado, alto = 220, formato = (n: number) => num(n), etiquetasX, mostrarTotales }: {
  categorias: string[]; series: SerieDef[]; valores: Record<string, number[]>; apilado?: boolean; alto?: number; formato?: (n: number) => string; etiquetasX?: string[]; mostrarTotales?: boolean;
}) {
  const [ref, W] = useAncho();
  const [tip, setTip] = useState<Tip | null>(null);
  const m = { t: 18, r: 8, b: 26, l: 36 };
  const iw = Math.max(0, W - m.l - m.r), ih = alto - m.t - m.b;
  const totales = categorias.map((_, i) => series.reduce((s, se) => s + (valores[se.id]?.[i] ?? 0), 0));
  if (apilado && mostrarTotales === undefined) mostrarTotales = true;
  const max = Math.max(1, ...(apilado ? totales : series.flatMap((s) => valores[s.id] ?? [0])));
  const y = scaleLinear().domain([0, max]).nice(4).range([ih, 0]);
  const x = scaleBand().domain(categorias.map((_, i) => String(i))).range([0, iw]).paddingInner(0.28).paddingOuter(0.12);
  const xs = scaleBand().domain(series.map((s) => s.id)).range([0, x.bandwidth()]).paddingInner(0.08);
  const cada = Math.ceil(categorias.length / Math.max(1, Math.floor(iw / 46)));
  return (
    <div ref={ref} className="relative w-full" onMouseLeave={() => setTip(null)}>
      {W > 0 && (
        <svg width={W} height={alto} role="img" aria-label="Gráfico de barras">
          <g transform={`translate(${m.l},${m.t})`}>
            {y.ticks(4).map((t) => (
              <g key={t} transform={`translate(0,${y(t)})`}>
                <line x2={iw} stroke={REJILLA} strokeDasharray={t === 0 ? undefined : '2 3'} />
                <text x={-6} dy="0.32em" textAnchor="end" fontSize={10.5} fill={TENUE}>{formato(t)}</text>
              </g>
            ))}
            {categorias.map((c, i) => {
              const x0 = x(String(i)) ?? 0;
              let acum = 0;
              return (
                <g key={i}>
                  {series.map((s, si) => {
                    const v = valores[s.id]?.[i] ?? 0;
                    if (apilado) {
                      const y1 = y(acum + v), y0 = y(acum); acum += v;
                      const h = Math.max(0, y0 - y1 - (v > 0 && si > 0 ? 2 : 0));
                      const top = si === series.length - 1 || series.slice(si + 1).every((s2) => !(valores[s2.id]?.[i]));
                      return v > 0 ? <path key={s.id} d={top ? rectRedondeado(x0, y1, x.bandwidth(), h, 4) : `M${x0},${y1}h${x.bandwidth()}v${h}h${-x.bandwidth()}Z`} fill={s.color} /> : null;
                    }
                    const bx = x0 + (xs(s.id) ?? 0);
                    // Valor encima de cada barra (se ve sin pasar el cursor), si cabe.
                    return <g key={s.id}><path d={rectRedondeado(bx, y(v), xs.bandwidth(), ih - y(v), 4)} fill={s.color} />{!mostrarTotales && v > 0 && xs.bandwidth() >= 11 && <text x={bx + xs.bandwidth() / 2} y={y(v) - 4} textAnchor="middle" fontSize={xs.bandwidth() >= 20 ? 10.5 : 9} fill={TINTA2}>{formato(v)}</text>}</g>;
                  })}
                  {mostrarTotales && totales[i] > 0 && <text x={x0 + x.bandwidth() / 2} y={y(apilado ? totales[i] : Math.max(...series.map((s) => valores[s.id]?.[i] ?? 0))) - 5} textAnchor="middle" fontSize={10.5} fill={TINTA2}>{formato(apilado ? totales[i] : series.length === 1 ? valores[series[0].id][i] : totales[i])}</text>}
                  <rect x={x0 - 4} y={0} width={x.bandwidth() + 8} height={ih} fill="transparent"
                    onMouseMove={() => setTip({ x: m.l + x0 + x.bandwidth() / 2, y: m.t + y(apilado ? totales[i] : Math.max(...series.map((s) => valores[s.id]?.[i] ?? 0))), contenido: (<><div className="mb-1 font-semibold text-tinta">{c}</div>{series.map((s) => <FilaTip key={s.id} color={series.length > 1 ? s.color : undefined} nombre={s.nombre} valor={formato(valores[s.id]?.[i] ?? 0)} />)}{apilado && series.length > 1 && <FilaTip nombre="Total" valor={formato(totales[i])} />}</>) })} />
                  {i % cada === 0 && <text x={x0 + x.bandwidth() / 2} y={ih + 16} textAnchor="middle" fontSize={10.5} fill={TINTA2}>{(etiquetasX ?? categorias)[i]}</text>}
                </g>
              );
            })}
          </g>
        </svg>
      )}
      <Tooltip t={tip} />
      {series.length > 1 && <Leyenda className="mt-2" items={series.map((s) => ({ nombre: s.nombre, color: s.color }))} />}
    </div>
  );
}

/** Líneas con cruz de lectura y tooltip. */
export function Lineas({ categorias, series, alto = 220, formato = (n: number) => num(n), etiquetasX, minY }: {
  categorias: string[]; series: (SerieDef & { valores: (number | null)[]; punteada?: boolean })[]; alto?: number; formato?: (n: number) => string; etiquetasX?: string[]; minY?: number;
}) {
  const [ref, W] = useAncho();
  const [hi, setHi] = useState<number | null>(null);
  const m = { t: 20, r: 14, b: 26, l: 36 };
  const iw = Math.max(0, W - m.l - m.r), ih = alto - m.t - m.b;
  const vals = series.flatMap((s) => s.valores.filter((v): v is number => v != null));
  const y = scaleLinear().domain([minY ?? Math.min(0, ...vals), Math.max(1, ...vals)]).nice(4).range([ih, 0]);
  const x = (i: number) => (categorias.length <= 1 ? iw / 2 : (i / (categorias.length - 1)) * iw);
  const cada = Math.ceil(categorias.length / Math.max(1, Math.floor(iw / 46)));
  const gen = line<number | null>().defined((d) => d != null).x((_, i) => x(i)).y((d) => y(d ?? 0)).curve(curveMonotoneX);
  return (
    <div ref={ref} className="relative w-full" onMouseLeave={() => setHi(null)}>
      {W > 0 && (
        <svg width={W} height={alto} role="img" aria-label="Gráfico de líneas"
          onMouseMove={(e) => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); const px = e.clientX - r.left - m.l; const i = Math.round((px / Math.max(1, iw)) * (categorias.length - 1)); setHi(Math.max(0, Math.min(categorias.length - 1, i))); }}>
          <g transform={`translate(${m.l},${m.t})`}>
            {y.ticks(4).map((t) => (
              <g key={t} transform={`translate(0,${y(t)})`}><line x2={iw} stroke={REJILLA} strokeDasharray={t === 0 ? undefined : '2 3'} /><text x={-6} dy="0.32em" textAnchor="end" fontSize={10.5} fill={TENUE}>{formato(t)}</text></g>
            ))}
            {categorias.map((c, i) => i % cada === 0 && <text key={i} x={x(i)} y={ih + 16} textAnchor="middle" fontSize={10.5} fill={TINTA2}>{(etiquetasX ?? categorias)[i]}</text>)}
            {hi != null && <line x1={x(hi)} x2={x(hi)} y2={ih} stroke={TENUE} strokeDasharray="3 3" />}
            {series.map((s) => (
              <g key={s.id}>
                <path d={gen(s.valores) ?? ''} fill="none" stroke={s.color} strokeWidth={2} strokeDasharray={s.punteada ? '5 4' : undefined} />
                {s.valores.map((v, i) => v != null && (hi === i || s.valores.length <= 14) && <circle key={i} cx={x(i)} cy={y(v)} r={hi === i ? 4.5 : 3} fill={s.color} stroke="#fff" strokeWidth={2} />)}
                {/* Valores sobre los puntos (la serie punteada, debajo y en gris) para leer sin pasar el cursor. */}
                {s.valores.length <= 14 && s.valores.map((v, i) => v != null && i % (iw / Math.max(1, categorias.length) < 26 ? 2 : 1) === 0 && <text key={'t' + i} x={x(i)} y={y(v) + (s.punteada ? 14 : -8)} textAnchor="middle" fontSize={s.punteada ? 9 : 10.5} fontWeight={s.punteada ? 400 : 600} fill={s.punteada ? TENUE : s.color}>{formato(v)}</text>)}
              </g>
            ))}
          </g>
        </svg>
      )}
      {hi != null && W > 0 && (
        <Tooltip t={{ x: m.l + x(hi), y: m.t + y(Math.max(...series.map((s) => s.valores[hi] ?? 0))), contenido: (<><div className="mb-1 font-semibold text-tinta">{categorias[hi]}</div>{series.map((s) => <FilaTip key={s.id} color={series.length > 1 ? s.color : undefined} nombre={s.nombre} valor={s.valores[hi] == null ? '—' : formato(s.valores[hi]!)} />)}</>) }} />
      )}
      {series.length > 1 && <Leyenda className="mt-2" items={series.map((s) => ({ nombre: s.nombre, color: s.color }))} />}
    </div>
  );
}

/** Dona con total al centro. */
export function Dona({ datos, alto = 180, centro, sub }: { datos: { nombre: string; valor: number; color: string }[]; alto?: number; centro?: React.ReactNode; sub?: string }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const r = alto / 2;
  const tot = datos.reduce((s, d) => s + d.valor, 0);
  const arcos = pie<{ nombre: string; valor: number; color: string }>().value((d) => d.valor).sort(null).padAngle(0.02)(datos.filter((d) => d.valor > 0));
  const g = arc<(typeof arcos)[number]>().innerRadius(r * 0.64).outerRadius(r - 2).cornerRadius(3);
  return (
    <div className="relative flex flex-col items-center gap-3 sm:flex-row sm:items-center" onMouseLeave={() => setTip(null)}>
      <div className="relative" style={{ width: alto, height: alto }}>
        <svg width={alto} height={alto} role="img" aria-label="Gráfico de dona">
          <g transform={`translate(${r},${r})`}>
            {arcos.map((a) => <path key={a.data.nombre} d={g(a) ?? ''} fill={a.data.color} onMouseMove={(e) => { const b = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect(); setTip({ x: e.clientX - b.left, y: e.clientY - b.top, contenido: <FilaTip color={a.data.color} nombre={a.data.nombre} valor={`${num(a.data.valor)} · ${num((a.data.valor / tot) * 100)} %`} /> }); }} />)}
          </g>
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <div className="text-xl font-semibold tabular-nums text-tinta">{centro ?? num(tot)}</div>
          {sub && <div className="text-[11px] text-tinta-tenue">{sub}</div>}
        </div>
        <Tooltip t={tip} />
      </div>
      <div className="flex flex-col gap-1.5 text-xs">
        {datos.map((d) => (
          <div key={d.nombre} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: d.color }} /><span className="text-tinta-suave">{d.nombre}</span><b className="ml-auto pl-3 tabular-nums text-tinta">{num(d.valor)}</b><span className="w-10 text-right tabular-nums text-tinta-tenue">{tot ? num((d.valor / tot) * 100) : 0} %</span></div>
        ))}
      </div>
    </div>
  );
}

/** Barras horizontales con valor al final (rankings, distribución por actividad). */
export function BarrasH({ datos, formato = (n: number) => num(n), color = SERIE[0], max, onClick, alto = 26 }: { datos: { etiqueta: string; valor: number; color?: string; sub?: string; clave?: string }[]; formato?: (n: number) => string; color?: string; max?: number; onClick?: (clave: string) => void; alto?: number }) {
  const M = max ?? Math.max(1, ...datos.map((d) => d.valor));
  return (
    <div className="space-y-1">
      {datos.map((d) => (
        <button type="button" key={d.etiqueta} disabled={!onClick} onClick={() => onClick?.(d.clave ?? d.etiqueta)} className={cx('group grid w-full grid-cols-[minmax(110px,40%)_1fr_auto] items-center gap-3 rounded-md px-1 text-left', onClick && 'hover:bg-fondo')} style={{ minHeight: alto }}>
          <span className="truncate text-xs text-tinta-suave" title={d.etiqueta}>{d.etiqueta}{d.sub && <span className="ml-1 text-tinta-tenue">{d.sub}</span>}</span>
          <span className="h-2.5 rounded-r-[4px] bg-fondo"><span className="block h-full rounded-r-[4px]" style={{ width: `${(d.valor / M) * 100}%`, background: d.color ?? color, minWidth: d.valor > 0 ? 3 : 0 }} /></span>
          <span className="w-12 text-right text-xs font-semibold tabular-nums text-tinta">{formato(d.valor)}</span>
        </button>
      ))}
    </div>
  );
}

/** Barra 100 % segmentada (p. ej. días por actor). */
export function Segmentos({ datos, formato = (n: number) => num(n), alto = 14 }: { datos: { nombre: string; valor: number; color: string }[]; formato?: (n: number) => string; alto?: number }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const tot = datos.reduce((s, d) => s + d.valor, 0);
  return (
    <div className="relative" ref={ref} onMouseLeave={() => setTip(null)}>
      <div className="flex w-full gap-[2px] overflow-hidden rounded" style={{ height: alto }}>
        {tot === 0 ? <div className="w-full bg-fondo" /> : datos.filter((d) => d.valor > 0).map((d) => (
          <div key={d.nombre} style={{ width: `${(d.valor / tot) * 100}%`, background: d.color }}
            onMouseMove={(e) => { const b = ref.current!.getBoundingClientRect(); setTip({ x: e.clientX - b.left, y: 0, contenido: <FilaTip color={d.color} nombre={d.nombre} valor={`${formato(d.valor)} · ${num((d.valor / tot) * 100)} %`} /> }); }} />
        ))}
      </div>
      <Tooltip t={tip} />
      <Leyenda className="mt-2" items={datos.map((d) => ({ nombre: d.nombre, color: d.color, valor: formato(d.valor) }))} />
    </div>
  );
}

/** Mapa de árbol (squarify). */
export function Arbol({ datos, alto = 220, formato = (n: number) => num(n) }: { datos: { nombre: string; valor: number; color: string }[]; alto?: number; formato?: (n: number) => string }) {
  const [ref, W] = useAncho();
  const [tip, setTip] = useState<Tip | null>(null);
  const raiz = hierarchy<{ nombre: string; valor?: number; color?: string; children?: { nombre: string; valor: number; color: string }[] }>({ nombre: 'r', children: datos.filter((d) => d.valor > 0) }).sum((d) => d.valor ?? 0).sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  const L = treemap<typeof raiz.data>().size([W, alto]).paddingInner(2).tile(treemapSquarify)(raiz);
  const tot = raiz.value ?? 0;
  return (
    <div ref={ref} className="relative w-full" onMouseLeave={() => setTip(null)}>
      {W > 0 && (
        <svg width={W} height={alto} role="img" aria-label="Mapa de árbol">
          {L.leaves().map((h) => {
            const w = h.x1 - h.x0, ht = h.y1 - h.y0;
            return (
              <g key={h.data.nombre} transform={`translate(${h.x0},${h.y0})`} onMouseMove={() => setTip({ x: h.x0 + w / 2, y: h.y0 + 8, contenido: <FilaTip color={h.data.color} nombre={h.data.nombre} valor={`${formato(h.value ?? 0)} · ${num(((h.value ?? 0) / tot) * 100)} %`} /> })}>
                <rect width={w} height={ht} rx={4} fill={h.data.color} />
                {w > 70 && ht > 34 && <><text x={8} y={18} fontSize={11.5} fontWeight={600} fill="#fff">{h.data.nombre}</text><text x={8} y={34} fontSize={11} fill="#fff" opacity={0.92}>{formato(h.value ?? 0)}</text></>}
              </g>
            );
          })}
        </svg>
      )}
      <Tooltip t={tip} />
    </div>
  );
}

/** Color de un municipio en los mapas: rojo si más de la mitad tiene el ANS vencido, ámbar si hay riesgo, verde al día. */
export const colorRiesgo = (p: { valor: number; vencidos: number; riesgo: number; color?: string }) =>
  p.color ?? (p.vencidos / Math.max(1, p.valor) > 0.5 ? '#d03b3b' : p.vencidos + p.riesgo > 0 ? '#eda100' : '#1baf7a');

/**
 * Mapa interactivo de Colombia (D3): burbujas por municipio con color según el riesgo (verde / ámbar / rojo),
 * zoom con la rueda o los botones, arrastre para moverse, etiquetas de los municipios grandes y clic para abrir sus casos.
 */
export function MapaInteractivo({ puntos, contorno, alto = 420, onClick }: { puntos: { nombre: string; clave: string; lat: number; lon: number; valor: number; vencidos: number; riesgo: number; color?: string }[]; contorno: [number, number][]; alto?: number; onClick?: (clave: string) => void }) {
  const [ref, W] = useAncho();
  const [tip, setTip] = useState<Tip | null>(null);
  const [vista, setVista] = useState({ k: 1, x: 0, y: 0 });
  const arrastre = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const anillo = [...contorno.map(([la, lo]) => [lo, la]), [contorno[0][1], contorno[0][0]]];
  let poly = { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [anillo] } } as unknown as GeoJSON.Feature;
  if (geoArea(poly) > 2 * Math.PI) poly = { ...poly, geometry: { type: 'Polygon', coordinates: [[...anillo].reverse()] } } as unknown as GeoJSON.Feature;
  const proj = geoMercator().fitExtent([[16, 16], [Math.max(30, W - 16), alto - 16]], poly);
  const path = geoPath(proj);
  const r = scaleSqrt().domain([0, Math.max(1, ...puntos.map((p) => p.valor))]).range([0, Math.min(38, alto / 9)]);
  const colorDe = colorRiesgo;
  const zoom = (f: number) => setVista((v) => { const k = Math.max(1, Math.min(8, v.k * f)); const cx0 = W / 2, cy0 = alto / 2; return k === 1 ? { k: 1, x: 0, y: 0 } : { k, x: cx0 - ((cx0 - v.x) * k) / v.k, y: cy0 - ((cy0 - v.y) * k) / v.k }; });
  return (
    <div ref={ref} className="relative w-full overflow-hidden rounded-lg bg-gradient-to-b from-sky-50 to-white" onMouseLeave={() => { setTip(null); arrastre.current = null; }}>
      {W > 0 && (
        <svg width={W} height={alto} role="img" aria-label="Mapa interactivo de casos por municipio" className={cx(vista.k > 1 && 'cursor-grab')}
          onWheel={(e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.25 : 0.8); }}
          onMouseDown={(e) => { arrastre.current = { x: e.clientX, y: e.clientY, vx: vista.x, vy: vista.y }; }}
          onMouseUp={() => { arrastre.current = null; }}
          onMouseMove={(e) => { const a = arrastre.current; if (a && vista.k > 1) setVista((v) => ({ ...v, x: a.vx + e.clientX - a.x, y: a.vy + e.clientY - a.y })); }}>
          <defs><filter id="sombraMapa" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#94a3b8" floodOpacity="0.35" /></filter></defs>
          <g transform={`translate(${vista.x},${vista.y}) scale(${vista.k})`}>
            <path d={path(poly) ?? ''} fill="#ffffff" stroke="#94a3b8" strokeWidth={1.2 / vista.k} filter="url(#sombraMapa)" />
            {[...puntos].sort((a, b) => b.valor - a.valor).map((p) => {
              const [x, y] = proj([p.lon, p.lat]) ?? [0, 0];
              const rad = Math.max(3.5, r(p.valor)) / Math.sqrt(vista.k);
              return (
                <g key={p.clave} className={onClick ? 'cursor-pointer' : undefined} onClick={() => onClick?.(p.clave)}
                  onMouseMove={() => setTip({ x: vista.x + x * vista.k, y: vista.y + (y - rad) * vista.k, contenido: <><div className="font-semibold text-tinta">{p.nombre}</div><FilaTip nombre="Casos" valor={num(p.valor)} /><FilaTip color="#d03b3b" nombre="ANS vencido" valor={num(p.vencidos)} /><FilaTip color="#eda100" nombre="En riesgo" valor={num(p.riesgo)} />{onClick && <div className="mt-1 text-[10.5px] text-primario">Clic para ver los casos</div>}</> })}>
                  <circle cx={x} cy={y} r={rad} fill={colorDe(p)} fillOpacity={0.72} stroke="#fff" strokeWidth={1.5 / vista.k} />
                </g>
              );
            })}
            {puntos.filter((p) => r(p.valor) * Math.sqrt(vista.k) > 11).map((p) => { const [x, y] = proj([p.lon, p.lat]) ?? [0, 0]; return <g key={'t' + p.clave} pointerEvents="none"><text x={x} y={y + 4 / vista.k} textAnchor="middle" fontSize={11 / vista.k} fontWeight={700} fill={TINTA} stroke="#fff" strokeWidth={3 / vista.k} paintOrder="stroke">{num(p.valor)}</text>{vista.k > 1.6 && <text x={x} y={y + (Math.max(3.5, r(p.valor)) / Math.sqrt(vista.k)) + 11 / vista.k} textAnchor="middle" fontSize={9.5 / vista.k} fill={TINTA2} stroke="#fff" strokeWidth={2.5 / vista.k} paintOrder="stroke">{p.nombre}</text>}</g>; })}
          </g>
        </svg>
      )}
      <div className="absolute right-2 top-2 flex flex-col overflow-hidden rounded-lg border border-borde bg-white shadow-sm">
        <button onClick={() => zoom(1.5)} className="h-8 w-8 text-lg leading-none text-tinta-suave hover:bg-fondo" aria-label="Acercar">+</button>
        <button onClick={() => zoom(1 / 1.5)} className="h-8 w-8 border-t border-borde text-lg leading-none text-tinta-suave hover:bg-fondo" aria-label="Alejar">−</button>
        <button onClick={() => setVista({ k: 1, x: 0, y: 0 })} className="h-8 w-8 border-t border-borde text-[10px] text-tinta-suave hover:bg-fondo" aria-label="Ver todo">⟲</button>
      </div>
      <div className="absolute bottom-2 left-2 flex gap-3 rounded-md bg-white/90 px-2 py-1 text-[10.5px] text-tinta-suave">
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#1baf7a]" />al día</span><span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#eda100]" />con riesgo</span><span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#d03b3b]" />más de la mitad con ANS vencido</span>
      </div>
      <Tooltip t={tip} />
    </div>
  );
}

/** Mapa de burbujas sobre el contorno de Colombia (proyección Mercator). */
export function MapaBurbujas({ puntos, contorno, alto = 360 }: { puntos: { nombre: string; lat: number; lon: number; valor: number; sub?: string }[]; contorno: [number, number][]; alto?: number }) {
  const [ref, W] = useAncho();
  const [tip, setTip] = useState<Tip | null>(null);
  // d3-geo usa geometría esférica: el anillo debe ir en el sentido correcto o el polígono cubre el resto del planeta.
  const anillo = [...contorno.map(([la, lo]) => [lo, la]), [contorno[0][1], contorno[0][0]]];
  let poly = { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [anillo] } } as unknown as GeoJSON.Feature;
  if (geoArea(poly) > 2 * Math.PI) poly = { ...poly, geometry: { type: 'Polygon', coordinates: [[...anillo].reverse()] } } as unknown as GeoJSON.Feature;
  const proj = geoMercator().fitExtent([[10, 10], [Math.max(20, W - 10), alto - 10]], poly);
  const path = geoPath(proj);
  const r = scaleSqrt().domain([0, Math.max(1, ...puntos.map((p) => p.valor))]).range([0, Math.min(34, alto / 10)]);
  return (
    <div ref={ref} className="relative w-full" onMouseLeave={() => setTip(null)}>
      {W > 0 && (
        <svg width={W} height={alto} role="img" aria-label="Mapa de casos por municipio">
          <path d={path(poly) ?? ''} fill="#f1f5f9" stroke="#cbd5e1" />
          {[...puntos].sort((a, b) => b.valor - a.valor).map((p) => {
            const [x, y] = proj([p.lon, p.lat]) ?? [0, 0];
            return (
              <g key={p.nombre} onMouseMove={() => setTip({ x, y: y - r(p.valor), contenido: <><div className="font-semibold text-tinta">{p.nombre}</div><FilaTip nombre="Casos activos" valor={num(p.valor)} />{p.sub && <div className="text-tinta-tenue">{p.sub}</div>}</> })}>
                <circle cx={x} cy={y} r={Math.max(3, r(p.valor))} fill={SERIE[0]} fillOpacity={0.55} stroke="#fff" strokeWidth={2} />
              </g>
            );
          })}
          {puntos.filter((p) => r(p.valor) > 14).map((p) => { const [x, y] = proj([p.lon, p.lat]) ?? [0, 0]; return <text key={p.nombre} x={x} y={y + 4} textAnchor="middle" fontSize={11} fontWeight={700} fill={TINTA} stroke="#fff" strokeWidth={3} paintOrder="stroke" pointerEvents="none">{num(p.valor)}</text>; })}
        </svg>
      )}
      <Tooltip t={tip} />
    </div>
  );
}

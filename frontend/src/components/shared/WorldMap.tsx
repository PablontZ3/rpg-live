'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import background from '@/assets/velmara.webp';
import { LoadingText } from './Working';
import { useCatalog } from '@/hooks/useCatalog';
import { Whereabouts, WorldPosition } from '@/lib/types';
import { Point, WorldData, WorldPlace } from '@/lib/world';

interface WorldMapProps {
  /** Dónde está el grupo: el mapa se abre centrado ahí */
  position: Whereabouts | null;
  /** Adónde se está mirando */
  target?: Point | null;
  /** Por dónde se iría, y dónde se pararía el grupo si no llega al final */
  route?: { path: [number, number, number][]; stop?: Point } | null;
  /** Dónde han luchado ya */
  battles?: WorldPosition[];
  /** Se ha tocado un punto. Cerca de un lugar o de una pelea, vale justo ese */
  onPick?: (at: Point) => void;
}

/** Píxeles por unidad del mapa */
const MAX_SCALE = 48;
const GROUP_SCALE = 11; // al abrirlo donde está el grupo: se ven los nombres de alrededor
const CITY_SCALE = 4;
const VILLAGE_SCALE = 8;
const ROAD_SCALE = 3;
const SEA_SCALE = 2; // en un móvil, con el mapa entero, los nombres del mar no caben
/** Un dedo tapa bastante: a menos de esto de un lugar, es ese lugar */
const SNAP_PX = 18;
/** Moverse menos de esto es tocar, no arrastrar */
const TAP_PX = 6;
const STEP = 1.6; // lo que amplía cada toque de «+»

const clamp = (n: number, low: number, high: number) => Math.min(Math.max(n, low), high);

interface View extends Point { scale: number }
interface Label { key: string; x: number; y: number; text: string; size: number; kind: WorldPlace['kind'] | 'territory' }
interface Box { left: number; right: number; top: number; bottom: number }

/** Los nombres que caben sin pisarse. Van por orden de importancia, y eso depende de lo cerca que se mire */
function visibleLabels(world: WorldData, scale: number): Label[] {
  const taken: Box[] = [];
  const fits = (box: Box) => taken.every((b) => box.left > b.right || box.right < b.left || box.top > b.bottom || box.bottom < b.top);
  const territories: Label[] = world.territories.map((t) => ({ key: t.id, x: t.label[0], y: t.label[1], text: t.name.toUpperCase(), size: scale < CITY_SCALE ? 10 : 13, kind: 'territory' }));
  const kinds: WorldPlace['kind'][] = ['capital', ...(scale >= CITY_SCALE ? ['city' as const] : []), ...(scale >= VILLAGE_SCALE ? ['village' as const] : [])];
  const places: Label[] = kinds.flatMap((kind) => world.places.filter((p) => p.kind === kind).map((p) => ({ key: p.id, x: p.x, y: p.y, text: p.name, size: kind === 'capital' ? 13 : 12, kind })));
  return (scale < CITY_SCALE ? [...territories, ...places] : [...places, ...territories]).filter(({ x, y, text, size, kind }) => {
    const width = text.length * size * (kind === 'territory' ? 0.85 : 0.74);
    const [cx, cy] = [x * scale, y * scale + (kind === 'territory' ? 0 : -size)];
    const box = { left: cx - width / 2, right: cx + width / 2, top: cy - size * 0.7, bottom: cy + size * 0.7 };
    if (!fits(box)) return false;
    taken.push(box);
    return true;
  });
}

/** El mapa del mundo: se arrastra y se amplía con el ratón, los dedos o el teclado */
export function WorldMap({ position, target, route, battles = [], onPick }: WorldMapProps) {
  const [world] = useCatalog<WorldData>('world');
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [view, setView] = useState<View | null>(null);
  const loaded = !!world;

  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => width > 0 && setSize({ width, height }));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [loaded]);

  const minScale = world && size ? Math.min(size.width / world.width, size.height / world.height) : 1;
  /** Sin salirse del mapa; si cabe entero, centrado */
  const settle = useCallback(({ x, y, scale }: View): View => {
    if (!world || !size) return { x, y, scale };
    const to = clamp(scale, minScale, MAX_SCALE);
    const keep = (at: number, length: number, seen: number) => (seen >= length ? length / 2 : clamp(at, seen / 2, length - seen / 2));
    return { x: keep(x, world.width, size.width / to), y: keep(y, world.height, size.height / to), scale: to };
  }, [world, size, minScale]);

  const showGroup = useCallback(() => {
    if (!world) return;
    setView(settle(position ? { x: position.x, y: position.y, scale: GROUP_SCALE } : { x: world.width / 2, y: world.height / 2, scale: 0 }));
  }, [world, position, settle]);

  // Al abrirlo, donde está el grupo; y si se mueve, detrás de él
  const followed = useRef<string | null>(null);
  useEffect(() => {
    if (!world || !size) return;
    const spot = position ? `${position.x},${position.y}` : 'none';
    if (followed.current === spot) return setView((now) => now && settle(now)); // solo ha cambiado el tamaño
    followed.current = spot;
    showGroup();
  }, [world, size, position, settle, showGroup]);

  // Lo que se busca por su nombre puede estar fuera de la vista
  useEffect(() => {
    if (!target || !size) return;
    setView((now) => {
      if (!now) return now;
      const isSeen = Math.abs(target.x - now.x) < (size.width / now.scale) * 0.45 && Math.abs(target.y - now.y) < (size.height / now.scale) * 0.45;
      return isSeen ? now : settle({ ...now, x: target.x, y: target.y });
    });
  }, [target, size, settle]);

  // La ruta, entera a la vista: de cerca no se sabría por dónde van
  const path = route?.path;
  useEffect(() => {
    if (!path || !size) return;
    const [xs, ys] = [path.map(([x]) => x), path.map(([, y]) => y)];
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    setView((now) => {
      if (!now) return now;
      const [halfWidth, halfHeight] = [size.width / now.scale / 2, size.height / now.scale / 2];
      if (left > now.x - halfWidth && right < now.x + halfWidth && top > now.y - halfHeight && bottom < now.y + halfHeight) return now;
      const fit = Math.min((size.width * 0.75) / Math.max(right - left, 1), (size.height * 0.7) / Math.max(bottom - top, 1));
      return settle({ x: (left + right) / 2, y: (top + bottom) / 2, scale: Math.min(now.scale, fit) });
    });
  }, [path, size, settle]);

  /** Amplía dejando quieto el punto de la pantalla que se le dice */
  const zoom = useCallback((factor: number, at?: Point) => {
    setView((now) => {
      if (!now || !size) return now;
      const scale = clamp(now.scale * factor, minScale, MAX_SCALE);
      const { x: px, y: py } = at ?? { x: size.width / 2, y: size.height / 2 };
      const pull = (px: number, length: number) => (px - length / 2) * (1 / now.scale - 1 / scale);
      return settle({ x: now.x + pull(px, size.width), y: now.y + pull(py, size.height), scale });
    });
  }, [size, minScale, settle]);

  // React escucha la rueda en modo pasivo, y así no se puede evitar que baje la página
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { left, top } = element.getBoundingClientRect();
      zoom(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0025), { x: e.clientX - left, y: e.clientY - top });
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [zoom, loaded]);

  const pointers = useRef(new Map<number, Point>());
  const travelled = useRef(0); // cuánto se ha movido el dedo desde que se apoyó
  const middleOf = (points: Point[]) => ({ x: points.reduce((sum, p) => sum + p.x, 0) / points.length, y: points.reduce((sum, p) => sum + p.y, 0) / points.length });

  function onPointerDown(e: React.PointerEvent) {
    if (pointers.current.size === 0) travelled.current = 0;
    else travelled.current = Infinity; // con dos dedos no se toca un punto
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return;
    const before = [...pointers.current.values()];
    const last = pointers.current.get(e.pointerId)!;
    travelled.current += Math.hypot(e.clientX - last.x, e.clientY - last.y);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (travelled.current < TAP_PX) return;
    const after = [...pointers.current.values()];
    const [from, to] = [middleOf(before), middleOf(after)];
    setView((now) => now && settle({ ...now, x: now.x - (to.x - from.x) / now.scale, y: now.y - (to.y - from.y) / now.scale }));
    if (after.length === 2) {
      const spread = ([a, b]: Point[]) => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const { left, top } = e.currentTarget.getBoundingClientRect();
      zoom(spread(after) / spread(before), { x: to.x - left, y: to.y - top });
    }
  }

  function onPointerUp(e: React.PointerEvent) {
    if (!pointers.current.delete(e.pointerId) || travelled.current >= TAP_PX || !onPick || !world || !view || !size) return;
    const { left, top } = e.currentTarget.getBoundingClientRect();
    const at = { x: view.x + (e.clientX - left - size.width / 2) / view.scale, y: view.y + (e.clientY - top - size.height / 2) / view.scale };
    if (at.x < 0 || at.y < 0 || at.x > world.width || at.y > world.height) return;
    const known = [...world.places.filter((p) => isShown(p.kind)), ...battles].map((p) => ({ x: p.x, y: p.y, gap: Math.hypot(p.x - at.x, p.y - at.y) * view.scale })).sort((a, b) => a.gap - b.gap)[0];
    onPick(known && known.gap <= SNAP_PX ? { x: known.x, y: known.y } : at);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (move) setView((now) => now && settle({ ...now, x: now.x + (move[0] * 60) / now.scale, y: now.y + (move[1] * 60) / now.scale }));
    else if (e.key === '+') zoom(STEP);
    else if (e.key === '-') zoom(1 / STEP);
    else return;
    e.preventDefault();
  }

  // Los nombres se recalculan solo al cambiar bastante la ampliación, no en cada movimiento
  const scale = view?.scale ?? 1;
  const detail = 1.08 ** Math.round(Math.log(scale) / Math.log(1.08));
  const labels = useMemo(() => (world ? visibleLabels(world, detail) : []), [world, detail]);
  const roads = useMemo(() => world?.routes.map((r) => ({ key: `${r.from}-${r.to}-${r.by}`, isSea: r.by === 'sea', points: r.path.map((p) => p.join()).join(' ') })) ?? [], [world]);
  const isShown = (kind: WorldPlace['kind']) => kind === 'capital' || (kind === 'city' ? scale >= CITY_SCALE * 0.7 : scale >= VILLAGE_SCALE * 0.7);

  if (!world) return <div className="min-h-[46vh]"><LoadingText text="Cargando el mapa del mundo…" /></div>;
  const px = 1 / scale; // un píxel de pantalla, en unidades del mapa

  return (
    <div className="relative">
      <div
        ref={box}
        data-tour="world-map"
        role="application"
        aria-label={`Mapa de ${world.name}. Con las flechas se mueve, y con + y − se amplía`}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={(e) => pointers.current.delete(e.pointerId)}
        onKeyDown={onKeyDown}
        className={`h-[46vh] sm:h-[56vh] min-h-[18rem] max-h-[40rem] overflow-hidden rounded-sm border border-stone-700 bg-[#7ea0ac] touch-none select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold-500 ${onPick ? 'cursor-crosshair' : 'cursor-grab'} active:cursor-grabbing`}
      >
        {view && size && (
          <svg width={size.width} height={size.height} viewBox={`${view.x - size.width * px / 2} ${view.y - size.height * px / 2} ${size.width * px} ${size.height * px}`} className="block font-display">
            <image href={background.src} width={world.width} height={world.height} preserveAspectRatio="none" />
            {scale >= ROAD_SCALE && (
              <g fill="none" strokeLinecap="round" strokeLinejoin="round">
                {roads.map(({ key, isSea, points }) => <polyline key={key} points={points} stroke={isSea ? '#dcf3f1' : '#5a3a1c'} strokeWidth={(isSea ? 1.2 : 1.8) * px} strokeDasharray={isSea ? `${2 * px} ${6 * px}` : undefined} opacity={isSea ? 0.55 : 0.75} />)}
              </g>
            )}
            {scale >= SEA_SCALE && scale < VILLAGE_SCALE && world.seas.map((s) => (
              <text key={s.name} x={s.x} y={s.y} fontSize={12 * px} textAnchor="middle" transform={`rotate(${s.angle} ${s.x} ${s.y})`} fill="#dcf3f1" opacity={0.75} fontStyle="italic" letterSpacing={px}>{s.name}</text>
            ))}
            {world.places.filter((p) => isShown(p.kind)).map((p) => (
              <circle key={p.id} cx={p.x} cy={p.y} r={{ capital: 4.5, city: 3.2, village: 2.4 }[p.kind] * px} fill={p.kind === 'capital' ? '#e0bb4a' : '#f3ead2'} stroke="#171512" strokeWidth={1.2 * px} />
            ))}
            {battles.filter(() => scale >= CITY_SCALE).map((b) => (
              <text key={`${b.x},${b.y},${b.z}`} x={b.x} y={b.y} dy={14 * px} fontSize={13 * px} textAnchor="middle" fill="#e0574a" stroke="#0f0e0c" strokeWidth={2.5 * px} paintOrder="stroke">⚔<title>Aquí ya habéis luchado</title></text>
            ))}
            {route && (
              <g fill="none" strokeLinecap="round" strokeLinejoin="round">
                <polyline points={route.path.map(([x, y]) => `${x},${y}`).join(' ')} stroke="#0f0e0c" strokeWidth={6 * px} opacity={0.7} />
                <polyline points={route.path.map(([x, y]) => `${x},${y}`).join(' ')} stroke="#e0bb4a" strokeWidth={3 * px} strokeDasharray={`${7 * px} ${6 * px}`} />
                {route.stop && <circle cx={route.stop.x} cy={route.stop.y} r={6 * px} fill="#171512" stroke="#e0bb4a" strokeWidth={3 * px} />}
              </g>
            )}
            {labels.map(({ key, x, y, text, size: fontSize, kind }) => (
              <text
                key={`${kind}-${key}`} x={x} y={y} dy={(kind === 'territory' ? fontSize * 0.35 : key === position?.placeId ? 18 : -8) * px} fontSize={fontSize * px} textAnchor="middle" paintOrder="stroke" stroke="#0f0e0c" strokeWidth={3 * px} strokeLinejoin="round"
                fill={kind === 'territory' ? '#e4d4ab' : '#f3ead2'} fontWeight={kind === 'village' ? 400 : 700} letterSpacing={kind === 'territory' ? px : undefined} opacity={kind === 'territory' && scale >= CITY_SCALE ? 0.7 : 1}
              >{text}</text>
            ))}
            {target && (
              <g fill="none" strokeWidth={2.5 * px}>
                <circle cx={target.x} cy={target.y} r={11 * px} stroke="#0f0e0c" strokeWidth={5 * px} />
                <circle cx={target.x} cy={target.y} r={11 * px} stroke="#86cfcb" />
              </g>
            )}
            {position && (
              <g transform={`translate(${position.x} ${position.y}) scale(${px})`} role="img" aria-label="El grupo">
                <title>El grupo</title>
                <path d="M0 0 C-4 -9 -13 -13 -13 -23 A13 13 0 1 1 13 -23 C13 -13 4 -9 0 0 Z" fill="#b23a2e" stroke="#f3ead2" strokeWidth={2} />
                <path d="M-5 -15 V-31 M-5 -30 L6 -26 L-5 -21" fill="#f3ead2" stroke="#f3ead2" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              </g>
            )}
          </svg>
        )}
      </div>
      <div className="absolute right-2 top-2 flex flex-col gap-1">
        <button type="button" onClick={() => zoom(STEP)} aria-label="Ampliar" className={CONTROL}>+</button>
        <button type="button" onClick={() => zoom(1 / STEP)} aria-label="Alejar" className={CONTROL}>−</button>
        {position && <button type="button" onClick={showGroup} aria-label="Ir a donde está el grupo" title="Ir a donde está el grupo" className={CONTROL}>⚑</button>}
      </div>
    </div>
  );
}

const CONTROL = 'w-10 h-10 rounded-sm border border-stone-600 bg-stone-900/90 text-xl leading-none text-parchment-100 hover:border-gold-500';

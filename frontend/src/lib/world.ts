import { Journey, Whereabouts, WorldPosition } from './types';

export interface Point { x: number; y: number }

/** Un sitio con nombre de backend/content/world.json */
export interface WorldPlace extends Point {
  id: string;
  name: string;
  kind: 'capital' | 'city' | 'village';
  territory: string;
}

/** Lo que dibuja la web de backend/content/world.json. Una unidad del mapa es un día a caballo */
export interface WorldData {
  id: string;
  name: string;
  width: number;
  height: number;
  territories: { id: string; name: string; people: string; label: [number, number] }[];
  places: WorldPlace[];
  routes: { from: string; to: string; by: 'road' | 'sea'; path: [number, number][] }[];
  seas: { name: string; x: number; y: number; angle: number }[];
}

export const PLACE_KINDS: Record<WorldPlace['kind'], string> = { capital: 'capital', city: 'ciudad', village: 'pueblo' };

export const LEVELS = [
  { z: 0, name: 'Superficie' },
  { z: -1, name: 'Subterráneo' },
  { z: 1, name: 'Piso alto' },
];

export const isSameSpot = (a: WorldPosition | null | undefined, b: WorldPosition | null | undefined) => !!a && !!b && a.x === b.x && a.y === b.y && a.z === b.z;

/** «en Valtor (Valtoria)» o «a 2 días de Valtor…» */
export const whereText = ({ text }: Whereabouts) => (/^(a|en) /.test(text) ? text : `en ${text}`);

/** Dónde se está tras esos días de viaje. Réplica de backend/src/world/world.rules.ts:along */
export function pointAfter({ path }: Journey, days: number): Point {
  const next = path.findIndex(([, , d]) => d >= days);
  if (next <= 0) {
    const [x, y] = next === 0 ? path[0] : path[path.length - 1];
    return { x, y };
  }
  const [[ax, ay, ad], [bx, by, bd]] = [path[next - 1], path[next]];
  const t = bd === ad ? 1 : (days - ad) / (bd - ad);
  return { x: ax + (bx - ax) * t, y: ay + (by - ay) * t };
}

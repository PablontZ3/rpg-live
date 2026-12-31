import { Journey, Whereabouts, WorldPosition } from './types';

export interface Point { x: number; y: number }

/** Un sitio con nombre de backend/content/world.json */
export interface WorldPlace extends Point {
  id: string;
  name: string;
  kind: 'capital' | 'city' | 'village' | 'hamlet' | 'inn' | 'tower' | 'ruin' | 'site';
  territory: string;
  /** Qué tiene de particular */
  text?: string;
}

/** Un sitio de dentro de un lugar, de backend/content/sites.json */
export interface Site {
  id: string;
  place: string;
  kind: string;
  name: string;
  text: string;
  /** Qué tienda es, si se puede comprar en él */
  shop?: string;
  /** Solo lo ve el máster */
  hidden?: boolean;
}

/** Un lugar que ha puesto un máster: el de esta campaña (`isOwn`) o uno que comparte otro */
export interface OwnPlace extends WorldPlace { isOwn: boolean; shared: boolean }

/** Lo que dibuja la web de backend/content/world.json. Una unidad del mapa es un día a caballo */
export interface WorldData {
  id: string;
  name: string;
  width: number;
  height: number;
  /** Cuántas casillas de `rows` hay por unidad */
  cellsPerDay: number;
  territories: { id: string; symbol: string; name: string; people: string; label: [number, number] }[];
  places: WorldPlace[];
  routes: { from: string; to: string; by: 'road' | 'sea'; path: [number, number][] }[];
  seas: { name: string; x: number; y: number; angle: number }[];
  /** De quién es cada casilla, de norte a sur: «12.3a» son doce de mar y tres del territorio `a` */
  rows: string[];
}

export const PLACE_KINDS: Record<WorldPlace['kind'], string> = {
  capital: 'capital', city: 'ciudad', village: 'pueblo', hamlet: 'aldea', inn: 'posada', tower: 'torre', ruin: 'ruina', site: 'lugar',
};
/** Los que puede poner un máster: cada territorio ya tiene su capital */
export const OWN_KINDS: WorldPlace['kind'][] = ['village', 'hamlet', 'inn', 'tower', 'ruin', 'city', 'site'];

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

/** La silueta de cada territorio, como `d` de un `path` en unidades del mapa */
export function territoryShapes({ rows, cellsPerDay, territories }: WorldData): Map<string, string> {
  const bySymbol = new Map(territories.map((t) => [t.symbol, t.id]));
  const shapes = new Map<string, string>();
  const side = 1 / cellsPerDay;
  rows.forEach((row, y) => {
    let x = 0;
    for (const [, count, symbol] of row.matchAll(/(\d+)(\D)/g)) {
      const id = bySymbol.get(symbol);
      if (id) shapes.set(id, `${shapes.get(id) ?? ''}M${x * side} ${y * side}h${Number(count) * side}v${side}h${-Number(count) * side}z`);
      x += Number(count);
    }
  });
  return shapes;
}

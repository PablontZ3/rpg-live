/**
 * El terreno del mapa de combate. Réplica deliberada de
 * backend/src/combat/combat.terrain.ts: si cambia uno, cambia el otro.
 */
const MAP_SIZE = 10;

export interface Terrain {
  id: string;
  symbol: string;
  name: string;
  description?: string;
  blocksMovement?: boolean;
  blocksSight?: boolean;
  moveCost?: number;
  disadvantage?: boolean;
  damage?: { value?: number; maxHpRatio?: number; maxValue?: number };
}

/** Un mapa ya hecho de backend/content/maps.json */
export interface BattleMap {
  id: string;
  name: string;
  description: string;
  floor?: string;
  rows: string[];
}

/** El de una escena de backend/content/adventures.json, con la zona y el sitio para generar otro parecido */
export interface SceneMap extends Omit<BattleMap, 'id'> {
  zone: string;
  place: string;
  /** De dónde sale, si no es el de la escena de una aventura */
  source?: string;
}

/** Una región de backend/content/zones.json: qué terreno hay por allí */
export interface MapZone {
  id: string;
  name: string;
  description: string;
}

/** Un tipo de sitio de backend/content/places.json: cuánto mide el mapa y cuánto se nota la zona */
export interface MapPlace extends MapZone {
  width: number;
  height: number;
  zoneShare: number;
}

/** Con qué se pinta el suelo (backend/content/floors.json). Solo es dibujo: no cambia ninguna regla */
export interface Floor {
  id: string;
  name: string;
  color: string;
  accent: string;
  pattern: string;
}

interface Cell { x: number; y: number }

export const FLOOR = '.';
export const bareMap = (width: number, height: number): string[] => Array(height).fill(FLOOR.repeat(width));
/** El de siempre, cuando nadie elige otro */
export const BARE_MAP = bareMap(MAP_SIZE, MAP_SIZE);
export const isBare = (rows: string[]) => rows.every((row) => [...row].every((symbol) => symbol === FLOOR));
export const sameSize = (a: string[], b: string[]) => a.length === b.length && a[0].length === b[0].length;

/** El mismo mapa con otra cosa en esa casilla */
export function paint(rows: string[], x: number, y: number, symbol: string): string[] {
  return rows.map((row, i) => (i === y ? row.slice(0, x) + symbol + row.slice(x + 1) : row));
}

export class Ground {
  private readonly kinds: Map<string, Terrain>;
  /** Cuántas casillas mide el mapa */
  readonly width: number;
  readonly height: number;

  constructor(private readonly rows: string[] | null, kinds: Terrain[], readonly floor?: Floor) {
    this.kinds = new Map(rows ? kinds.map((k) => [k.symbol, k]) : []);
    this.width = rows?.[0]?.length ?? MAP_SIZE;
    this.height = rows?.length ?? MAP_SIZE;
  }

  /** Si esa casilla está dentro del mapa */
  has({ x, y }: Cell): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  at(cell: Cell): Terrain | undefined {
    return this.kinds.get(this.rows?.[cell.y]?.[cell.x] ?? FLOOR);
  }

  blocks(cell: Cell): boolean {
    return !!this.at(cell)?.blocksMovement;
  }

  cost(cell: Cell): number {
    return this.at(cell)?.moveCost ?? 1;
  }

  /** Los terrenos que hay, para explicarlos */
  get present(): Terrain[] {
    return [...this.kinds.values()].filter((k) => this.rows!.some((row) => row.includes(k.symbol)));
  }

  /** Ningún muro corta la línea recta entre los centros de las dos casillas */
  sees(from: Cell, to: Cell): boolean {
    if (this.kinds.size === 0) return true;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const opaque = (x: number, y: number) => !!this.at({ x, y })?.blocksSight;
    for (let y = Math.min(from.y, to.y); y <= Math.max(from.y, to.y); y++) {
      for (let x = Math.min(from.x, to.x); x <= Math.max(from.x, to.x); x++) {
        if (!opaque(x, y) || (x === from.x && y === from.y) || (x === to.x && y === to.y)) continue;
        const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([cx, cy]) => ({ cx, cy, side: dx * (2 * (y - from.y) + cy) - dy * (2 * (x - from.x) + cx) }));
        if (corners.some((c) => c.side > 0) && corners.some((c) => c.side < 0)) return false;
        if (corners.some((c) => c.side === 0 && opaque(x + c.cx, y + c.cy))) return false;
      }
    }
    return true;
  }
}

/** Qué hace un terreno, en frases cortas. Un campo nuevo de terrain.json se cuenta aquí */
export function describeTerrain(terrain: Terrain): string[] {
  const { value = 0, maxHpRatio = 0 } = terrain.damage ?? {};
  return [
    terrain.blocksMovement && terrain.blocksSight ? 'corta el paso y los disparos' : terrain.blocksMovement ? 'corta el paso, pero se dispara por encima' : '',
    (terrain.moveCost ?? 1) > 1 ? `cada casilla cuesta ${terrain.moveCost} de movimiento` : '',
    terrain.disadvantage ? 'desde ella se ataca con desventaja: dos tiradas y vale la peor' : '',
    terrain.damage ? `quita ${maxHpRatio ? `un ${Math.round(maxHpRatio * 100)} % de la vida máxima (${value} como mínimo)` : `${value} de vida`} por casilla que pises y al empezar tu turno en ella` : '',
  ].filter(Boolean);
}

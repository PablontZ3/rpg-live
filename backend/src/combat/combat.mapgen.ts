/**
 * combat.mapgen.ts — genera un mapa de pelea (sin NestJS ni Prisma). La zona
 * (content/zones.json) dice qué terreno hay por allí, y el sitio
 * (content/places.json), cuánto mide el mapa, qué paredes tiene y cuánto entra
 * de la zona. Con la misma semilla sale siempre el mismo mapa.
 */
import { Cell, MAX_MAP_SIZE, MIN_MAP_SIZE, MapSize, allCells, isInsideMap } from './combat.grid';
import { FLOOR, Ground, Terrain } from './combat.terrain';

const SHAPES = ['scatter', 'patch', 'river', 'shore', 'rooms', 'sides', 'edges', 'ring'] as const;

export interface MapFeature {
  terrain: string;
  /**
   * `scatter`: casillas sueltas · `patch`: manchas · `river`: de arriba abajo, con dos pasos · `shore`: el borde de
   * arriba o el de abajo · `rooms`: paredes con puertas · `sides`: a trozos, arriba y abajo · `edges`: entero, arriba y abajo · `ring`: por todo el borde
   */
  shape: (typeof SHAPES)[number];
  /** En `scatter` y `patch`, qué parte del mapa ocupa (0 a 1) */
  amount?: number;
  /** Casillas de cada mancha, o ancho del río y de la orilla: [mínimo, máximo] */
  size?: [number, number];
  /** Cuántas salas */
  rooms?: number;
  /** Con qué probabilidad sale (1 si falta) */
  chance?: number;
}

export interface Zone {
  id: string;
  name: string;
  description: string;
  /** Id de content/floors.json: con qué suelo se pinta. El del sitio gana al de la zona */
  floor?: string;
  features: MapFeature[];
}

export interface Place extends Zone, MapSize {
  /** Cuánto se nota la zona dentro, de 0 a 1 */
  zoneShare: number;
  /** Qué enemigos hay aquí (`habitats` en enemies.json). Sin él, los de la zona */
  habitat?: string;
  /** Cómo se llama ese `habitat` en la guía, si no es como el sitio */
  habitatName?: string;
}

/** Lo que tiene que quedar libre: si no, no caben los combatientes */
const MIN_SAFE_SHARE = 0.6;

type Rng = () => number;

/** Números al azar que con el mismo texto salen siempre iguales (FNV-1a y mulberry32) */
export function seededRng(seed: string): Rng {
  let state = 2166136261;
  for (const char of seed) state = Math.imul(state ^ char.codePointAt(0)!, 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

const between = (rng: Rng, [min, max]: [number, number]) => min + Math.floor(rng() * (max - min + 1));
const pick = <T>(rng: Rng, list: T[]): T => list[Math.floor(rng() * list.length)];
const around = ({ x, y }: Cell): Cell[] => [{ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }];

/**
 * Si quitar una sola de esas casillas deja a otras sin camino, o ya lo están.
 * Encima de un personaje caído no se puede acabar: en un paso de una casilla,
 * uno solo tumbado ahí separaría a los que quedan y el combate no acabaría nunca.
 */
export function hasBottleneck(cells: Cell[]): boolean {
  const key = ({ x, y }: Cell) => y * MAX_MAP_SIZE + x;
  const open = new Set(cells.map(key));
  const order = new Map<number, number>(); // en qué puesto se visitó cada una
  // Puntos de articulación de Tarjan: devuelve lo más atrás que se llega desde `cell` sin volver por `parent`
  let found = false;
  const visit = (cell: Cell, parent: number | null): number => {
    const own = order.size;
    order.set(key(cell), own);
    let lowest = own;
    let branches = 0;
    for (const next of around(cell)) {
      const id = key(next);
      if (next.x < 0 || next.x >= MAX_MAP_SIZE || !open.has(id) || id === parent) continue;
      const seen = order.get(id);
      if (seen !== undefined) {
        lowest = Math.min(lowest, seen);
        continue;
      }
      branches++;
      const reach = visit(next, key(cell));
      lowest = Math.min(lowest, reach);
      if (parent !== null && reach >= own) found = true;
    }
    if (parent === null && branches > 1) found = true;
    return lowest;
  };
  if (cells.length > 0) visit(cells[0], null);
  return found || order.size < open.size;
}

/** El mapa a medio hacer: solo acepta lo que no lo parte en dos, no lo llena ni deja pasos de una casilla */
class Draft {
  rows: string[];
  /** Puertas y pasos: ahí no se pone nada que estorbe */
  private readonly kept = new Set<string>();

  constructor(readonly size: MapSize, private readonly kinds: Terrain[]) {
    this.rows = Array<string>(size.height).fill(FLOOR.repeat(size.width));
  }

  keep(cells: Cell[]) {
    for (const { x, y } of cells) this.kept.add(`${x},${y}`);
  }

  isKept({ x, y }: Cell) {
    return this.kept.has(`${x},${y}`);
  }

  isFree(cell: Cell) {
    return isInsideMap(cell, this.size) && this.rows[cell.y][cell.x] === FLOOR && !this.isKept(cell);
  }

  put(cell: Cell, terrain: Terrain): boolean {
    if (!this.isFree(cell)) return false;
    const rows = this.rows.map((row, y) => (y === cell.y ? row.slice(0, cell.x) + terrain.symbol + row.slice(cell.x + 1) : row));
    if (terrain.blocksMovement || terrain.damage) {
      const ground = new Ground(rows, this.kinds);
      const safe = allCells(this.size).filter((c) => !ground.blocks(c) && !ground.harm(c));
      if (safe.length < MIN_SAFE_SHARE * this.size.width * this.size.height || hasBottleneck(safe)) return false;
    }
    this.rows = rows;
    return true;
  }
}

type Rect = { x: number; y: number } & MapSize;

/** Parte la sala más grande que quede, siempre dejando a cada lado al menos tres casillas, con una puerta de dos */
function buildRooms(draft: Draft, terrain: Terrain, count: number, rng: Rng) {
  const MIN_SIDE = 3;
  const DOOR = 2;
  const rooms: Rect[] = [{ x: 0, y: 0, ...draft.size }];
  while (rooms.length < count) {
    const cuts = [...rooms].sort((a, b) => b.width * b.height - a.width * a.height).map((room) => {
      const isAcross = room.width >= room.height; // la pared va de arriba abajo
      const [long, wide] = isAcross ? [room.width, room.height] : [room.height, room.width];
      const at = (along: number, across: number): Cell => (isAcross ? { x: room.x + along, y: room.y + across } : { x: room.x + across, y: room.y + along });
      // Sin acabar en la puerta de otra pared
      const spots = Array.from({ length: Math.max(0, long - 2 * MIN_SIDE) }, (_, i) => MIN_SIDE + i)
        .filter((along) => !draft.isKept(at(along, -1)) && !draft.isKept(at(along, wide)));
      return { room, isAcross, long, wide, at, spots };
    });
    const cut = cuts.find((c) => c.spots.length > 0);
    if (!cut) return;
    const { room, isAcross, long, wide, at, spots } = cut;
    const along = pick(rng, spots);
    const door = between(rng, [0, wide - DOOR]);
    for (let i = door; i < door + DOOR; i++) draft.keep([at(along - 1, i), at(along, i), at(along + 1, i)]);
    for (let across = 0; across < wide; across++) draft.put(at(along, across), terrain);
    rooms.splice(rooms.indexOf(room), 1,
      isAcross ? { ...room, width: along } : { ...room, height: along },
      isAcross ? { ...room, x: room.x + along + 1, width: long - along - 1 } : { ...room, y: room.y + along + 1, height: long - along - 1 });
  }
}

function addFeature(draft: Draft, { shape, amount = 0, size = [1, 1], rooms = 2 }: MapFeature, terrain: Terrain, rng: Rng) {
  const { width, height } = draft.size;
  const target = Math.round(amount * width * height);
  const anywhere = () => ({ x: Math.floor(rng() * width), y: Math.floor(rng() * height) });
  switch (shape) {
    case 'scatter':
      for (let placed = 0, tries = 0; placed < target && tries < target * 6; tries++) if (draft.put(anywhere(), terrain)) placed++;
      return;
    case 'patch':
      for (let placed = 0, tries = 0; placed < target && tries < target * 6; tries++) {
        const patch = [anywhere()];
        if (!draft.put(patch[0], terrain)) continue;
        const wanted = Math.min(between(rng, size), target - placed);
        for (let i = 0; patch.length < wanted && i < wanted * 6; i++) {
          const next = pick(rng, around(pick(rng, patch)));
          if (draft.put(next, terrain)) patch.push(next);
        }
        placed += patch.length;
      }
      return;
    case 'river': {
      const thick = between(rng, size);
      const [min, max] = [Math.floor(width / 3), Math.ceil((width * 2) / 3) - thick];
      let x = between(rng, [min, Math.max(min, max)]);
      const bridges = [between(rng, [0, Math.floor(height / 2) - 2]), between(rng, [Math.floor(height / 2) + 1, height - 2])];
      for (let y = 0; y < height; y++) {
        const isBridge = bridges.some((from) => y === from || y === from + 1);
        // En el puente el río no se tuerce, para que salga recto
        if (!isBridge && rng() < 0.4) x = Math.min(Math.max(min, max), Math.max(min, x + (rng() < 0.5 ? -1 : 1)));
        const cells = Array.from({ length: thick }, (_, i) => ({ x: x + i, y }));
        if (isBridge) draft.keep([{ x: x - 1, y }, ...cells, { x: x + thick, y }]);
        else cells.forEach((cell) => draft.put(cell, terrain));
      }
      return;
    }
    case 'shore': {
      const isTop = rng() < 0.5;
      let thick = between(rng, size);
      for (let x = 0; x < width; x++) {
        if (rng() < 0.4) thick = Math.min(size[1], Math.max(size[0], thick + (rng() < 0.5 ? -1 : 1)));
        for (let i = 0; i < thick; i++) draft.put({ x, y: isTop ? i : height - 1 - i }, terrain);
      }
      return;
    }
    case 'rooms':
      return buildRooms(draft, terrain, rooms, rng);
    case 'sides':
      // Casas y, entre ellas, callejones
      for (const isTop of [true, false]) {
        for (let x = between(rng, [0, 1]); x < width; x += between(rng, [1, 2])) {
          const [length, depth] = [between(rng, [2, 4]), between(rng, size)];
          for (let i = 0; i < length; i++, x++) for (let d = 0; d < depth; d++) draft.put({ x, y: isTop ? d : height - 1 - d }, terrain);
        }
      }
      return;
    case 'edges': {
      const depth = between(rng, size);
      for (const cell of allCells(draft.size)) if (Math.min(cell.y, height - 1 - cell.y) < depth) draft.put(cell, terrain);
      return;
    }
    case 'ring':
      for (const cell of allCells(draft.size)) {
        const depth = Math.min(cell.x, cell.y, width - 1 - cell.x, height - 1 - cell.y);
        if (depth === 0 ? rng() < 0.75 : depth === 1 && rng() < 0.2) draft.put(cell, terrain);
      }
  }
}

/** Las filas del mapa, como las de content/maps.json */
export function generateMap(zone: Zone, place: Place, seed: string, kinds: Terrain[]): string[] {
  const rng = seededRng(`${zone.id}/${place.id}/${seed}`);
  const draft = new Draft({ width: place.width, height: place.height }, kinds);
  const add = (features: MapFeature[], share: number) => {
    for (const feature of features) {
      const terrain = kinds.find((k) => k.id === feature.terrain)!;
      // Lo que va por cantidad entra en parte; lo demás, unas veces sí y otras no
      const byAmount = feature.amount !== undefined;
      if (rng() >= (feature.chance ?? 1) * (byAmount ? 1 : share)) continue;
      addFeature(draft, byAmount ? { ...feature, amount: feature.amount! * share } : feature, terrain, rng);
    }
  };
  add(place.features, 1);
  if (place.zoneShare > 0) add(zone.features, place.zoneShare);
  return draft.rows;
}

/** Errores típicos al editar zones.json y places.json a mano */
export function mapgenProblems(zones: Zone[], places: Place[], kinds: Terrain[]): string[] {
  const isShare = (n: unknown) => typeof n === 'number' && n >= 0 && n <= 1;
  const common = ({ name, description, features }: Zone) => [
    ...(name ? [] : ['le falta `name`']),
    ...(description ? [] : ['le falta `description`']),
    ...(features ?? []).flatMap(({ terrain, shape, amount, size, chance, rooms }) => [
      ...(kinds.some((k) => k.id === terrain) ? [] : [`no existe el terreno "${terrain}"`]),
      ...(SHAPES.includes(shape) ? [] : [`no existe la forma "${shape}"`]),
      ...((shape === 'scatter' || shape === 'patch') !== (amount !== undefined) ? ['`amount` va en `scatter` y `patch`, y solo ahí'] : []),
      ...(amount === undefined || isShare(amount) ? [] : ['`amount` va de 0 a 1']),
      ...(chance === undefined || isShare(chance) ? [] : ['`chance` va de 0 a 1']),
      ...(size === undefined || (size.length === 2 && size.every((n) => Number.isInteger(n) && n >= 1) && size[0] <= size[1]) ? [] : ['`size` es [mínimo, máximo], desde 1']),
      ...(rooms === undefined || (Number.isInteger(rooms) && rooms >= 1) ? [] : ['`rooms` es un número entero desde 1']),
    ]),
    ...(Array.isArray(features) ? [] : ['le falta `features`']),
  ];
  const fits = (n: unknown) => Number.isInteger(n) && (n as number) >= MIN_MAP_SIZE && (n as number) <= MAX_MAP_SIZE;
  return [
    ...zones.flatMap((zone) => common(zone).map((problem) => `zones.json, "${zone.id}": ${problem}`)),
    ...places.flatMap((place) => [
      ...common(place),
      ...(fits(place.width) && fits(place.height) ? [] : [`\`width\` y \`height\` van de ${MIN_MAP_SIZE} a ${MAX_MAP_SIZE}`]),
      ...(isShare(place.zoneShare) ? [] : ['`zoneShare` va de 0 a 1']),
    ].map((problem) => `places.json, "${place.id}": ${problem}`)),
  ];
}

/**
 * combat.grid.ts — geometría pura del mapa táctico (sin NestJS ni Prisma).
 */
import type { Ground } from './combat.terrain';

/** Lo que mide de ancho y de alto un mapa sin terreno. Los que lo llevan miden lo que midan sus filas */
export const MAP_SIZE = 10;
/** Con menos no cabe la gente, y con más las casillas no se pueden tocar en un móvil */
export const MIN_MAP_SIZE = 6;
export const MAX_MAP_SIZE = 16;

export interface MapSize {
  width: number;
  height: number;
}

const DEFAULT_SIZE: MapSize = { width: MAP_SIZE, height: MAP_SIZE };

export interface Cell {
  x: number;
  y: number;
}

export function manhattan(a: Cell, b: Cell): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function isInsideMap({ x, y }: Cell, { width, height }: MapSize = DEFAULT_SIZE): boolean {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < width && y < height;
}

/** Todas las casillas, de izquierda a derecha y de arriba abajo */
export function allCells({ width, height }: MapSize = DEFAULT_SIZE): Cell[] {
  return Array.from({ length: width * height }, (_, i) => ({ x: i % width, y: Math.floor(i / width) }));
}

export function isOccupied(cell: Cell, occupied: Cell[]): boolean {
  return occupied.some((o) => o.x === cell.x && o.y === cell.y);
}

const keyOf = (cell: Cell) => cell.y * MAX_MAP_SIZE + cell.x;

/** Quién y qué estorba: a los que están en pie no se les atraviesa; sobre los de `fallen` se pasa, pero no se acaba (`holdsCell`) */
export interface Obstacles {
  standing: Cell[];
  fallen: Cell[];
  /** Sin él, todo el mapa es suelo llano */
  ground?: Ground;
}

/** Un camino: sus casillas en orden, el movimiento que cuesta y cuántas veces pisa algo que hace daño */
export interface Path {
  cell: Cell;
  steps: number;
  harms: number;
  cells: { cell: Cell; steps: number }[];
}

interface Route {
  cell: Cell;
  steps: number;
  harms: number;
  previous: Route | null;
}

function pathOf(route: Route): Path {
  const cells: Path['cells'] = [];
  for (let r = route; r.previous; r = r.previous) cells.unshift({ cell: r.cell, steps: r.steps });
  return { cell: route.cell, steps: route.steps, harms: route.harms, cells };
}

/**
 * Caminos más baratos desde `from` a todo lo alcanzable andando, casilla a casilla
 * y sin diagonales, del que menos cuesta al que más. A una misma casilla puede
 * llevar más de uno: después del más corto, solo los que pisan menos lava.
 */
function routesFrom(from: Cell, { standing, ground }: Obstacles): Route[] {
  const closed = new Set(standing.map(keyOf));
  const queue: Route[][] = [[{ cell: from, steps: 0, harms: 0, previous: null }]]; // por lo que cuestan
  const fewestHarms = new Map<number, number>();
  const routes: Route[] = [];
  for (let steps = 0; steps < queue.length; steps++) {
    for (const route of queue[steps] ?? []) {
      if (route.harms >= (fewestHarms.get(keyOf(route.cell)) ?? Infinity)) continue;
      fewestHarms.set(keyOf(route.cell), route.harms);
      routes.push(route);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const cell = { x: route.cell.x + dx, y: route.cell.y + dy };
        if (!isInsideMap(cell, ground) || closed.has(keyOf(cell)) || ground?.blocks(cell)) continue;
        const next = { cell, steps: steps + (ground?.cost(cell) ?? 1), harms: route.harms + (ground?.harm(cell) ? 1 : 0), previous: route };
        if (next.harms < (fewestHarms.get(keyOf(cell)) ?? Infinity)) (queue[next.steps] ??= []).push(next);
      }
    }
  }
  return routes;
}

/**
 * Cómo ir a una casilla concreta: de lo que alcanza `movement`, lo que pise menos
 * lava; si nada alcanza, lo más barato. null si no hay camino.
 */
export function pathTo(from: Cell, to: Cell, obstacles: Obstacles, movement = Infinity): Path | null {
  const routes = routesFrom(from, obstacles).filter((r) => keyOf(r.cell) === keyOf(to));
  const best = routes.filter((r) => r.steps <= movement).pop() ?? routes[0]; // van de más corto a más seguro
  return best ? pathOf(best) : null;
}

/** Lo malo que es un camino para quien no quiere quemarse: lo que pisa, y quedarse encima */
const burns = (route: Route, ground?: Ground) => route.harms + (ground?.harm(route.cell) ? 1 : 0);

interface Reach {
  /** Descarta destinos */
  allowed?: (cell: Cell) => boolean;
  /** Lo que queda por andar: si se llega a tierra firme, no se elige una casilla donde se ataque peor */
  movement?: number;
}

/**
 * Casilla libre más cercana desde la que se tiene a tiro a `target`, a `range` o
 * menos y sin muros en medio, y el camino, que puede costar más que el movimiento
 * que queda; o null si no lo hay. Antes un rodeo que pisar lava.
 */
export function cellInRange(from: Cell, target: Cell, range: number, obstacles: Obstacles, reach: Reach = {}): Path | null {
  const route = findRoute(routesFrom(from, obstacles), target, range, obstacles, reach);
  return route && pathOf(route);
}

function findRoute(routes: Route[], target: Cell, range: number, { fallen, ground }: Obstacles, { allowed = () => true, movement = 0 }: Reach = {}): Route | null {
  const inRange = routes.filter((r) => manhattan(r.cell, target) <= range && !isOccupied(r.cell, fallen) && allowed(r.cell) && (ground?.sees(r.cell, target) ?? true));
  if (!ground?.isRough) return inRange[0] ?? null;
  const safest = Math.min(...inRange.map((r) => burns(r, ground)));
  const safe = inRange.filter((r) => burns(r, ground) === safest);
  return safe.find((r) => r.steps <= movement && !ground.hampers(r.cell)) ?? safe[0] ?? null;
}

/** Hasta dónde se llega este turno yendo hacia `target`, aunque no baste para tenerlo a `range` */
export function cellToward(from: Cell, target: Cell, range: number, movement: number, obstacles: Obstacles): Path {
  const { fallen, ground } = obstacles;
  const routes = routesFrom(from, obstacles);
  const free = (r: Route) => r.steps === 0 || !isOccupied(r.cell, fallen);

  const goal = findRoute(routes, target, range, obstacles, { movement });
  const stopBefore = (bad: (r: Route) => boolean) => {
    let route = goal;
    while (route && (route.steps > movement || !free(route) || bad(route))) route = route.previous;
    return route;
  };
  let route = stopBefore((r) => r.steps > 0 && !!ground?.harm(r.cell));
  // Solo se para en mitad de la lava si no hay otra forma de avanzar
  if (route?.steps === 0) route = stopBefore(() => false);
  // Rodeado: sin camino hasta él, al menos se acerca
  route ??= routes.filter((r) => r.steps <= movement && r.harms === 0 && free(r)).sort((a, b) => manhattan(a.cell, target) - manhattan(b.cell, target) || a.steps - b.steps)[0];
  return pathOf(route);
}

/** De las casillas a las que se llega sin pisar lava, la que más lejos deja a la amenaza más próxima. Se sale de la lava antes que nada */
function farthest(from: Cell, threats: Cell[], movement: number, obstacles: Obstacles, valid: (cell: Cell) => boolean = () => true): Path | null {
  const { fallen, ground } = obstacles;
  const danger = (cell: Cell) => Math.min(...threats.map((t) => manhattan(cell, t)));
  const [best] = routesFrom(from, obstacles)
    .filter((r) => r.steps <= movement && r.harms === 0 && (r.steps === 0 || !isOccupied(r.cell, fallen)) && valid(r.cell))
    .sort((a, b) => burns(a, ground) - burns(b, ground) || danger(b.cell) - danger(a.cell) || Number(!!ground?.hampers(a.cell)) - Number(!!ground?.hampers(b.cell)) || a.steps - b.steps);
  return best ? pathOf(best) : null;
}

/** Casilla alcanzable que deja más lejos a la amenaza más próxima (la propia, si no hay otra mejor) */
export function cellToFlee(from: Cell, threats: Cell[], movement: number, obstacles: Obstacles): Path {
  return farthest(from, threats, movement, obstacles)!;
}

/**
 * Casilla alcanzable desde la que se sigue teniendo a tiro a `target` y que deja lo
 * más lejos posible a la amenaza más próxima, o null si no llega a ninguna.
 */
export function cellToShoot(from: Cell, target: Cell, range: number, threats: Cell[], movement: number, obstacles: Obstacles): Path | null {
  return farthest(from, threats, movement, obstacles, (cell) => manhattan(cell, target) <= range && (obstacles.ground?.sees(cell, target) ?? true));
}

/** Todas las casillas, y de ellas las libres donde alguien puede aparecer: sin muros y, si hay otras, sin lava */
function openCells(occupied: Cell[], ground?: Ground): Cell[] {
  const cells = allCells(ground)
    .filter((cell) => !isOccupied(cell, occupied) && !ground?.blocks(cell));
  const safe = cells.filter((cell) => !ground?.harm(cell));
  return safe.length > 0 ? safe : cells;
}

/** La casilla libre más cercana a `from`, o null si el mapa está lleno. No salta al otro lado de un muro si no se puede ir andando */
export function nearestFreeCell(from: Cell, occupied: Cell[], ground?: Ground): Cell | null {
  const cells = openCells(occupied, ground);
  const connected = ground?.isRough ? new Set(routesFrom(from, { standing: [], fallen: [], ground }).map((r) => keyOf(r.cell))) : null;
  const near = connected ? cells.filter((cell) => connected.has(keyOf(cell))) : cells;
  let best: Cell | null = null;
  for (const cell of near.length > 0 ? near : cells) {
    if (!best || manhattan(from, cell) < manhattan(from, best)) best = cell;
  }
  return best;
}

/** Casilla libre cuya amenaza más cercana queda lo más lejos posible, o null si no hay ninguna libre */
export function cellFarthestFrom(threats: Cell[], occupied: Cell[], ground?: Ground): Cell | null {
  let best: Cell | null = null;
  let bestDistance = -1;
  for (const cell of openCells(occupied, ground)) {
    const distance = Math.min(...threats.map((t) => manhattan(cell, t)));
    if (distance > bestDistance) {
      best = cell;
      bestDistance = distance;
    }
  }
  return best;
}

/** Por dónde entra un refuerzo enemigo: por el borde, lo más lejos posible de `threats` y desde donde se llega andando a ellas. Null si no cabe */
export function cellToEnter(threats: Cell[], occupied: Cell[], ground?: Ground): Cell | null {
  const { width, height } = ground ?? DEFAULT_SIZE;
  const isEdge = ({ x, y }: Cell) => x === 0 || y === 0 || x === width - 1 || y === height - 1;
  const connected = ground?.isRough && threats[0] ? new Set(routesFrom(threats[0], { standing: [], fallen: [], ground }).map((r) => keyOf(r.cell))) : null;
  const free = openCells(occupied, ground);
  const near = connected ? free.filter((cell) => connected.has(keyOf(cell))) : free;
  const cells = near.length > 0 ? near : free;
  const edge = cells.filter(isEdge);
  const danger = (cell: Cell) => Math.min(...threats.map((t) => manhattan(cell, t)));
  const [best] = (edge.length > 0 ? edge : cells).sort((a, b) => Number(!!ground?.hampers(a)) - Number(!!ground?.hampers(b)) || danger(b) - danger(a));
  return best ?? null;
}

/** Reparte a los equipos por el borde del mapa, lo más separados posible y cada uno junto a los suyos */
export function placeTeams(teams: string[][], manual: Record<string, Cell>, ground?: Ground): Record<string, Cell> {
  const result: Record<string, Cell> = {};
  const taken: Cell[] = [];
  const place = (id: string, cell: Cell) => {
    result[id] = { x: cell.x, y: cell.y };
    taken.push(cell);
  };
  for (const id of teams.flat()) {
    const cell = manual[id];
    if (cell && isInsideMap(cell, ground) && !isOccupied(cell, taken) && !ground?.blocks(cell)) place(id, cell);
  }

  // El borde, casilla a casilla en el sentido del reloj desde el centro de la izquierda
  const { width, height } = ground ?? DEFAULT_SIZE;
  const [right, bottom] = [width - 1, height - 1];
  const corners = [{ x: 0, y: bottom }, { x: 0, y: 0 }, { x: right, y: 0 }, { x: right, y: bottom }];
  const border = corners.flatMap((from, side) => {
    const to = corners[(side + 1) % 4];
    return Array.from({ length: Math.abs(to.x - from.x) + Math.abs(to.y - from.y) }, (_, i) => ({ x: from.x + Math.sign(to.x - from.x) * i, y: from.y + Math.sign(to.y - from.y) * i }));
  });
  teams.forEach((team, i) => {
    const anchor = border[(Math.floor(height / 2) + Math.round((i * border.length) / teams.length)) % border.length];
    for (const id of team) {
      if (result[id]) continue;
      const cell = nearestFreeCell(anchor, taken, ground);
      if (!cell) throw new Error('No caben más combatientes en el mapa.');
      place(id, cell);
    }
  });
  return result;
}

/** En cuántas casillas puede haber alguien */
export function roomFor(ground?: Ground): number {
  const { width, height } = ground ?? DEFAULT_SIZE;
  return Array.from({ length: width * height }, (_, i) => ({ x: i % width, y: Math.floor(i / width) })).filter((cell) => !ground?.blocks(cell)).length;
}

/**
 * Coloca a los combatientes: respeta las posiciones manuales válidas y reparte
 * al resto en casillas libres (personajes en las tres columnas de la izquierda, enemigos en las tres de la derecha).
 */
export function placeCombatants(
  characterIds: string[],
  enemyIds: string[],
  manual: Record<string, Cell>,
  rng: () => number = Math.random,
  ground?: Ground,
): Record<string, Cell> {
  const result: Record<string, Cell> = {};
  const taken: Cell[] = [];
  const { width, height } = ground ?? DEFAULT_SIZE;
  const place = (id: string, cell: Cell) => {
    result[id] = { x: cell.x, y: cell.y };
    taken.push(cell);
  };

  for (const id of [...characterIds, ...enemyIds]) {
    const cell = manual[id];
    if (cell && isInsideMap(cell, ground) && !isOccupied(cell, taken) && !ground?.blocks(cell)) place(id, cell);
  }

  const autoPlace = (ids: string[], firstColumn: number) => {
    // Primero una casilla por fila, luego las que queden en la zona del bando y, si se llena, el resto del mapa
    const offset = Math.floor(rng() * 3);
    const zone: Cell[] = [];
    const rest: Cell[] = [];
    for (let i = 0; i < 3; i++) {
      for (let y = 0; y < height; y++) zone.push({ x: firstColumn + ((offset + y + i) % 3), y });
    }
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) rest.push({ x, y });
    }
    const dry = (cell: Cell) => !ground?.harm(cell) && !ground?.hampers(cell);
    const safe = (cell: Cell) => !ground?.harm(cell);
    const cells = [...zone.filter(dry), ...zone.filter(safe), ...rest.filter(dry), ...rest.filter(safe), ...rest].filter((cell) => !ground?.blocks(cell));
    for (const id of ids) {
      if (result[id]) continue;
      const free = cells.find((c) => !isOccupied(c, taken));
      if (!free) throw new Error('No caben más combatientes en el mapa.');
      place(id, free);
    }
  };
  autoPlace(characterIds, 0);
  autoPlace(enemyIds, width - 3);

  return result;
}

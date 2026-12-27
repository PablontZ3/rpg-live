/**
 * combat.grid.ts — geometría pura del mapa táctico (sin NestJS ni Prisma).
 */
export const MAP_SIZE = 10;

export interface Cell {
  x: number;
  y: number;
}

export function manhattan(a: Cell, b: Cell): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function isInsideMap(cell: Cell): boolean {
  return [cell.x, cell.y].every((n) => Number.isInteger(n) && n >= 0 && n < MAP_SIZE);
}

export function isOccupied(cell: Cell, occupied: Cell[]): boolean {
  return occupied.some((o) => o.x === cell.x && o.y === cell.y);
}

const keyOf = (cell: Cell) => cell.y * MAP_SIZE + cell.x;

interface Route {
  cell: Cell;
  steps: number;
  previous: Route | null;
}

/**
 * Caminos más cortos desde `from` a todo lo alcanzable andando, casilla a
 * casilla y sin diagonales. No se atraviesa a nadie que esté en `blocked`.
 */
function routesFrom(from: Cell, blocked: Cell[]): Route[] {
  const closed = new Set(blocked.map(keyOf));
  const routes: Route[] = [{ cell: from, steps: 0, previous: null }];
  const seen = new Set([keyOf(from)]);
  for (let i = 0; i < routes.length; i++) {
    const { cell, steps } = routes[i];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = { x: cell.x + dx, y: cell.y + dy };
      if (!isInsideMap(next) || seen.has(keyOf(next)) || closed.has(keyOf(next))) continue;
      seen.add(keyOf(next));
      routes.push({ cell: next, steps: steps + 1, previous: routes[i] });
    }
  }
  return routes;
}

/** Quién estorba: a los que están en pie no se les atraviesa; sobre un personaje o NPC caído se pasa, pero no se acaba */
export interface Obstacles {
  standing: Cell[];
  fallen: Cell[];
}

/** Pasos que cuesta ir de una casilla a otra rodeando a los demás, o null si no hay camino */
export function stepsBetween(from: Cell, to: Cell, standing: Cell[]): number | null {
  return routesFrom(from, standing).find((r) => keyOf(r.cell) === keyOf(to))?.steps ?? null;
}

/**
 * Casilla libre más cercana desde la que `target` queda a `range` o menos, y los
 * pasos que cuesta (pueden ser más que el movimiento que queda), o null si no hay
 * camino. `allowed` descarta destinos.
 */
export function cellInRange(
  from: Cell,
  target: Cell,
  range: number,
  { standing, fallen }: Obstacles,
  allowed: (cell: Cell) => boolean = () => true,
): { cell: Cell; steps: number } | null {
  const route = findRoute(routesFrom(from, standing), target, range, fallen, allowed);
  return route && { cell: route.cell, steps: route.steps };
}

function findRoute(routes: Route[], target: Cell, range: number, fallen: Cell[], allowed: (cell: Cell) => boolean = () => true): Route | null {
  return routes.find((r) => manhattan(r.cell, target) <= range && !isOccupied(r.cell, fallen) && allowed(r.cell)) ?? null;
}

/** Hasta dónde se llega este turno yendo hacia `target`, aunque no baste para tenerlo a `range` */
export function cellToward(from: Cell, target: Cell, range: number, movement: number, { standing, fallen }: Obstacles): { cell: Cell; steps: number } {
  const routes = routesFrom(from, standing);
  const free = (r: Route) => r.steps === 0 || !isOccupied(r.cell, fallen);

  let route = findRoute(routes, target, range, fallen);
  while (route && (route.steps > movement || !free(route))) route = route.previous;
  // Rodeado: sin camino hasta él, al menos se acerca
  route ??= routes.filter((r) => r.steps <= movement && free(r)).sort((a, b) => manhattan(a.cell, target) - manhattan(b.cell, target) || a.steps - b.steps)[0];
  return { cell: route.cell, steps: route.steps };
}

/** Casilla alcanzable que deja más lejos a la amenaza más próxima (la propia, si no hay otra mejor) */
export function cellToFlee(from: Cell, threats: Cell[], movement: number, { standing, fallen }: Obstacles): { cell: Cell; steps: number } {
  const danger = (cell: Cell) => Math.min(...threats.map((t) => manhattan(cell, t)));
  const [best] = routesFrom(from, standing)
    .filter((r) => r.steps <= movement && (r.steps === 0 || !isOccupied(r.cell, fallen)))
    .sort((a, b) => danger(b.cell) - danger(a.cell) || a.steps - b.steps);
  return { cell: best.cell, steps: best.steps };
}

/**
 * Casilla alcanzable desde la que `target` sigue a `range` o menos y que deja lo
 * más lejos posible a la amenaza más próxima, o null si no llega a ninguna.
 */
export function cellToShoot(from: Cell, target: Cell, range: number, threats: Cell[], movement: number, { standing, fallen }: Obstacles): { cell: Cell; steps: number } | null {
  const danger = (cell: Cell) => Math.min(...threats.map((t) => manhattan(cell, t)));
  const [best] = routesFrom(from, standing)
    .filter((r) => r.steps <= movement && manhattan(r.cell, target) <= range && (r.steps === 0 || !isOccupied(r.cell, fallen)))
    .sort((a, b) => danger(b.cell) - danger(a.cell) || a.steps - b.steps);
  return best ? { cell: best.cell, steps: best.steps } : null;
}

/** La casilla libre más cercana a `from`, o null si el mapa está lleno */
export function nearestFreeCell(from: Cell, occupied: Cell[]): Cell | null {
  let best: Cell | null = null;
  for (let y = 0; y < MAP_SIZE; y++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const cell = { x, y };
      if (isOccupied(cell, occupied)) continue;
      if (!best || manhattan(from, cell) < manhattan(from, best)) best = cell;
    }
  }
  return best;
}

/** Casilla libre cuya amenaza más cercana queda lo más lejos posible, o null si no hay ninguna libre */
export function cellFarthestFrom(threats: Cell[], occupied: Cell[]): Cell | null {
  let best: Cell | null = null;
  let bestDistance = -1;
  for (let y = 0; y < MAP_SIZE; y++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const cell = { x, y };
      if (isOccupied(cell, occupied)) continue;
      const distance = Math.min(...threats.map((t) => manhattan(cell, t)));
      if (distance > bestDistance) {
        best = cell;
        bestDistance = distance;
      }
    }
  }
  return best;
}

/** Reparte a los equipos por el borde del mapa, lo más separados posible y cada uno junto a los suyos */
export function placeTeams(teams: string[][], manual: Record<string, Cell>): Record<string, Cell> {
  const result: Record<string, Cell> = {};
  const taken: Cell[] = [];
  const place = (id: string, cell: Cell) => {
    result[id] = { x: cell.x, y: cell.y };
    taken.push(cell);
  };
  for (const id of teams.flat()) {
    const cell = manual[id];
    if (cell && isInsideMap(cell) && !isOccupied(cell, taken)) place(id, cell);
  }

  // El borde, casilla a casilla en el sentido del reloj desde el centro de la izquierda
  const last = MAP_SIZE - 1;
  const corners = [{ x: 0, y: last }, { x: 0, y: 0 }, { x: last, y: 0 }, { x: last, y: last }];
  const border = corners.flatMap((from, side) => {
    const to = corners[(side + 1) % 4];
    return Array.from({ length: last }, (_, i) => ({ x: from.x + Math.sign(to.x - from.x) * i, y: from.y + Math.sign(to.y - from.y) * i }));
  });
  teams.forEach((team, i) => {
    const anchor = border[(Math.floor(MAP_SIZE / 2) + Math.round((i * border.length) / teams.length)) % border.length];
    for (const id of team) {
      if (result[id]) continue;
      const cell = nearestFreeCell(anchor, taken);
      if (!cell) throw new Error('No caben más combatientes en el mapa.');
      place(id, cell);
    }
  });
  return result;
}

/**
 * Coloca a los combatientes: respeta las posiciones manuales válidas y reparte
 * al resto en casillas libres (personajes en x=0-2, enemigos en x=7-9).
 */
export function placeCombatants(
  characterIds: string[],
  enemyIds: string[],
  manual: Record<string, Cell>,
  rng: () => number = Math.random,
): Record<string, Cell> {
  const result: Record<string, Cell> = {};
  const taken: Cell[] = [];
  const place = (id: string, cell: Cell) => {
    result[id] = { x: cell.x, y: cell.y };
    taken.push(cell);
  };

  for (const id of [...characterIds, ...enemyIds]) {
    const cell = manual[id];
    if (cell && isInsideMap(cell) && !isOccupied(cell, taken)) place(id, cell);
  }

  const autoPlace = (ids: string[], firstColumn: number) => {
    // Primero una casilla por fila, luego las que queden en la zona del bando y, si se llena, el resto del mapa
    const offset = Math.floor(rng() * 3);
    const cells: Cell[] = [];
    for (let i = 0; i < 3; i++) {
      for (let y = 0; y < MAP_SIZE; y++) cells.push({ x: firstColumn + ((offset + y + i) % 3), y });
    }
    for (let x = 0; x < MAP_SIZE; x++) {
      for (let y = 0; y < MAP_SIZE; y++) cells.push({ x, y });
    }
    for (const id of ids) {
      if (result[id]) continue;
      const free = cells.find((c) => !isOccupied(c, taken));
      if (!free) throw new Error('No caben más combatientes en el mapa.');
      place(id, free);
    }
  };
  autoPlace(characterIds, 0);
  autoPlace(enemyIds, 7);

  return result;
}

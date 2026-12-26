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

/**
 * Casilla a la que conviene moverse para tener `target` a `range` o menos:
 * la libre más cercana al origen que lo consiga o, si ninguna llega con el
 * movimiento disponible, la que más acerque. Devuelve `from` si no hay mejora.
 */
export function bestCellToward(from: Cell, target: Cell, range: number, movement: number, occupied: Cell[]): Cell {
  if (manhattan(from, target) <= range) return from;

  let best = from;
  for (let y = 0; y < MAP_SIZE; y++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const cell = { x, y };
      if (manhattan(from, cell) > movement || isOccupied(cell, occupied)) continue;

      // Pasarse de cerca no aporta nada: todo lo que esté a alcance empata y decide el menor recorrido
      const gap = Math.max(range, manhattan(cell, target));
      const bestGap = Math.max(range, manhattan(best, target));
      if (gap < bestGap || (gap === bestGap && manhattan(from, cell) < manhattan(from, best))) best = cell;
    }
  }
  return best;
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

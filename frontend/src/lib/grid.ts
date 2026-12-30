import { participantEntity } from './combat';
import { Ground } from './terrain';
import { CombatParticipant } from './types';

const MAP_SIZE = 10;

export const cellKey = (x: number, y: number) => `${x},${y}`;

/** Casillas a las que llega una explosión de ese radio: sin salirse del mapa ni atravesar muros. En diagonal son 2 */
export function cellsAround(x: number, y: number, radius: number, ground: Ground): Set<string> {
  const cells = new Set<string>();
  for (let cy = Math.max(0, y - radius); cy <= Math.min(MAP_SIZE - 1, y + radius); cy++) {
    for (let cx = Math.max(0, x - radius); cx <= Math.min(MAP_SIZE - 1, x + radius); cx++) {
      if (Math.abs(cx - x) + Math.abs(cy - y) <= radius && !ground.blocks({ x: cx, y: cy }) && ground.sees({ x, y }, { x: cx, y: cy })) cells.add(cellKey(cx, cy));
    }
  }
  return cells;
}

/** Casillas libres, para que el máster coloque a alguien en cualquiera. Un enemigo caído no estorba; un muro, sí */
export function freeCells(participants: CombatParticipant[], ground: Ground): Set<string> {
  const taken = participants.filter((p) => p.posX !== null && (!p.enemy || (participantEntity(p)?.currentHp ?? 0) > 0)).map((p) => cellKey(p.posX!, p.posY!));
  const cells = Array.from({ length: MAP_SIZE ** 2 }, (_, i) => ({ x: i % MAP_SIZE, y: Math.floor(i / MAP_SIZE) })).filter((cell) => !ground.blocks(cell)).map(({ x, y }) => cellKey(x, y));
  return new Set(cells.filter((cell) => !taken.includes(cell)));
}

/**
 * Casillas a las que puede ir un combatiente con el movimiento que le queda, y
 * cuántas veces se quemaría por el camino más seguro que le alcanza.
 * Réplica deliberada de backend/src/combat/combat.grid.ts: se anda casilla a
 * casilla, rodeando los muros y a quien está en pie; sobre un personaje o NPC
 * caído se pasa, pero no se acaba. Un enemigo caído no estorba.
 */
export function reachableCells(participants: CombatParticipant[], mover: CombatParticipant, ground: Ground): Map<string, number> {
  const reachable = new Map<string, number>();
  if (mover.posX === null || mover.posY === null) return reachable;
  const isUp = (p: CombatParticipant) => (participantEntity(p)?.currentHp ?? 0) > 0;
  const others = participants.filter((p) => p.id !== mover.id && p.posX !== null && p.posY !== null && (isUp(p) || !p.enemy));
  const standing = new Set(others.filter(isUp).map((p) => cellKey(p.posX!, p.posY!)));
  const occupied = new Set(others.map((p) => cellKey(p.posX!, p.posY!)));

  const start = cellKey(mover.posX, mover.posY);
  const harms = new Map<string, number>(); // las menos veces que se pisa lava para llegar
  const queue = [[{ x: mover.posX, y: mover.posY, harm: 0 }]]; // por lo que cuesta llegar
  for (let steps = 0; steps <= mover.movementLeft; steps++) {
    for (const { x, y, harm } of queue[steps] ?? []) {
      const key = cellKey(x, y);
      if (harm >= (harms.get(key) ?? Infinity)) continue;
      harms.set(key, harm);
      if (key !== start && !occupied.has(key)) reachable.set(key, harm);
      for (const cell of [{ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }]) {
        if (cell.x < 0 || cell.y < 0 || cell.x >= MAP_SIZE || cell.y >= MAP_SIZE || standing.has(cellKey(cell.x, cell.y)) || ground.blocks(cell)) continue;
        (queue[steps + ground.cost(cell)] ??= []).push({ ...cell, harm: harm + (ground.at(cell)?.damage ? 1 : 0) });
      }
    }
  }
  return reachable;
}

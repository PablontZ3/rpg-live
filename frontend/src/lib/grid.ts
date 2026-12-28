import { participantEntity } from './combat';
import { CombatParticipant } from './types';

const MAP_SIZE = 10;

export const cellKey = (x: number, y: number) => `${x},${y}`;

/** Casillas a `radius` o menos de otra, sin salirse del mapa. En diagonal son 2 */
export function cellsAround(x: number, y: number, radius: number): Set<string> {
  const cells = new Set<string>();
  for (let cy = Math.max(0, y - radius); cy <= Math.min(MAP_SIZE - 1, y + radius); cy++) {
    for (let cx = Math.max(0, x - radius); cx <= Math.min(MAP_SIZE - 1, x + radius); cx++) {
      if (Math.abs(cx - x) + Math.abs(cy - y) <= radius) cells.add(cellKey(cx, cy));
    }
  }
  return cells;
}

/** Casillas libres, para que el máster coloque a alguien en cualquiera. Un enemigo caído no estorba */
export function freeCells(participants: CombatParticipant[]): Set<string> {
  const taken = participants.filter((p) => p.posX !== null && (!p.enemy || (participantEntity(p)?.currentHp ?? 0) > 0)).map((p) => cellKey(p.posX!, p.posY!));
  const cells = Array.from({ length: MAP_SIZE ** 2 }, (_, i) => cellKey(i % MAP_SIZE, Math.floor(i / MAP_SIZE)));
  return new Set(cells.filter((cell) => !taken.includes(cell)));
}

/**
 * Casillas a las que puede ir un combatiente con el movimiento que le queda.
 * Réplica deliberada de backend/src/combat/combat.grid.ts: se anda casilla a
 * casilla, rodeando a quien está en pie; sobre un personaje o NPC caído se pasa,
 * pero no se acaba. Un enemigo caído no estorba.
 */
export function reachableCells(participants: CombatParticipant[], mover: CombatParticipant): Set<string> {
  const reachable = new Set<string>();
  if (mover.posX === null || mover.posY === null) return reachable;
  const isUp = (p: CombatParticipant) => (participantEntity(p)?.currentHp ?? 0) > 0;
  const others = participants.filter((p) => p.id !== mover.id && p.posX !== null && p.posY !== null && (isUp(p) || !p.enemy));
  const standing = new Set(others.filter(isUp).map((p) => cellKey(p.posX!, p.posY!)));
  const occupied = new Set(others.map((p) => cellKey(p.posX!, p.posY!)));

  const seen = new Set([cellKey(mover.posX, mover.posY)]);
  let edge = [{ x: mover.posX, y: mover.posY }];
  for (let step = 0; step < mover.movementLeft; step++) {
    const next: typeof edge = [];
    for (const { x, y } of edge) {
      for (const cell of [{ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }]) {
        const key = cellKey(cell.x, cell.y);
        if (cell.x < 0 || cell.y < 0 || cell.x >= MAP_SIZE || cell.y >= MAP_SIZE || seen.has(key) || standing.has(key)) continue;
        seen.add(key);
        next.push(cell);
        if (!occupied.has(key)) reachable.add(key);
      }
    }
    edge = next;
  }
  return reachable;
}

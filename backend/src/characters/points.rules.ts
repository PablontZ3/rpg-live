import { ATTRIBUTE_POINTS_PER_LEVEL, CoreStats, skillPointsAtLevel } from '../combat/combat.formulas';

/**
 * Reglas puras de los puntos que dan los niveles (sin NestJS ni Prisma). Cada
 * punto gastado se anota con el nivel que lo dio (`PointSpend`), para que bajar
 * de nivel quite justo lo que se decidió con los niveles perdidos.
 */

export type PointKind = 'ATTRIBUTE' | 'SKILL';

/** Un punto que no corresponde a ningún nivel (sobraba en personajes antiguos): nunca se pierde */
export const NO_LEVEL = 1;

/** Cuántos puntos da un nivel al alcanzarlo */
export function pointsGivenBy(kind: PointKind, level: number): number {
  if (level <= 1) return 0;
  return kind === 'ATTRIBUTE' ? ATTRIBUTE_POINTS_PER_LEVEL : skillPointsAtLevel(level) - skillPointsAtLevel(level - 1);
}

/**
 * De qué niveles salen los `amount` puntos siguientes: se gastan primero los del
 * nivel más bajo. Quien sube del 1 al 5 de golpe gasta los del 2, luego los del
 * 3 y así. `spent` son los niveles de los ya gastados.
 */
export function levelsOfNextPoints(kind: PointKind, spent: number[], characterLevel: number, amount: number): number[] {
  const used = new Map<number, number>();
  for (const level of spent) used.set(level, (used.get(level) ?? 0) + 1);

  const next: number[] = [];
  for (let level = 2; level <= characterLevel && next.length < amount; level++) {
    const left = pointsGivenBy(kind, level) - (used.get(level) ?? 0);
    for (let i = 0; i < left && next.length < amount; i++) next.push(level);
  }
  while (next.length < amount) next.push(NO_LEVEL);
  return next;
}

/**
 * Puntos de habilidad que le faltan entre gastados y por gastar. Antes de la cola
 * por personaje, dos toques a la vez cobraban dos puntos y subían un solo rango.
 */
export function missingSkillPoints(level: number, spent: number, unspent: number): number {
  return Math.max(0, skillPointsAtLevel(level) - spent - unspent);
}

/**
 * En qué orden pudo repartir sus puntos un personaje de antes de anotarlos. No
 * se puede saber, así que se supone que lo último que subió fue el atributo que
 * más puntos lleva.
 */
export function guessStatOrder(stats: CoreStats, starting: CoreStats): (keyof CoreStats)[] {
  const added = Object.fromEntries(Object.entries(starting).map(([key, base]) => [key, stats[key as keyof CoreStats] - base])) as unknown as CoreStats;
  const keys = Object.keys(starting) as (keyof CoreStats)[];
  const lastFirst: (keyof CoreStats)[] = [];
  for (;;) {
    const most = keys.reduce((a, b) => (added[b] > added[a] ? b : a));
    if (added[most] <= 0) return lastFirst.reverse();
    added[most]--;
    lastFirst.push(most);
  }
}

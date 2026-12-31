/**
 * Cuánto aguanta un grupo y qué enemigos le van. Sin base de datos.
 * `frontend/src/lib/encounters.ts` replica `partyBudget`, `healthFactor` y `difficultyOf` para
 * enseñar la dificultad mientras el máster marca: si cambia uno, cambia el otro.
 */
export const DIFFICULTIES = ['easy', 'balanced', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/** Parte del presupuesto del grupo que se busca al proponer cada dificultad */
const TARGET: Record<Difficulty, number> = { easy: 0.55, balanced: 1, hard: 1.25 };

/** Se propone a enemigos hasta este número de niveles por encima del grupo: más allá, un golpe tumba a cualquiera */
export const MAX_LEVELS_ABOVE = 2;
const ATTEMPTS = 200;
const CLOSE_ENOUGH = 0.1;
/** Tipos distintos que se mezclan como mucho, y cuántos iguales salen antes de preferir otra cosa */
const MAX_KINDS = 4;
const MAX_ALIKE = 3;
/** Con estos tipos o más a la altura del grupo no hace falta recurrir a los flojos */
const ENOUGH_KINDS = 3;
/** Más curanderos que estos alargan el combate mucho más de lo que dice su `xpReward` */
const MAX_HEALERS = 2;

export interface EnemyOption {
  id: string;
  category?: string;
  level?: number;
  xpReward: number;
  behavior?: string;
  /** Dónde se le encuentra: ids de zones.json y `habitat` de places.json */
  habitats?: string[];
}

/** Qué enemigos hay en un punto: en la calle, bajo techo o bajo tierra manda el sitio; al aire libre, la zona */
export const habitatOf = (zoneId: string, place: { habitat?: string }) => place.habitat ?? zoneId;

/** Errores típicos al escribir `habitats` a mano */
export function habitatProblems(enemies: (EnemyOption & { id: string })[], zones: { id: string }[], places: { habitat?: string }[]): string[] {
  const known = new Set([...zones.map((z) => z.id), ...places.flatMap((p) => p.habitat ?? [])]);
  return enemies.filter((e) => e.xpReward > 0).flatMap(({ id, habitats }) => [
    ...(habitats?.length ? [] : ['necesita `habitats`: sin él no sale en «Los de por aquí»']),
    ...(habitats ?? []).filter((h) => !known.has(h)).map((h) => `no existe el hábitat "${h}"`),
  ].map((problem) => `enemies.json, "${id}": ${problem}`));
}

/** Lo que aguanta un grupo herido frente a uno entero, según su parte de vida (de 0 a 1). Medido con combates simulados: con el 70 %, un 0,88; con el 40 %, un 0,76 */
export const healthFactor = (health: number) => 0.6 + 0.4 * Math.min(1, Math.max(0, health));

/**
 * `xpReward` que suma un combate equilibrado para ese grupo: con unos seis así se
 * sube de nivel. A nivel 1 el grupo aguanta el doble de lo que diría esa cuenta,
 * según `npm run balance`. `health` es la parte de vida que le queda.
 */
export const partyBudget = (levels: number[], health = 1) => levels.reduce((sum, level) => sum + (100 * Math.max(2, 2 * level - 1)) / 6, 0) * healthFactor(health);

export function difficultyOf(enemyXp: number, levels: number[], health = 1): Difficulty | 'deadly' {
  const ratio = enemyXp / partyBudget(levels, health);
  if (ratio < 0.75) return 'easy';
  if (ratio < 1.15) return 'balanced';
  return ratio < 1.4 ? 'hard' : 'deadly';
}

/** La primera lista de la que sale un combate de esa dificultad; si ninguna llega, lo más parecido de la primera que tenga algo */
export function proposeFrom(lists: EnemyOption[][], levels: number[], difficulty: Difficulty, random: () => number = Math.random, health = 1): string[] {
  const proposals = lists.map((options) => {
    const ids = proposeEnemies(options, levels, difficulty, random, undefined, health);
    return { ids, fits: difficultyOf(ids.reduce((sum, id) => sum + options.find((o) => o.id === id)!.xpReward, 0), levels, health) === difficulty };
  }).filter(({ ids }) => ids.length > 0);
  return (proposals.find((p) => p.fits) ?? proposals[0])?.ids ?? [];
}

/**
 * Un grupo de enemigos de una misma categoría que se acerca a la dificultad
 * pedida. Lista vacía si no hay ninguno que sirva. `leader` va siempre, una vez,
 * y los demás lo acompañan con lo que quede de la cuenta. Quien no llega a la
 * mitad del nivel del grupo solo sale si en su categoría no hay bastante más.
 */
export function proposeEnemies(options: EnemyOption[], levels: number[], difficulty: Difficulty, random: () => number = Math.random, leader?: EnemyOption, health = 1): string[] {
  const target = partyBudget(levels, health) * TARGET[difficulty];
  const maxCount = levels.length + 3;
  const highest = Math.max(...levels) + MAX_LEVELS_ABOVE;
  const byCategory = new Map<string, EnemyOption[]>();
  for (const enemy of options) {
    if (!(enemy.xpReward > 0) || (enemy.level ?? 0) > highest) continue; // sin XP son invocaciones
    byCategory.set(enemy.category ?? '', [...(byCategory.get(enemy.category ?? '') ?? []), enemy]);
  }
  // Sin relleno: contra un grupo de nivel 20, uno de nivel 4 solo alarga la pelea.
  // La lista de una escena de aventura llega sin categoría y se respeta entera
  const worthy = (group: EnemyOption[]) => {
    if (!group[0].category) return group;
    const near = group.filter((e) => (e.level ?? 0) >= Math.max(...levels) / 2);
    return near.length >= ENOUGH_KINDS ? near : group;
  };
  // Cada categoría sale tanto como tipos tenga: en una calle, más gente que zombis
  const groups = [...byCategory.values()].map(worthy).flatMap((group) => group.map(() => group));
  if (groups.length === 0) return leader ? [leader.id] : [];

  const heals = (enemy: EnemyOption) => enemy.behavior === 'support';
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];
  const shuffled = <T>(list: T[]) => list.map((value) => ({ value, order: random() })).sort((a, b) => a.order - b.order).map((x) => x.value);
  let best: { ids: string[]; gap: number } | null = null;
  for (let i = 0; i < ATTEMPTS && !(best && best.gap <= CLOSE_ENOUGH); i++) {
    const group = pick(groups);
    const kinds = shuffled(group).slice(0, 2 + Math.floor(random() * (MAX_KINDS - 1)));
    const ids: string[] = leader ? [leader.id] : [];
    const copies = (id: string) => ids.filter((other) => other === id).length;
    let total = leader?.xpReward ?? 0;
    let healers = leader && heals(leader) ? 1 : 0;
    while (ids.length < maxCount) {
      const fits = kinds.filter((k) => (ids.length === 0 || total + k.xpReward <= target * (1 + CLOSE_ENOUGH)) && !(heals(k) && healers >= MAX_HEALERS));
      if (fits.length === 0) break;
      const next = shuffled(fits).sort((a, b) => copies(a.id) - copies(b.id))[0]; // antes uno nuevo que otro repetido
      ids.push(next.id);
      total += next.xpReward;
      if (heals(next)) healers++;
    }
    // Lo que el máster vería con otra dificultad que la pedida solo vale si no hay nada mejor
    const alike = Math.max(...ids.map(copies));
    const gap = Math.abs(total - target) / target + (difficultyOf(total, levels, health) === difficulty ? 0 : 1) + Math.max(0, alike - MAX_ALIKE) * CLOSE_ENOUGH;
    if (!best || gap < best.gap) best = { ids, gap };
  }
  return best!.ids.sort();
}

/**
 * Cuánto aguanta un grupo y qué enemigos le van. Sin base de datos.
 * `frontend/src/lib/encounters.ts` replica `partyBudget` y `difficultyOf` para
 * enseñar la dificultad mientras el máster marca: si cambia uno, cambia el otro.
 */
export const DIFFICULTIES = ['easy', 'balanced', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/** Parte del presupuesto del grupo que se busca al proponer cada dificultad */
const TARGET: Record<Difficulty, number> = { easy: 0.55, balanced: 1, hard: 1.25 };

/** Se propone a enemigos hasta este número de niveles por encima del grupo: más allá, un golpe tumba a cualquiera */
const MAX_LEVELS_ABOVE = 2;
const ATTEMPTS = 200;
const CLOSE_ENOUGH = 0.1;

export interface EnemyOption {
  id: string;
  category?: string;
  level?: number;
  xpReward: number;
}

/**
 * `xpReward` que suma un combate equilibrado para ese grupo: con unos seis así se
 * sube de nivel. A nivel 1 el grupo aguanta el doble de lo que diría esa cuenta,
 * según `npm run balance`.
 */
export const partyBudget = (levels: number[]) => levels.reduce((sum, level) => sum + (100 * Math.max(2, 2 * level - 1)) / 6, 0);

export function difficultyOf(enemyXp: number, levels: number[]): Difficulty | 'deadly' {
  const ratio = enemyXp / partyBudget(levels);
  if (ratio < 0.75) return 'easy';
  if (ratio < 1.15) return 'balanced';
  return ratio < 1.4 ? 'hard' : 'deadly';
}

/**
 * Un grupo de enemigos de una misma categoría que se acerca a la dificultad
 * pedida. Lista vacía si no hay ninguno que sirva.
 */
export function proposeEnemies(options: EnemyOption[], levels: number[], difficulty: Difficulty, random: () => number = Math.random): string[] {
  const target = partyBudget(levels) * TARGET[difficulty];
  const maxCount = levels.length + 3;
  const highest = Math.max(...levels) + MAX_LEVELS_ABOVE;
  const byCategory = new Map<string, EnemyOption[]>();
  for (const enemy of options) {
    if (!(enemy.xpReward > 0) || (enemy.level ?? 0) > highest) continue; // sin XP son invocaciones
    byCategory.set(enemy.category ?? '', [...(byCategory.get(enemy.category ?? '') ?? []), enemy]);
  }
  const groups = [...byCategory.values()];
  if (groups.length === 0) return [];

  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];
  let best: { ids: string[]; gap: number } | null = null;
  for (let i = 0; i < ATTEMPTS && !(best && best.gap <= CLOSE_ENOUGH); i++) {
    const group = pick(groups);
    const kinds = [pick(group), pick(group)];
    const ids: string[] = [];
    let total = 0;
    while (ids.length < maxCount) {
      const fits = kinds.filter((k) => ids.length === 0 || total + k.xpReward <= target * (1 + CLOSE_ENOUGH));
      if (fits.length === 0) break;
      const next = pick(fits);
      ids.push(next.id);
      total += next.xpReward;
    }
    // Lo que el máster vería con otra dificultad que la pedida solo vale si no hay nada mejor
    const gap = Math.abs(total - target) / target + (difficultyOf(total, levels) === difficulty ? 0 : 1);
    if (!best || gap < best.gap) best = { ids, gap };
  }
  return best!.ids.sort();
}

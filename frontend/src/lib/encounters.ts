import { localizeName } from './stats';

export const DIFFICULTIES = [
  { id: 'easy', label: 'Fácil', color: 'text-arcane-400' },
  { id: 'balanced', label: 'Equilibrado', color: 'text-gold-500' },
  { id: 'hard', label: 'Difícil', color: 'text-ember-400' },
  { id: 'deadly', label: 'Muy peligroso', color: 'text-ember-400' },
] as const;

/** Dificultad estimada, igual que `backend/src/campaigns/encounter.rules.ts`: si cambia uno, cambia el otro */
export function encounterDifficulty(enemyIds: string[], levels: number[], templates: any[]) {
  const budget = levels.reduce((sum, level) => sum + (100 * Math.max(2, 2 * level - 1)) / 6, 0);
  const xp = enemyIds.reduce((sum, id) => sum + (templates.find((t) => t.id === id)?.xpReward ?? 0), 0);
  const ratio = xp / budget;
  const id = ratio < 0.75 ? 'easy' : ratio < 1.15 ? 'balanced' : ratio < 1.4 ? 'hard' : 'deadly';
  return DIFFICULTIES.find((d) => d.id === id)!;
}

/** "3 Goblin, Grunk el Tuerto" */
export function summarizeEnemies(enemies: { enemyId: string; displayName?: string }[], templates: any[]): string {
  const counts = new Map<string, number>();
  for (const e of enemies) {
    const label = e.displayName ?? localizeName(templates, e.enemyId);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts].map(([label, count]) => (count > 1 ? `${count} ${label}` : label)).join(', ');
}

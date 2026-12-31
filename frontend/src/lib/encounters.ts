import { localizeName } from './stats';

export const DIFFICULTIES = [
  { id: 'easy', label: 'Fácil', color: 'text-arcane-400' },
  { id: 'balanced', label: 'Equilibrado', color: 'text-gold-500' },
  { id: 'hard', label: 'Difícil', color: 'text-ember-400' },
  { id: 'deadly', label: 'Muy peligroso', color: 'text-ember-400' },
] as const;

interface Fighter { level: number; currentHp: number; maxHp?: number }

/** Qué parte de la vida le queda al grupo entero, de 0 a 1 */
export function partyHealth(party: Fighter[]): number {
  const whole = party.reduce((sum, c) => sum + (c.maxHp ?? c.currentHp), 0);
  return whole > 0 ? Math.min(1, party.reduce((sum, c) => sum + c.currentHp, 0) / whole) : 1;
}

/** Dificultad estimada, igual que `backend/src/campaigns/encounter.rules.ts`: si cambia uno, cambia el otro */
export function encounterDifficulty(enemyIds: string[], party: Fighter[], templates: any[]) {
  const budget = party.reduce((sum, { level }) => sum + (100 * Math.max(2, 2 * level - 1)) / 6, 0) * (0.6 + 0.4 * partyHealth(party));
  const xp = enemyIds.reduce((sum, id) => sum + (templates.find((t) => t.id === id)?.xpReward ?? 0), 0);
  const ratio = xp / budget;
  const id = ratio < 0.75 ? 'easy' : ratio < 1.15 ? 'balanced' : ratio < 1.4 ? 'hard' : 'deadly';
  return DIFFICULTIES.find((d) => d.id === id)!;
}

/** "3 × Goblin, Grunk el Tuerto" */
export function summarizeEnemies(enemies: { enemyId: string; displayName?: string }[], templates: any[]): string {
  const counts = new Map<string, number>();
  for (const e of enemies) {
    const label = e.displayName ?? localizeName(templates, e.enemyId);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts].map(([label, count]) => (count > 1 ? `${count} × ${label}` : label)).join(', ');
}

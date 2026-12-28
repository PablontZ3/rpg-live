import { readFileSync } from 'fs';
import { join } from 'path';
import { DIFFICULTIES, difficultyOf, partyBudget, proposeEnemies } from './encounter.rules';

const enemies = JSON.parse(readFileSync(join(__dirname, '../../content/enemies.json'), 'utf8'));
const xp = (ids: string[]) => ids.reduce((sum, id) => sum + enemies.find((e: any) => e.id === id).xpReward, 0);

describe('dificultad de un encuentro', () => {
  it('el presupuesto crece con el nivel y con el tamaño del grupo', () => {
    expect(partyBudget([5, 5, 5, 5, 5])).toBeCloseTo(750);
    expect(partyBudget([20, 20, 20, 20, 20])).toBeCloseTo(3250);
    expect(partyBudget([1, 5])).toBeCloseTo(partyBudget([1]) + partyBudget([5]));
  });

  // Victorias de un grupo novato en `npm run balance`: 98 %, 94 % y 70 %
  it('a nivel 1 aguanta el doble', () => {
    expect([100, 160, 210].map((sum) => difficultyOf(sum, [1, 1, 1, 1, 1]))).toEqual(['easy', 'balanced', 'hard']);
  });

  it('clasifica según lo que suman los enemigos', () => {
    const party = [5, 5, 5, 5, 5];
    expect(difficultyOf(300, party)).toBe('easy');
    expect(difficultyOf(750, party)).toBe('balanced');
    expect(difficultyOf(950, party)).toBe('hard');
    expect(difficultyOf(1050, party)).toBe('deadly');
  });

  it.each([1, 3, 5, 10, 15, 20])('con cinco jugadores de nivel %i propone la dificultad pedida', (level) => {
    const party = Array(5).fill(level);
    for (const difficulty of DIFFICULTIES) {
      for (let i = 0; i < 20; i++) {
        const ids = proposeEnemies(enemies, party, difficulty);
        expect(ids.length).toBeGreaterThan(0);
        expect(ids.length).toBeLessThanOrEqual(8);
        expect(difficultyOf(xp(ids), party)).toBe(difficulty);
        const chosen = ids.map((id) => enemies.find((e: any) => e.id === id));
        expect(new Set(chosen.map((e) => e.category)).size).toBe(1);
        expect(Math.max(...chosen.map((e) => e.level ?? 0))).toBeLessThanOrEqual(level + 2);
      }
    }
  });

  it('mezcla tipos en vez de repetir el mismo muchas veces', () => {
    const pool = ['a', 'b', 'c', 'd'].map((id, i) => ({ id, category: 'x', level: 1, xpReward: 18 + i }));
    for (let i = 0; i < 30; i++) {
      const ids = proposeEnemies(pool, [1, 1, 1, 1, 1], 'balanced');
      expect(ids.length).toBeGreaterThan(6);
      expect(Math.max(...pool.map((e) => ids.filter((id) => id === e.id).length))).toBeLessThanOrEqual(4);
    }
  });

  it('nunca propone invocaciones ni falla si no hay enemigos', () => {
    expect(proposeEnemies([{ id: 'x', xpReward: 0 }], [1], 'easy')).toEqual([]);
  });
});

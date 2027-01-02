import { readFileSync } from 'fs';
import { join } from 'path';
import { DIFFICULTIES, difficultyOf, habitatOf, habitatProblems, partyBudget, proposeEnemies, proposeFrom } from './encounter.rules';

const enemies = JSON.parse(readFileSync(join(__dirname, '../../content/enemies.json'), 'utf8'));
const adventures = JSON.parse(readFileSync(join(__dirname, '../../content/adventures.json'), 'utf8')).filter((a: any) => !a.after); // las continuaciones tienen los mismos combates
const xp = (ids: string[]) => ids.reduce((sum, id) => sum + enemies.find((e: any) => e.id === id).xpReward, 0);

describe('un grupo herido', () => {
  it('aguanta menos, y lo que se le propone cuenta con ello', () => {
    expect(partyBudget([5, 5], 0.5)).toBeCloseTo(partyBudget([5, 5]) * 0.8);
    expect([1, 0.7, 0.3].map((health) => difficultyOf(260, [5, 5], health))).toEqual(['balanced', 'balanced', 'hard']);
    const count = (health: number) => proposeEnemies([{ id: 'a', xpReward: 90, level: 5 }], [5, 5, 5], 'balanced', Math.random, undefined, health).length;
    expect([1, 0.4].map(count)).toEqual([5, 4]);
  });
});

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

  it('en cada zona y cada sitio hay enemigos para cualquier nivel, y solo los de allí', () => {
    const [zones, places] = ['zones', 'places'].map((type) => JSON.parse(readFileSync(join(__dirname, `../../content/${type}.json`), 'utf8')));
    expect(habitatProblems(enemies, zones, places)).toEqual([]);
    const habitats = new Set<string>(zones.flatMap((z: any) => places.map((p: any) => habitatOf(z.id, p))));
    for (const habitat of habitats) {
      const options = enemies.filter((e: any) => e.habitats?.includes(habitat));
      for (let level = 1; level <= 20; level++) {
        for (const size of [3, 5]) {
          const party = Array(size).fill(level);
          for (const difficulty of DIFFICULTIES) expect([habitat, level, size, difficultyOf(xp(proposeEnemies(options, party, difficulty)), party)]).toEqual([habitat, level, size, difficulty]);
        }
      }
    }
    expect(enemies.find((e: any) => e.id === 'goblin').habitats).not.toContain('street');
  });

  it('los sucesos de un viaje con sus propios enemigos tienen para cualquier nivel, sin relleno', () => {
    const events = JSON.parse(readFileSync(join(__dirname, '../../content/travel_events.json'), 'utf8')).filter((e: any) => e.enemies);
    expect(events.length).toBeGreaterThan(0);
    for (const { id, fight, enemies: own } of events) {
      const options = enemies.filter((e: any) => own.includes(e.id));
      for (let level = 1; level <= 20; level++) {
        for (const size of [1, 3, 5]) {
          const party = Array(size).fill(level);
          const ids = proposeEnemies(options, party, fight);
          expect([id, level, size, difficultyOf(xp(ids), party)]).toEqual([id, level, size, fight]);
        }
      }
    }
  });

  it('a un grupo de nivel alto no le propone enemigos de relleno', () => {
    for (const category of new Set<string>(enemies.filter((e: any) => e.xpReward > 0).map((e: any) => e.category))) {
      for (const level of [14, 17, 20]) {
        const ids = proposeEnemies(enemies.filter((e: any) => e.category === category), Array(4).fill(level), 'balanced');
        expect(Math.min(...ids.map((id) => enemies.find((e: any) => e.id === id).level))).toBeGreaterThanOrEqual(level / 2);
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

  it('quien manda sale siempre una vez y los demás completan la cuenta', () => {
    const pool = ['a', 'b'].map((id) => ({ id, level: 5, xpReward: 100 }));
    const leader = { id: 'jefe', level: 9, xpReward: 300 };
    for (let i = 0; i < 20; i++) {
      const ids = proposeEnemies(pool, [5, 5, 5, 5, 5], 'balanced', Math.random, leader);
      expect(ids.filter((id) => id === 'jefe')).toHaveLength(1);
      expect(difficultyOf(xpOf(ids), [5, 5, 5, 5, 5])).toBe('balanced');
    }
    function xpOf(ids: string[]) {
      return ids.reduce((sum, id) => sum + (id === 'jefe' ? 300 : 100), 0);
    }
    expect(proposeEnemies(pool, [1], 'easy', Math.random, leader)).toEqual(['jefe']); // solo, si ya pasa de la cuenta
  });

  it('los combates de las aventuras salen con la dificultad que dicen, de tres a siete jugadores', () => {
    for (const { name, levels, scenes, players } of adventures) {
      for (const level of levels) {
        for (const size of players ?? [3, 5, 7]) {
          scenes.forEach(({ encounter }: any, i: number) => {
            if (!encounter) return;
            const options = encounter.enemies.map((id: string) => ({ ...enemies.find((e: any) => e.id === id), category: undefined }));
            const leader = enemies.find((e: any) => e.id === encounter.leader);
            const party = Array(size).fill(level);
            const ids = proposeEnemies(options, party, encounter.difficulty, Math.random, leader);
            expect([name, i + 1, level, size, difficultyOf(xp(ids), party)]).toEqual([name, i + 1, level, size, encounter.difficulty]);
          });
        }
      }
    }
  });

  it('no junta más de dos curanderos, contando al que manda', () => {
    const healer = { id: 'curandero', level: 1, xpReward: 20, behavior: 'support' };
    const pool = [healer, { id: 'otro', level: 1, xpReward: 20, behavior: 'support' }, { id: 'bruto', level: 1, xpReward: 20 }];
    const heals = (id: string) => id !== 'bruto';
    for (let i = 0; i < 200; i++) {
      expect(proposeEnemies(pool, Array(10).fill(3), 'hard').filter(heals).length).toBeLessThanOrEqual(2);
      expect(proposeEnemies(pool, Array(10).fill(3), 'hard', Math.random, healer).filter(heals).length).toBeLessThanOrEqual(2);
    }
  });

  it('nunca propone invocaciones ni falla si no hay enemigos', () => {
    expect(proposeEnemies([{ id: 'x', xpReward: 0 }], [1], 'easy')).toEqual([]);
  });

  it('si ahí no hay de los que pide el suceso, los trae de otro sitio con la dificultad pedida', () => {
    const humans = enemies.filter((e: any) => e.category === 'Humanos');
    const party = [1, 1, 1];
    const ids = proposeFrom([humans.filter((e: any) => e.habitats.includes('volcano')), humans], party, 'balanced');
    expect(difficultyOf(xp(ids), party)).toBe('balanced');
    expect(proposeFrom([[], []], party, 'balanced')).toEqual([]);
  });
});

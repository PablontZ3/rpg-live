import { readFileSync } from 'fs';
import { join } from 'path';
import { describeSpoils, lootOf, lootProblems, rollLoot, shareProblem } from './loot.rules';

const read = (file: string) => JSON.parse(readFileSync(join(__dirname, '../../content', file), 'utf-8'));
const table = [
  { id: 'humanoids', category: 'Humanoides', goldPerXp: 0.5, items: [{ itemId: 'dagger', chance: 0.5 }] },
  { id: 'chief', enemyId: 'chief', gold: 100 },
];
const goblin = { id: 'goblin', category: 'Humanoides', xpReward: 20 };
const chief = { id: 'chief', category: 'Humanoides', xpReward: 20 };

describe('botín', () => {
  it('loot.json no tiene errores', () => {
    expect(lootProblems(read('loot.json'), read('enemies.json'), read('items.json'))).toEqual([]);
  });

  it('avisa de lo que está mal escrito', () => {
    const bad = [{ id: 'x', enemyId: 'nadie', gold: -1, items: [{ itemId: 'nada', chance: 5 }] }, { id: 'y' }];
    expect(lootProblems(bad, [goblin], [])).toHaveLength(5);
  });

  it('la ficha de un enemigo gana a la de su categoría, campo a campo', () => {
    expect(lootOf(chief, table)).toMatchObject({ gold: 100, items: [{ itemId: 'dagger' }] });
    expect(lootOf({ id: 'wolf', category: 'Bestias' }, table)).toBeNull();
  });

  it('junta lo de todos los vencidos', () => {
    expect(rollLoot([goblin, goblin, chief], table, () => 0.49)).toEqual({ gold: 10 + 10 + 100, items: [{ itemId: 'dagger', quantity: 3 }] });
    expect(rollLoot([goblin], table, () => 0.5)).toEqual({ gold: 10, items: [] });
  });

  it('no deja repartir más de lo que hay', () => {
    const loot = { gold: 10, items: [{ itemId: 'dagger', quantity: 1 }] };
    const share = (characterId: string, gold: number, daggers = 0) => ({ characterId, gold, items: daggers ? [{ itemId: 'dagger', quantity: daggers }] : [] });
    expect(shareProblem(loot, [share('a', 5, 1), share('b', 5)])).toBeNull();
    expect(shareProblem(loot, [])).toBeNull();
    expect(shareProblem(loot, [share('a', 6), share('b', 5)])).toContain('10 de oro');
    expect(shareProblem(loot, [share('a', 0, 1), share('b', 0, 1)])).toContain('más objetos');
    expect(shareProblem(loot, [share('a', 1), share('a', 1)])).toContain('dos veces');
  });

  it('lo cuenta con palabras', () => {
    expect(describeSpoils({ gold: 5, items: [{ itemId: 'a', quantity: 2 }, { itemId: 'b', quantity: 1 }] }, (id) => id.toUpperCase())).toBe('5 de oro, 2 × A y B');
  });
});

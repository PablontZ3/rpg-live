import { readFileSync } from 'fs';
import { join } from 'path';
import { itemStatus, itemTarget, needsCombat, usableProblem } from './combat.items';

const load = (file: string): any[] => JSON.parse(readFileSync(join(__dirname, '../../content', file), 'utf-8'));
const statuses = load('status_effects.json');
const statusExists = (id: string) => statuses.some((s) => s.id === id);

describe('consumibles de items.json', () => {
  const usables = load('items.json').filter((i) => i.usable);

  it.each(usables.map((i) => [i.id, i]))('%s tiene un efecto que el motor sabe aplicar', (_id, item: any) => {
    expect(usableProblem(item.usable, statusExists)).toBeNull();
  });

  it('las categorías a las que apuntan existen en enemies.json', () => {
    const categories = new Set(load('enemies.json').map((e) => e.category));
    const targeted = usables.flatMap((i) => i.usable.targetCategories ?? []);
    expect(targeted.filter((c) => !categories.has(c))).toEqual([]);
  });
});

describe('usableProblem', () => {
  it.each([
    [{ effect: 'inventado' }],
    [{ effect: 'heal' }],
    [{ effect: 'apply_status', statusId: 'no_existe' }],
    [{ effect: 'revive', hpPercent: 50 }],
    [{ effect: 'revive', target: 'fallen_ally', hpPercent: 0 }],
    [{ effect: 'damage', value: 10 }],
  ])('detecta %j', (usable) => {
    expect(usableProblem(usable, statusExists)).not.toBeNull();
  });
});

it('sin target, el objeto afecta a quien lo usa y sirve fuera de combate', () => {
  const usable = { effect: 'heal', value: 5 } as const;
  expect(itemTarget(usable)).toBe('self');
  expect(needsCombat(usable)).toBe(false);
  expect(needsCombat({ effect: 'teleport' })).toBe(true);
  expect(needsCombat({ effect: 'damage', value: 5, target: 'enemy' })).toBe(true);
});

it('la duración del objeto manda sobre la del estado', () => {
  expect(itemStatus({ statusId: 'x', duration: 2 }, { defaultDuration: 9 }).duration).toBe(2);
  expect(itemStatus({ statusId: 'x' }, { defaultDuration: 9 }).duration).toBe(9);
});

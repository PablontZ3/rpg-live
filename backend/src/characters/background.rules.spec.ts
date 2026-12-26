import { readFileSync } from 'fs';
import { join } from 'path';
import { CatalogItem } from '../economy/economy.rules';
import { BackgroundDefinition, backgroundProblems, startingKit } from './background.rules';
import { startingInventory } from './inventory.util';

const load = (file: string) => JSON.parse(readFileSync(join(__dirname, '../../content', `${file}.json`), 'utf-8'));

describe('equipo inicial con trasfondo', () => {
  const klass = { startingItems: [{ itemId: 'espada' }, { itemId: 'pocion' }], startingGold: 50 };

  it('añade objetos y oro a los de la clase, y junta los repetidos', () => {
    const kit = startingKit(klass, { id: 't', name: 'T', items: [{ itemId: 'pocion', quantity: 2 }], gold: 10 });
    expect(kit).toEqual({ items: [{ itemId: 'pocion', quantity: 3 }, { itemId: 'espada', quantity: 1 }], gold: 60 });
  });

  it('sustituye solo lo que la clase da', () => {
    const replaceItems = [{ itemId: 'espada', with: 'lanza' }, { itemId: 'arco', with: 'ballesta' }];
    const kit = startingKit(klass, { id: 't', name: 'T', replaceItems });
    expect(kit.items.map((i) => i.itemId)).toEqual(['lanza', 'pocion']);
  });
});

describe('content/backgrounds.json', () => {
  const backgrounds: BackgroundDefinition[] = load('backgrounds');
  const classes: any[] = load('classes');
  const items = new Map<string, CatalogItem>(load('items').map((i: CatalogItem) => [i.id, i]));
  const damageStat = (id: string) => items.get(id)?.equipable?.weaponDamage?.split('+')[1];
  const mainWeapon = (kit: { itemId: string; quantity?: number }[]) =>
    startingInventory(kit, (id) => items.get(id)!).find((i) => i.equippedSlot === 'mainHand')?.itemId;

  it('no tiene errores ni ids repetidos', () => {
    expect(backgrounds.flatMap((b) => backgroundProblems(b, (id) => items.get(id)))).toEqual([]);
    expect(new Set(backgrounds.map((b) => b.id)).size).toBe(backgrounds.length);
  });

  it('con cualquier clase se empieza con un arma puesta que usa el mismo atributo', () => {
    for (const klass of classes) {
      const expected = damageStat(mainWeapon(klass.startingItems)!);
      for (const background of backgrounds) {
        const weapon = mainWeapon(startingKit(klass, background).items);
        expect([klass.id, background.id, weapon && damageStat(weapon)]).toEqual([klass.id, background.id, expected]);
      }
    }
  });

  it('todos dan lo mismo en total: 2 puntos de atributo y un valor parecido en objetos y oro', () => {
    const value = (kit: { items: { itemId: string; quantity?: number }[]; gold: number }) =>
      kit.items.reduce((sum, i) => sum + items.get(i.itemId)!.price! * (i.quantity ?? 1), kit.gold);
    for (const background of backgrounds) {
      const points = Object.values(background.statModifiers ?? {}).reduce((sum, mod) => sum + mod, 0);
      expect([background.id, points]).toEqual([background.id, 2]);
      for (const klass of classes) {
        const extra = value(startingKit(klass, background)) - value({ items: klass.startingItems, gold: klass.startingGold });
        expect([background.id, klass.id, extra, extra >= 50 && extra <= 75]).toEqual([background.id, klass.id, extra, true]);
      }
    }
  });

  it('avisa de lo que está mal escrito', () => {
    const broken: any = {
      id: 'x', name: 'X', statModifiers: { fuerza: 1 }, gold: -5,
      items: [{ itemId: 'nada' }], replaceItems: [{ itemId: 'cloth_robe', with: 'mace' }],
    };
    expect(backgroundProblems(broken, (id) => items.get(id))).toEqual([
      'no existe el atributo "fuerza"',
      'no existe el objeto "nada"',
      '"mace" no va en la misma ranura que "cloth_robe"',
      '`gold` debe ser un entero, sin decimales ni negativos',
    ]);
  });
});

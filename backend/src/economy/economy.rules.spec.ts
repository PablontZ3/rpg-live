import { readFileSync } from 'fs';
import { join } from 'path';
import { startingInventory } from '../characters/inventory.util';
import { CatalogItem, economyProblems, sellPrice, shopStock } from './economy.rules';

const load = (file: string) => JSON.parse(readFileSync(join(__dirname, '../../content', `${file}.json`), 'utf-8'));
const content = () => ({ items: load('items'), shops: load('shops'), recipes: load('recipes'), classes: load('classes') });

describe('precios', () => {
  it('una tienda paga la mitad, salvo que el objeto diga otra cosa', () => {
    expect(sellPrice({ price: 25 })).toBe(12);
    expect(sellPrice({ sellPrice: 50 })).toBe(50);
    expect(sellPrice({ price: 100, sellPrice: 10 })).toBe(10);
  });

  it('nadie compra lo que no tiene precio', () => {
    expect(sellPrice({})).toBeNull();
    expect(sellPrice({ price: 100, sellPrice: 0 })).toBeNull();
  });
});

describe('surtido de una tienda', () => {
  const items = [
    { id: 'daga', name: 'Daga', category: 'Armas', price: 10 },
    { id: 'mandoble', name: 'Mandoble', category: 'Armas', price: 500 },
    { id: 'pocion', name: 'Poción', category: 'Consumibles', price: 25 },
    { id: 'llave', name: 'Llave', category: 'Armas' },
  ] as CatalogItem[];
  const ids = (shop: any) => shopStock({ id: 't', name: 'T', ...shop }, items).map((i) => i.id);

  it('por categoría, con tope de precio y sin lo que no tiene precio', () => {
    expect(ids({ categories: ['Armas'], maxPrice: 100 })).toEqual(['daga']);
  });

  it('los objetos sueltos se saltan el tope', () => {
    expect(ids({ categories: ['Armas'], maxPrice: 100, items: ['mandoble', 'pocion', 'llave'] })).toEqual(['daga', 'mandoble', 'pocion']);
  });
});

describe('equipo inicial', () => {
  const definitions: Record<string, any> = {
    anillo: { equipable: { slot: 'ring1' } },
    mandoble: { equipable: { slot: 'mainHand', handedness: 'two' } },
    escudo: { equipable: { slot: 'offHand' } },
    pocion: {},
  };
  const slots = (...items: any[]) => startingInventory(items, (id) => definitions[id]).map((i) => i.equippedSlot);

  it('ocupa ranuras libres y guarda el resto en la mochila', () => {
    expect(slots({ itemId: 'anillo', quantity: 3 }, { itemId: 'pocion', quantity: 2 })).toEqual(['ring1', 'ring2', null, null]);
  });

  it('un arma a dos manos y un escudo no van juntos, en ningún orden', () => {
    expect(slots({ itemId: 'mandoble' }, { itemId: 'escudo' })).toEqual(['mainHand', null]);
    expect(slots({ itemId: 'escudo' }, { itemId: 'mandoble' })).toEqual(['offHand', null]);
  });
});

describe('contenido de content/', () => {
  it('no tiene errores', () => {
    expect(economyProblems(content())).toEqual([]);
  });

  it('toda clase empieza con un arma puesta', () => {
    const { items, classes } = content();
    for (const klass of classes) {
      const kit = startingInventory(klass.startingItems, (id) => items.find((i: any) => i.id === id));
      expect([klass.id, kit.some((i) => i.equippedSlot === 'mainHand')]).toEqual([klass.id, true]);
    }
  });

  it('todos los materiales sirven para alguna receta y se pueden comprar', () => {
    const { items, shops, recipes } = content();
    for (const { id } of items.filter((i: any) => i.category === 'Materiales')) {
      const used = recipes.some((r: any) => r.ingredients.some((i: any) => i.itemId === id));
      const sold = shops.some((s: any) => shopStock(s, items).some((i) => i.id === id));
      expect([id, used, sold]).toEqual([id, true, true]);
    }
  });

  it('avisa de lo que rompería la economía', () => {
    const { items, classes } = content();
    const problems = economyProblems({
      items: [...items, { id: 'ganga', name: 'Ganga', price: 1, sellPrice: 5 }, { id: 'daga', name: 'Daga', equipable: { onWeaponHit: { statusId: 'poisoned', duration: 2 } } } as any],
      shops: [{ id: 't', name: 'T', items: ['rusty_key', 'nada'], categories: ['Nada'] }],
      recipes: [{ id: 'r', itemId: 'crown_jewel', ingredients: [{ itemId: 'moonstone' }] }],
      classes,
    });
    expect(problems).toEqual([
      expect.stringContaining('"ganga": se vende por más'),
      expect.stringContaining('"daga": `onWeaponHit` debe ser una lista'),
      expect.stringContaining('no existe el objeto "nada"'),
      expect.stringContaining('"rusty_key" no tiene `price`'),
      expect.stringContaining('no hay objetos de la categoría "Nada"'),
      expect.stringContaining('"r": lo fabricado se vende por más'),
    ]);
  });
});

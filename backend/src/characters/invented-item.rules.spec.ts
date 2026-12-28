import { inventItem } from './invented-item.rules';

describe('objeto inventado por el máster', () => {
  const sword: any = { id: 'long_sword', name: 'Espada larga', description: 'Una espada.', price: 60, sellPrice: 25, category: 'Armas', equipable: { slot: 'mainHand', weaponDamage: '1d8+FUE' } };

  it('sin imitar a otro es solo un recuerdo', () => {
    expect(inventItem({ name: 'Un nombre en un papel', description: '' }, null)).toEqual({ name: 'Un nombre en un papel' });
  });

  it('copia los efectos del que imita, pero no sus textos ni sus precios', () => {
    expect(inventItem({ name: 'La hoja de Casilda', description: 'Mellada.' }, sword)).toEqual({ name: 'La hoja de Casilda', description: 'Mellada.', category: 'Armas', equipable: sword.equipable });
    expect(inventItem({ name: 'La hoja de Casilda', sellPrice: 200 }, sword).sellPrice).toBe(200);
  });
});

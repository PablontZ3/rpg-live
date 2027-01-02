import { fitsSlot, rescaleVital, resolveEquippedEffects } from './equipment.util';

const base = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, spd: 10 };
const item = (equippedSlot: string | null, definition: any) => ({ id: 'i', itemId: null, definition, equippedSlot });
const shield = { name: 'Escudo', equipable: { slot: 'offHand', armorBonus: 5 }, statModifiers: { con: 1 } };
const sword = { name: 'Espada', equipable: { slot: 'mainHand', weaponDamage: '1d8+FUE' } };

describe('resolveEquippedEffects', () => {
  it('suma la armadura de cualquier ranura, también escudos y accesorios', () => {
    const cloak = { name: 'Capa', equipable: { slot: 'accessory1', armorBonus: 3 } };
    const scales = { name: 'Escamas', equipable: { slot: 'armor', armorBonus: 14, equipmentBonus: 5 } };
    const effects = resolveEquippedEffects(base, [item('offHand', shield), item('accessory1', cloak), item('armor', scales), item('mainHand', sword)], {} as any);
    expect(effects).toMatchObject({ armorBonus: 22, equipmentBonus: 5, weaponDamage: '1d8+FUE' });
    expect(effects.stats.con).toBe(11);
  });

  it('ignora lo que va en la mochila', () => {
    const effects = resolveEquippedEffects(base, [item(null, shield), item(null, sword)], {} as any);
    expect(effects).toMatchObject({ stats: base, armorBonus: 0, equipmentBonus: 0, weaponRange: 1, lifeSteal: 0, regeneration: 0, onWeaponHit: [] });
  });
});

describe('lo que deja el arma al golpear', () => {
  const poison = { statusId: 'poisoned', duration: 2 };
  const dagger: any = { name: 'Daga', equipable: { slot: 'mainHand', weaponDamage: '1d6+DES', onWeaponHit: [poison] } };
  it('cuenta en la mano principal, y no en la otra', () => {
    expect(resolveEquippedEffects(base, [item('mainHand', dagger)], {} as any).onWeaponHit).toEqual([poison]);
    expect(resolveEquippedEffects(base, [item('offHand', dagger)], {} as any).onWeaponHit).toEqual([]);
  });
});

describe('fitsSlot', () => {
  const ring: any = { name: 'Anillo', equipable: { slot: 'ring1' } };
  it('un escudo no es un casco', () => {
    expect(fitsSlot(shield as any, 'helmet')).toBe(false);
    expect(fitsSlot(shield as any, 'offHand')).toBe(true);
  });
  it('un anillo va en cualquiera de las dos ranuras de anillo, y solo ahí', () => {
    expect(fitsSlot(ring, 'ring2')).toBe(true);
    expect(fitsSlot(ring, 'ring3')).toBe(false);
    expect(fitsSlot(ring, 'accessory1')).toBe(false);
  });
});

describe('vida al cambiar de equipo', () => {
  it('quitarse algo y volver a ponérselo no cura ni quita', () => {
    for (let hp = 0; hp <= 276; hp++) {
      const once = rescaleVital(rescaleVital(hp, 276, 216), 216, 276);
      expect(Math.abs(once - hp)).toBeLessThanOrEqual(1);
      expect(rescaleVital(rescaleVital(once, 276, 216), 216, 276)).toBe(once); // repetirlo no suma
    }
  });
  it('quien estaba al máximo sigue al máximo; quien no, no llega', () => {
    expect(rescaleVital(276, 276, 216)).toBe(216);
    expect(rescaleVital(275, 276, 10)).toBe(9);
  });
  it('ni levanta ni tumba', () => {
    expect(rescaleVital(0, 50, 80)).toBe(0);
    expect(rescaleVital(1, 200, 20)).toBe(1);
  });
});

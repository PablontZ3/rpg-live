import { npcVitals } from './npc.rules';

describe('vida de un NPC', () => {
  it('al crearlo, su máximo es la vida que se le pone', () => {
    expect(npcVitals({ currentHp: 45 })).toEqual({ currentHp: 45, maxHp: 45 });
    expect(npcVitals({})).toEqual({ currentHp: null, maxHp: null });
  });

  it('bajarle la vida no baja el máximo, y subirla por encima lo sube', () => {
    expect(npcVitals({ currentHp: 10 }, { currentHp: 45, maxHp: 45 })).toEqual({ currentHp: 10, maxHp: 45 });
    expect(npcVitals({ currentHp: 60 }, { currentHp: 45, maxHp: 45 })).toEqual({ currentHp: 60, maxHp: 60 });
  });

  it('si no se toca la vida, se queda como estaba', () => {
    expect(npcVitals({}, { currentHp: 0, maxHp: 45 })).toEqual({ currentHp: 0, maxHp: 45 });
  });

  it('quitarle la vida lo saca de los combates, y no puede tener más que su máximo', () => {
    expect(npcVitals({ currentHp: null }, { currentHp: 45, maxHp: 45 })).toEqual({ currentHp: null, maxHp: null });
    expect(() => npcVitals({ currentHp: 50, maxHp: 45 })).toThrow('no puede pasar');
  });
});

import { diceText, publicCheck, rollCheck } from './check.rules';

const stats = { str: 14, dex: 8, con: 10, int: 10, wis: 10, cha: 10, spd: 10 };

describe('tirada contra una dificultad', () => {
  it('suma el modificador del atributo pedido y se supera al igualar', () => {
    const ten = () => 0.45; // un 10
    expect(rollCheck(stats, 'str', 12, null, ten)).toEqual({ die: 10, otherDie: null, edge: null, modifier: 2, success: true });
    expect(rollCheck(stats, 'str', 13, null, ten).success).toBe(false);
    expect(rollCheck(stats, 'dex', 10, null, ten)).toMatchObject({ die: 10, modifier: -1, success: false });
  });

  it('con ventaja cuenta el mejor de dos dados y con desventaja, el peor', () => {
    const dice = (...values: number[]) => () => values.shift()!;
    const good = rollCheck(stats, 'con', 15, 'advantage', dice(0.25, 0.8)); // un 6 y un 17
    expect(good).toMatchObject({ die: 17, otherDie: 6, success: true });
    expect(diceText(good)).toBe('17 (de 17 y 6, con ventaja)');
    expect(rollCheck(stats, 'con', 15, 'disadvantage', dice(0.8, 0.25))).toMatchObject({ die: 6, otherDie: 17, success: false });
  });

  it('esconde la dificultad solo si el máster lo pide', () => {
    expect(publicCheck({ hidden: true, difficulty: 15 }).difficulty).toBeNull();
    expect(publicCheck({ hidden: false, difficulty: 15 }).difficulty).toBe(15);
  });
});

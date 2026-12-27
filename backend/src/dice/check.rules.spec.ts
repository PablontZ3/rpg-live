import { publicCheck, rollCheck } from './check.rules';

const stats = { str: 14, dex: 8, con: 10, int: 10, wis: 10, cha: 10, spd: 10 };

describe('tirada contra una dificultad', () => {
  it('suma el modificador del atributo pedido y se supera al igualar', () => {
    const ten = () => 0.45; // un 10
    expect(rollCheck(stats, 'str', 12, ten)).toEqual({ die: 10, modifier: 2, success: true });
    expect(rollCheck(stats, 'str', 13, ten).success).toBe(false);
    expect(rollCheck(stats, 'dex', 10, ten)).toEqual({ die: 10, modifier: -1, success: false });
  });

  it('esconde la dificultad solo si el máster lo pide', () => {
    expect(publicCheck({ hidden: true, difficulty: 15 }).difficulty).toBeNull();
    expect(publicCheck({ hidden: false, difficulty: 15 }).difficulty).toBe(15);
  });
});

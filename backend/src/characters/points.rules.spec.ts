import { CoreStats } from '../combat/combat.formulas';
import { NO_LEVEL, guessStatOrder, levelsOfNextPoints, missingSkillPoints, pointsGivenBy } from './points.rules';

describe('pointsGivenBy', () => {
  it('dos de atributo por nivel y uno de habilidad en los pares', () => {
    expect([1, 2, 3, 4].map((l) => pointsGivenBy('ATTRIBUTE', l))).toEqual([0, 2, 2, 2]);
    expect([1, 2, 3, 4].map((l) => pointsGivenBy('SKILL', l))).toEqual([0, 1, 0, 1]);
  });
});

describe('levelsOfNextPoints', () => {
  it('quien sube del 1 al 5 de golpe gasta primero los del 2, luego los del 3...', () => {
    expect(levelsOfNextPoints('ATTRIBUTE', [], 5, 8)).toEqual([2, 2, 3, 3, 4, 4, 5, 5]);
    expect(levelsOfNextPoints('SKILL', [], 5, 2)).toEqual([2, 4]);
  });

  it('sigue por donde iba, también con un nivel a medias', () => {
    expect(levelsOfNextPoints('ATTRIBUTE', [2, 2, 3], 5, 2)).toEqual([3, 4]);
  });

  it('un punto que no da ningún nivel no se atribuye a ninguno', () => {
    expect(levelsOfNextPoints('ATTRIBUTE', [2, 2], 2, 1)).toEqual([NO_LEVEL]);
  });
});

describe('guessStatOrder', () => {
  const starting: CoreStats = { str: 10, dex: 10, con: 10, int: 14, wis: 10, cha: 10, spd: 10 };

  it('devuelve cada punto puesto, y deja para el final los del atributo con más', () => {
    const order = guessStatOrder({ ...starting, int: 18, con: 12 }, starting);
    expect(order.slice(-2)).toEqual(['int', 'int']);
    expect(order.filter((s) => s === 'int')).toHaveLength(4);
    expect(order.filter((s) => s === 'con')).toHaveLength(2);
  });

  it('un atributo por debajo del inicial no cuenta', () => {
    expect(guessStatOrder({ ...starting, str: 8 }, starting)).toEqual([]);
  });
});

describe('missingSkillPoints', () => {
  it('devuelve el punto que se cobró dos veces', () => {
    expect(missingSkillPoints(8, 3, 0)).toBe(1);
    expect(missingSkillPoints(8, 9, -6)).toBe(1); // bajó de nivel debiendo puntos
  });
  it('no toca a quien tiene los suyos o más', () => {
    expect(missingSkillPoints(8, 3, 1)).toBe(0);
    expect(missingSkillPoints(8, 9, 0)).toBe(0);
  });
});

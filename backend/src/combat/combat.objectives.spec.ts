import { Objective, describeAttempt, isWithinReach, objectiveProblem } from './combat.objectives';

const bell: Objective = { id: 'o', name: 'Golpear el badajo', stat: 'str', difficulty: 12, needed: 3, done: 1, posX: 5, posY: 5 };

describe('objetivos de combate', () => {
  it('comprueba lo que pide el máster', () => {
    expect(objectiveProblem({ needed: 1 })).toBeNull();
    expect(objectiveProblem(bell)).toBeNull();
    expect(objectiveProblem({ needed: 0 })).toContain('veces');
    expect(objectiveProblem({ needed: 1, stat: 'suerte', difficulty: 10 })).toContain('atributo');
    expect(objectiveProblem({ needed: 1, stat: 'str' })).toContain('dificultad');
    expect(objectiveProblem({ needed: 1, posX: 3 })).toContain('casilla');
    expect(objectiveProblem({ needed: 1, posX: 10, posY: 0 })).toContain('casilla');
  });

  it('hay que estar encima o al lado de su casilla, si la tiene', () => {
    expect(isWithinReach(bell, { posX: 5, posY: 5 })).toBe(true);
    expect(isWithinReach(bell, { posX: 4, posY: 5 })).toBe(true);
    expect(isWithinReach(bell, { posX: 4, posY: 4 })).toBe(false);
    expect(isWithinReach({ posX: null, posY: null }, { posX: 0, posY: 0 })).toBe(true);
  });

  it('cuenta la tirada y cómo va', () => {
    expect(describeAttempt('Ana', bell, { die: 14, otherDie: null, edge: null, modifier: -1, success: true })).toBe('Ana intenta «Golpear el badajo»: 14 − 1 (FUE) = 13 contra 12, lo consigue (1 de 3).');
    expect(describeAttempt('Ana', { ...bell, needed: 1 }, null)).toBe('Ana: «Golpear el badajo». ¡Objetivo cumplido!');
  });
});

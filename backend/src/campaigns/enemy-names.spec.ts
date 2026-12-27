import { isNumbered, nextEnemyName } from './enemy-names';

describe('nombres de los enemigos', () => {
  it('numera los repetidos desde el 2', () => {
    expect(nextEnemyName([], 'Goblin')).toBe('Goblin');
    expect(nextEnemyName(['Goblin'], 'Goblin')).toBe('Goblin 2');
    expect(nextEnemyName(['Goblin', 'Goblin 4'], 'Goblin')).toBe('Goblin 5');
  });

  it('no confunde un nombre con otro que empieza igual', () => {
    expect(nextEnemyName(['Goblin chamán', 'Goblin tuerto 3'], 'Goblin')).toBe('Goblin');
  });

  it('distingue el nombre del catálogo del que pone el máster', () => {
    expect(isNumbered('Goblin 3', 'Goblin')).toBe(true);
    expect(isNumbered('Grunk el Tuerto', 'Goblin')).toBe(false);
  });
});

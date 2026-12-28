import { readProgress } from './adventure.rules';

const adventures = [{ id: 'mill', scenes: [{}, {}, {}] }];

describe('progreso de una aventura', () => {
  it('guarda lo que se conoce y descarta lo demás', () => {
    const progress = {
      adventureId: 'mill', rev: 4, scene: 2, done: ['0:text', '2:encounter'], since: '2026-12-28T10:00:00.000Z', questId: 'q',
      placed: { scene: 2, enemyInstanceIds: ['e1'], combatId: 'c1' },
      results: { 0: { choice: 'Entrar' }, 1: { check: false }, 2: { combat: 'victory', defeats: 1 } },
    };
    expect(readProgress(progress, adventures)).toEqual(progress);
    expect(readProgress({ ...progress, extra: 1, results: { ...progress.results, 9: { choice: 'no existe' }, 0: { choice: 'Entrar', otro: true } } }, adventures)).toEqual(progress);
  });

  it('una aventura que no existe no se guarda, y una escena imposible vuelve al principio', () => {
    expect(readProgress({ adventureId: 'otra', scene: 0 }, adventures)).toBeNull();
    expect(readProgress(null, adventures)).toBeNull();
    expect(readProgress({ adventureId: 'mill', scene: 7, done: 'x', placed: { scene: -1 }, results: [] }, adventures))
      .toEqual({ adventureId: 'mill', rev: 1, scene: 0, done: [], since: '', results: {} });
  });
});

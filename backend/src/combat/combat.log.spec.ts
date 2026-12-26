import { hasSomethingToTell, rewardSummary, trimAction } from './combat.log';

describe('combat.log', () => {
  it('de cada combatiente guarda quién es, no su ficha', () => {
    const actor = { participantId: 'p1', name: 'Kael', hp: 20, stats: {} };
    expect(trimAction({ actor, target: actor, skill: { id: 's', name: 'Tajo', cost: 3 } as any, damage: 4 })).toEqual({
      actor: { participantId: 'p1', name: 'Kael' }, target: { participantId: 'p1', name: 'Kael' }, skill: { id: 's', name: 'Tajo' }, damage: 4,
    });
  });

  it('no guarda lo que no cuenta nada', () => {
    expect(hasSomethingToTell({ turnLog: [], statusLog: [] })).toBe(false);
    expect(hasSomethingToTell({ statusLog: [{}] })).toBe(true);
  });

  it('dice quién recibe la experiencia y quién no, por estar sin conexión', () => {
    expect(rewardSummary(10, ['Kael', 'Mira'], ['Pip'])).toBe('10 de experiencia para Kael y Mira (cada uno). Pip no recibe experiencia por estar sin conexión.');
    expect(rewardSummary(10, ['Kael'], [])).toBe('10 de experiencia para Kael.');
    expect(rewardSummary(0, [], ['Pip'])).toBe('');
  });
});

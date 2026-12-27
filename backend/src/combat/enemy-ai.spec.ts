import { EnemyTargetCandidate, resolveEnemyBehavior, skillChanceFor } from './enemy-ai';

const foe = (participantId: string, data: Partial<EnemyTargetCandidate> = {}): EnemyTargetCandidate => ({
  participantId, currentHp: 50, distance: 3, armor: 14, packmates: 0, distanceToWard: 5, ...data,
});

describe('a quién ataca cada comportamiento', () => {
  const weak = foe('débil', { currentHp: 5 });
  const cases: [string, EnemyTargetCandidate][] = [
    ['aggressive_weakest', weak],
    ['spellcaster', weak],
    ['tank', foe('pegado', { distance: 1 })],
    ['berserker', foe('pegado', { distance: 1 })],
    ['boss', foe('fuerte', { currentHp: 200 })],
    ['pack', foe('rodeado', { packmates: 2 })],
    ['assassin', foe('sin armadura', { armor: 10 })],
    ['guardian', foe('junto al herido', { distanceToWard: 1 })],
  ];

  it.each(cases)('%s', (behavior, chosen) => {
    const others = [foe('a'), ...(chosen === weak ? [] : [weak]), foe('b')];
    expect(resolveEnemyBehavior(behavior)([...others, chosen])).toBe(chosen.participantId);
  });

  it('a igualdad, al que menos vida tiene', () => {
    expect(resolveEnemyBehavior('pack')([foe('a'), weak])).toBe('débil');
  });

  it('el imprevisible siempre elige a alguien', () => {
    expect(['a', 'b']).toContain(resolveEnemyBehavior('erratic')([foe('a'), foe('b')]));
  });

  it('un furioso usa más habilidades cuanto más herido está', () => {
    expect(skillChanceFor('berserker', 0.35, 1)).toBe(0.35);
    expect(skillChanceFor('berserker', 0.35, 0.2)).toBeCloseTo(0.75);
    expect(skillChanceFor('tank', 0.35, 0.2)).toBe(0.35);
  });
});

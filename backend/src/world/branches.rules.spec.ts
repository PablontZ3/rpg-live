import { BranchDeed, SAME_SESSION_MS, clashesBetween, decisionsOf, nextMerge, resume, unknownTo, withConsequences, worldScope } from './branches.rules';

const outcomes = [{ id: 'dies', leaves: 'dead', dethrones: true }, { id: 'saved', leaves: 'safe' }, { id: 'returns', leaves: 'safe' }, { id: 'rises', leaves: 'up' }];
const at = (minutes: number) => new Date(Date.UTC(2026, 11, 31, 10, minutes));
let n = 0;
const deed = (subjectId: string, outcomeId: string, branches: string[], rulesId: string | null = null): BranchDeed => ({ id: `d${n++}`, campaignId: 'x', subjectId, subjectName: subjectId, outcomeId, rulesId, branches, createdAt: at(0) });

describe('las ramas del mundo', () => {
  it('chocan por a quién le ha pasado algo distinto en cada una, no por lo que solo pasó en una', () => {
    const deeds = [deed('rey', 'saved', ['b']), deed('rey', 'dies', ['main']), deed('ciudad', 'saved', ['main']), deed('puente', 'dies', ['main', 'b'])];
    expect(clashesBetween(deeds, 'b', 'main', outcomes).map((c) => c.subjectName)).toEqual(['rey']);
    // Cuenta lo último: volvió, y vivo está en las dos
    expect(clashesBetween([deed('rey', 'returns', ['main']), ...deeds], 'b', 'main', outcomes)).toEqual([]);
  });

  it('dos reyes del mismo sitio chocan; con el trono vacío en una, no', () => {
    const deeds = [deed('marta', 'rises', ['main'], 'castrania'), deed('tomas', 'rises', ['b'], 'castrania')];
    expect(clashesBetween(deeds, 'b', 'main', outcomes)).toMatchObject([{ territoryId: 'castrania', subjectName: 'tomas' }]);
    expect(clashesBetween([deed('tomas', 'dies', ['b']), ...deeds], 'b', 'main', outcomes)).toEqual([]);
  });

  it('lo que se decidió en una rama se compara con todas las demás, sin repetir lo que pasó igual', () => {
    const deeds = [deed('rey', 'saved', ['b']), deed('rey', 'dies', ['main', 'c']), deed('marta', 'rises', ['c'], 'castrania'), deed('tomas', 'rises', ['main'], 'castrania')];
    const told = (id: string) => decisionsOf(deeds, id, ['main', 'b', 'c'], outcomes).map((d) => [d.subjectName, d.territoryId, d.others.map((o) => [o.deed.outcomeId, ...o.branches])]);
    expect(told('b')).toEqual([['rey', null, [['dies', 'main', 'c']]]]);
    expect(told('c')).toEqual([['marta', 'castrania', [['rises', 'main']]], ['rey', null, [['saved', 'b']]]]);
  });

  it('une la más nueva a la más vieja con la que encaja', () => {
    const deeds = [deed('rey', 'saved', ['c']), deed('rey', 'saved', ['b']), deed('rey', 'dies', ['main'])];
    expect(nextMerge(deeds, ['main', 'b', 'c'], outcomes)).toEqual({ from: 'c', into: 'b' });
    expect(nextMerge(deeds, ['main', 'b'], outcomes)).toBeNull();
  });

  it('solo es desconocido lo de otros desde que se está jugando, y si no se ha contado', () => {
    const line = [{ id: '3', campaignId: 'otra', createdAt: at(30) }, { id: '2', campaignId: 'otra', createdAt: at(20) }, { id: '1', campaignId: 'otra', createdAt: at(5) }];
    const ids = (playingSince: Date | null, told: string[] = [], campaignId = 'yo') => unknownTo(line, { campaignId, playingSince, told: new Set(told) }).map((d) => d.id);
    expect(ids(at(10))).toEqual(['3', '2']);
    expect(ids(null)).toEqual([]); // en pausa
    expect(ids(at(10), ['3'])).toEqual([]);
    expect(ids(at(10), [], 'otra')).toEqual([]);
  });

  it('un corte corto sigue la sesión; una ausencia larga empieza otra', () => {
    const later = new Date(at(0).getTime() + SAME_SESSION_MS + 1);
    expect(resume({ playingSince: null, awaySince: at(3), masterLeftAt: null }, at(9))).toEqual({ playingSince: at(9), awaySince: at(3), masterLeftAt: null });
    expect(resume({ playingSince: at(0), awaySince: null, masterLeftAt: at(5) }, at(9))).toEqual({ playingSince: at(0), awaySince: null, masterLeftAt: null });
    expect(resume({ playingSince: at(0), awaySince: null, masterLeftAt: at(0) }, later)).toEqual({ playingSince: later, awaySince: at(0), masterLeftAt: null });
  });

  it('cada campaña ve lo de su rama, o solo lo suyo', () => {
    expect(worldScope({ id: 'a', sharedWorld: true, branchId: 'b' })).toEqual({ shared: true, branches: { has: 'b' } });
    expect(worldScope({ id: 'a', sharedWorld: false, branchId: 'main' })).toEqual({ shared: false, campaignId: 'a' });
  });

  it('al dejar fuera una hazaña, deja fuera también lo que esa partida hizo después', () => {
    const at2 = (id: string, campaignId: string, minutes: number) => ({ id, campaignId, createdAt: at(minutes) });
    const line = [at2('aldea', 'otra', 5), at2('corona', 'ellos', 4), at2('muerte', 'ellos', 3), at2('antes', 'ellos', 2)];
    const leftOut = (told: string[] = []) => withConsequences(line, ['muerte'], { campaignId: 'yo', playingSince: at(0), told: new Set(told) });
    expect(leftOut()).toEqual(['corona', 'muerte']);
    expect(leftOut(['corona'])).toEqual(['muerte']); // ya se lo habían contado
  });
});

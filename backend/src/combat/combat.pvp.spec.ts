import { manhattan, placeTeams } from './combat.grid';
import { PvpSetup, assignTeams, pvpProblem, pvpSummary } from './combat.pvp';
import { combatOutcome, isFoe, sameSide } from './combat.sides';

const setup = (changes: Partial<PvpSetup> = {}): PvpSetup => ({ mode: 'ffa', lethal: false, xpPrize: 0, allowItems: true, ...changes });
const fighter = (team: number, currentHp: number) => ({ character: { currentHp }, team });

describe('combate entre jugadores', () => {
  it('pide dos jugadores y, por equipos, dos equipos', () => {
    expect(pvpProblem(setup(), ['ana'])).toContain('dos jugadores');
    expect(pvpProblem(setup(), ['ana', 'leo'])).toBeNull();
    expect(pvpProblem(setup({ mode: 'teams', teams: { ana: 1 } }), ['ana', 'leo'])).toContain('Falta asignar');
    expect(pvpProblem(setup({ mode: 'teams', teams: { ana: 1, leo: 1 } }), ['ana', 'leo'])).toContain('dos equipos');
    expect(pvpProblem(setup({ mode: 'teams', teams: { ana: 1, leo: 2 } }), ['ana', 'leo'])).toBeNull();
  });

  it('rechaza reglas mal formadas', () => {
    expect(pvpProblem(setup({ xpPrize: -5 }), ['ana', 'leo'])).toContain('premio');
    expect(pvpProblem(setup({ xpPrize: 1.5 }), ['ana', 'leo'])).toContain('premio');
    expect(pvpProblem(setup({ mode: 'otro' as any }), ['ana', 'leo'])).not.toBeNull();
  });

  it('todos contra todos, cada uno es su equipo', () => {
    expect(assignTeams(setup(), ['ana', 'leo', 'eva'])).toEqual({ ana: 1, leo: 2, eva: 3 });
  });

  it('solo se está con los del mismo equipo', () => {
    const side = (participantId: string, team: number | null, isParty = true) => ({ participantId, isParty, team, traits: { turnsAgainstAllies: false } });
    expect(sameSide(side('a', 1), side('b', 1))).toBe(true);
    expect(isFoe(side('a', 1), side('b', 2))).toBe(true);
    expect(sameSide(side('a', null), side('b', null))).toBe(true);
    expect(isFoe(side('a', null), side('goblin', null, false))).toBe(true);
  });

  it('acaba cuando queda un equipo en pie, o ninguno', () => {
    expect(combatOutcome([fighter(1, 5), fighter(2, 3)])).toBeNull();
    expect(combatOutcome([fighter(1, 5), fighter(1, 0), fighter(2, 0)])).toBe('pvp');
    expect(combatOutcome([fighter(1, 0), fighter(2, 0)])).toBe('pvp');
  });

  it('una criatura invocada no mantiene en pie a su equipo', () => {
    expect(combatOutcome([fighter(1, 0), { enemy: { currentHp: 9 }, isAlly: true, team: 1 }, fighter(2, 4)])).toBe('pvp');
  });

  it('cuenta quién gana y qué pasa con la vida', () => {
    expect(pvpSummary(setup(), { team: 2, names: ['Leo'] }, ['Leo'], [])).toBe('Gana Leo. Todos recuperan la vida y el recurso que tenían al empezar.');
    expect(pvpSummary(setup({ mode: 'teams', lethal: true, xpPrize: 50 }), { team: 1, names: ['Ana', 'Eva'] }, ['Ana', 'Eva'], []))
      .toBe('Gana el equipo 1: Ana y Eva. 50 de experiencia para Ana y Eva (cada uno). Era a muerte: nadie recupera la vida perdida.');
    expect(pvpSummary(setup({ xpPrize: 50 }), null, [], [])).toContain('empate');
  });

  it('separa a los equipos y junta a cada uno, sin pisarse', () => {
    const cells = placeTeams([['a1', 'a2', 'a3'], ['b1', 'b2', 'b3']], { a1: { x: 4, y: 4 } });
    expect(cells.a1).toEqual({ x: 4, y: 4 });
    expect(new Set(Object.values(cells).map((c) => `${c.x},${c.y}`)).size).toBe(6);
    expect(manhattan(cells.a2, cells.a3)).toBeLessThan(manhattan(cells.a2, cells.b1));
    const many = placeTeams(Array.from({ length: 20 }, (_, i) => [`p${i}`]), {});
    expect(new Set(Object.values(many).map((c) => `${c.x},${c.y}`)).size).toBe(20);
  });
});

import { CombatTurnService } from './combat-turn.service';

const hero = (id: string, currentHp = 10) => ({ id, characterId: id, character: { id, name: id, ownerId: id, currentHp, isAlive: currentHp > 0, statusEffects: [] }, isAlly: false, summonTurnsLeft: null, usedMainAction: false });
const goblin = (usedMainAction = false, currentHp = 5) => ({ id: 'goblin', enemyId: 'goblin', enemy: { id: 'goblin', enemyId: 'goblin', displayName: 'Goblin', currentHp, isAlive: currentHp > 0, statusEffects: [] }, isAlly: false, summonTurnsLeft: null, usedMainAction });
const guard = () => ({ id: 'guard', npcId: 'guard', npc: { id: 'guard', name: 'Garrick', controlledByMaster: true, currentHp: 10, statusEffects: [] }, maxHp: 10, isAlly: true, summonTurnsLeft: null, usedMainAction: false });

function build(participants: any[], { turnStarted = true, away = [] as string[], flapping = [] as string[] } = {}) {
  const combat = { id: 'combat', campaignId: 'c', status: 'ACTIVE', round: 1, turnIndex: 0, turnStarted, participants };
  const prisma = {
    campaign: { findUniqueOrThrow: jest.fn().mockResolvedValue({ code: 'SALA', masterId: 'master' }) },
    combat: { findUnique: jest.fn(async () => ({ ...combat })), update: jest.fn(async ({ data }) => Object.assign(combat, data)) },
    combatParticipant: { update: jest.fn(async ({ where, data }) => Object.assign(participants.find((p) => p.id === where.id), data)), updateMany: jest.fn() },
    enemyInstance: { update: jest.fn(async ({ where, data }) => Object.assign(participants.find((p) => p.enemyId === where.id).enemy, data)) },
  };
  const lifecycle = { getCombatState: jest.fn(async () => ({ ...combat })), checkAndFinishCombat: jest.fn().mockResolvedValue(null) };
  const statusEffects = {
    processTurnStart: jest.fn(async (_owner, { hp }) => ({ ticks: [], hpAfter: hp, skipTurn: false, blocksMainAction: false })),
    expire: jest.fn(),
  };
  const ai = { resolveEnemyTurn: jest.fn().mockResolvedValue({ actorName: 'Goblin' }), resolveNpcTurn: jest.fn().mockResolvedValue({ actorName: 'Garrick' }) };
  const content = { findById: () => ({ hp: 5, speed: 10 }) };
  const characters = { equippedEffects: () => ({ stats: { spd: 10 }, regeneration: 0 }), maxVitals: () => ({ hp: 10, mp: 10 }) };
  const isPresent = (_code: string, userId: string) => !away.includes(userId);
  const rooms = { isPresent, keepsTurn: (code: string, userId: string) => isPresent(code, userId) && !flapping.includes(userId) };
  const service = new CombatTurnService(prisma as any, lifecycle as any, statusEffects as any, ai as any, content as any, characters as any, rooms as any);
  return { service, combat, lifecycle, statusEffects, ai };
}

describe('retomar un combate que se quedó a medias', () => {
  it('al acabar, las criaturas invocadas que se borran llegan aparte', async () => {
    const minion = { ...goblin(true), summonTurnsLeft: 1 };
    const { service, combat, lifecycle } = build([minion, hero('Ana')]);
    lifecycle.checkAndFinishCombat.mockResolvedValue('victory');
    const finished = () => lifecycle.checkAndFinishCombat.mock.calls.length > 0;
    lifecycle.getCombatState.mockImplementation(async () => ({ ...combat, participants: combat.participants.filter((p) => p !== minion || !finished()) }));
    const state: any = await service.passBlockedTurn('combat');
    expect(state.gone.map((p: any) => p.id)).toEqual(['goblin']);
  });

  it('el enemigo que no llegó a actuar actúa, sin aplicarle otra vez sus estados', async () => {
    const { service, combat, ai, statusEffects } = build([goblin(), hero('Ana')]);
    await service.passBlockedTurn('combat');
    expect(ai.resolveEnemyTurn).toHaveBeenCalledTimes(1);
    expect(statusEffects.processTurnStart).toHaveBeenCalledTimes(1); // solo el de Ana, que empieza ahora
    expect(combat).toMatchObject({ turnIndex: 1, turnStarted: true });
  });

  it('el que ya había atacado no ataca dos veces', async () => {
    const { service, combat, ai } = build([goblin(true), hero('Ana')]);
    await service.passBlockedTurn('combat');
    expect(ai.resolveEnemyTurn).not.toHaveBeenCalled();
    expect(combat.turnIndex).toBe(1);
  });

  it('un turno de jugador sin empezar se empieza', async () => {
    const { service, combat, statusEffects } = build([hero('Ana'), goblin()], { turnStarted: false });
    await service.passBlockedTurn('combat');
    expect(statusEffects.processTurnStart).toHaveBeenCalledTimes(1);
    expect(combat).toMatchObject({ turnIndex: 0, turnStarted: true });
  });

  it('si ya estaba ganado, se cierra', async () => {
    const { service, lifecycle } = build([hero('Ana'), goblin(false, 0)]);
    lifecycle.checkAndFinishCombat.mockResolvedValue('victory');
    await expect(service.passBlockedTurn('combat')).resolves.toMatchObject({ combatEnded: 'victory' });
  });

  it('si se va la última criatura de los enemigos, el combate acaba en vez de quedarse esperando', async () => {
    const minion = { ...goblin(true), summonTurnsLeft: 1 };
    const { service, lifecycle } = build([minion, hero('Ana')]);
    lifecycle.checkAndFinishCombat.mockResolvedValue('victory');
    await expect(service.passBlockedTurn('combat')).resolves.toMatchObject({ combatEnded: 'victory' });
  });

  it('el turno normal de quien está delante no se toca', async () => {
    const { service } = build([hero('Ana'), goblin()]);
    await expect(service.passBlockedTurn('combat')).resolves.toBeNull();
  });
});

describe('quien se corta una y otra vez', () => {
  it('pierde el turno si otro espera, aunque aún cuente como presente', async () => {
    const { service, combat } = build([hero('Ana'), hero('Leo'), goblin()], { flapping: ['Ana'] });
    const state = await service.passBlockedTurn('combat');
    expect(combat.turnIndex).toBe(1);
    expect(state?.statusLog[0]).toMatchObject({ text: 'Ana no tiene conexión: pasa su turno.' });
  });

  it('sin nadie más que espere, se le espera', async () => {
    const { service } = build([hero('Ana'), goblin()], { flapping: ['Ana'] });
    await expect(service.passBlockedTurn('combat')).resolves.toBeNull();
  });
});

describe('un paso por turno, para enseñarlos de uno en uno', () => {
  it('cada paso dice de quién es, en qué ronda y cómo queda el mapa, y solo si hay algo que contar', async () => {
    const second = { ...goblin(), id: 'goblin2' };
    const { service, ai } = build([hero('Ana'), goblin(), second, hero('Caído', 0)]);
    const ana = (hp: number) => ({ board: expect.objectContaining({ Ana: expect.objectContaining({ hp }) }) });
    ai.resolveEnemyTurn.mockResolvedValueOnce({ actorName: 'Goblin', text: 'pega' }).mockResolvedValueOnce(null);
    const { steps, turnLog } = await service.endTurn('combat');
    expect(turnLog[0]).toMatchObject({ round: 1, order: 0 });
    expect(steps[0]).toMatchObject({ participantId: 'goblin', round: 1, upTo: 1, ...ana(10) });
    expect(steps.map((s) => s.participantId)).not.toContain('goblin2'); // no hizo nada
  });
});

describe('NPC del máster', () => {
  it('se espera al máster mientras esté', async () => {
    const { service, ai } = build([guard(), hero('Ana'), goblin()]);
    await expect(service.passBlockedTurn('combat')).resolves.toBeNull();
    expect(ai.resolveNpcTurn).not.toHaveBeenCalled();
  });

  it('actúa solo si el máster se ha ido y hay un jugador esperando', async () => {
    const { service, combat, ai } = build([guard(), hero('Ana'), goblin()], { away: ['master'] });
    await service.passBlockedTurn('combat');
    expect(ai.resolveNpcTurn).toHaveBeenCalledTimes(1);
    expect(combat.turnIndex).toBe(1);
  });

  it('sin nadie delante, no pasa nada', async () => {
    const { service, ai } = build([guard(), hero('Ana'), goblin()], { away: ['master', 'Ana'] });
    await expect(service.passBlockedTurn('combat')).resolves.toBeNull();
    expect(ai.resolveNpcTurn).not.toHaveBeenCalled();
  });
});

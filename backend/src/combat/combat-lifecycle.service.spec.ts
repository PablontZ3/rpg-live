import { CombatLifecycleService } from './combat-lifecycle.service';

function build({ active = 0, busy = null as string | null, closed = 1, hp = 5 } = {}) {
  const prisma = {
    character: { findMany: jest.fn().mockResolvedValue([{ id: 'ana', name: 'Ana', currentHp: hp }]) },
    enemyInstance: { findMany: jest.fn().mockResolvedValue([{ id: 'goblin', currentHp: 5 }]) },
    npcInstance: { findMany: jest.fn().mockResolvedValue([]) },
    campaign: { findUniqueOrThrow: jest.fn().mockResolvedValue({ status: 'EXPLORATION' }), update: jest.fn() },
    combat: { count: jest.fn().mockResolvedValue(active), create: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: closed }) },
    combatParticipant: { findFirst: jest.fn().mockResolvedValue(busy && { character: { name: busy } }) },
  };
  Object.assign(prisma, { $transaction: (run: any) => run(prisma) });
  return { service: new CombatLifecycleService(prisma as any, {} as any, {} as any, {} as any), prisma };
}

const start = (service: CombatLifecycleService) => service.startCombat({ campaignId: 'c', characterIds: ['ana'], enemyInstanceIds: ['goblin'] });

describe('refuerzos', () => {
  const fighting = (pvp: unknown = null) => ({
    id: 'k', status: 'ACTIVE', pvp, terrain: null,
    participants: [
      { id: 'p1', characterId: 'ana', character: { id: 'ana', currentHp: 5 }, initiative: 12, posX: 0, posY: 0 },
      { id: 'p2', enemyId: 'viejo', enemy: { id: 'viejo', currentHp: 5 }, initiative: 3, posX: 9, posY: 0 },
    ],
  });
  function setUp({ pvp = null as unknown, npcHp = 8 as number | null, busy = [] as any[] } = {}) {
    const createMany = jest.fn();
    const prisma: any = {
      combat: { findUnique: async () => fighting(pvp) },
      character: { findMany: async () => [] },
      npcInstance: { findMany: async ({ where }: any) => where.id.in.map((id: string) => ({ id, name: 'Garrick', currentHp: npcHp, maxHp: 10 })) },
      enemyInstance: { findMany: async ({ where }: any) => where.id.in.map((id: string) => ({ id, enemyId: 'goblin', displayName: `Goblin ${id}`, currentHp: 5 })) },
      combatParticipant: { findMany: async () => busy, createMany },
    };
    const content = { findAll: () => [], findById: () => ({ name: 'Goblin', speed: 10 }) };
    return { service: new CombatLifecycleService(prisma, content as any, {} as any, {} as any), createMany };
  }

  it('entran los últimos, sin mover el turno: los enemigos lejos y el NPC al lado', async () => {
    const { service, createMany } = setUp();
    await expect(service.reinforce('k', { enemyInstanceIds: ['a', 'b'], npcIds: ['g'] })).resolves.toEqual(['Garrick', 'Goblin a', 'Goblin b']);
    const { data } = createMany.mock.calls[0][0];
    expect(data.map((d: any) => d.initiative)).toEqual([2, 1, 0]);
    expect(data[0]).toMatchObject({ npcId: 'g', maxHp: 10 });
    expect(data[0].posX + data[0].posY).toBe(1);
    expect(data[1]).toMatchObject({ enemyId: 'a', posX: 9, posY: 9 });
    expect(new Set(data.map((d: any) => `${d.posX},${d.posY}`)).size).toBe(3);
  });

  it('no entra quien no puede luchar, quien ya lucha ni nadie en un duelo', async () => {
    await expect(setUp({ npcHp: null }).service.reinforce('k', { npcIds: ['g'] })).rejects.toThrow('no combate');
    await expect(setUp({ npcHp: 0 }).service.reinforce('k', { npcIds: ['g'] })).rejects.toThrow('sin vida');
    await expect(setUp({ busy: [{ npcId: 'g' }] }).service.reinforce('k', { npcIds: ['g'] })).rejects.toThrow('ya está en un combate');
    await expect(setUp({ pvp: {} }).service.reinforce('k', { npcIds: ['g'] })).rejects.toThrow('entre jugadores');
    await expect(setUp().service.reinforce('k', {})).rejects.toThrow('Elige quién');
  });
});

describe('un solo combate', () => {
  it('no empieza otro si la campaña ya tiene uno', async () => {
    const { service, prisma } = build({ active: 1 });
    await expect(start(service)).rejects.toThrow('Ya hay un combate en curso');
    expect(prisma.combat.create).not.toHaveBeenCalled();
  });

  it('no mete a quien está combatiendo en otra campaña', async () => {
    const { service, prisma } = build({ busy: 'Ana' });
    await expect(start(service)).rejects.toThrow('Ana está en combate en otra partida.');
    expect(prisma.combat.create).not.toHaveBeenCalled();
  });

  it('un caído no entra en combate', async () => {
    const { service, prisma } = build({ hp: 0 });
    await expect(start(service)).rejects.toThrow('Ana');
    expect(prisma.combat.create).not.toHaveBeenCalled();
  });

  it('cerrar uno ya terminado no toca la campaña, que puede estar en otro', async () => {
    const { service, prisma } = build({ closed: 0 });
    await expect(service.finishCombat('viejo')).resolves.toBeNull();
    expect(prisma.campaign.update).not.toHaveBeenCalled();
  });
});

describe('retirarse', () => {
  function setUp({ pvp = null as unknown, turnIndex = 0, alone = false } = {}) {
    const participants = [
      { id: 'p1', characterId: 'ana', character: { name: 'Ana', currentHp: 5 }, initiative: 12 },
      { id: 'p2', enemyId: 'g', enemy: { currentHp: 5 }, initiative: 8 },
      ...(alone ? [] : [{ id: 'p3', characterId: 'leo', character: { name: 'Leo', currentHp: 0 }, initiative: 3 }]),
    ];
    const update = jest.fn();
    const remove = jest.fn();
    const prisma: any = {
      $transaction: (steps: unknown[]) => Promise.all(steps),
      combat: { findUnique: async () => ({ id: 'k', status: 'ACTIVE', pvp, round: 2, turnIndex, participants }), update },
      combatParticipant: { findUniqueOrThrow: async () => ({ combatId: 'k' }), updateMany: jest.fn(), delete: remove },
      statusEffectInstance: { deleteMany: jest.fn() },
    };
    const service = new CombatLifecycleService(prisma, {} as any, {} as any, {} as any);
    jest.spyOn(service, 'checkAndFinishCombat').mockResolvedValue('defeat');
    return { service, update, remove };
  }

  it('deja su puesto al siguiente y mira si el combate acaba', async () => {
    const { service, update, remove } = setUp();
    await expect(service.retreat('p1')).resolves.toMatchObject({ message: 'Ana se retira del combate.', abandoned: false, combatEnded: 'defeat' });
    expect(remove).toHaveBeenCalledWith({ where: { id: 'p1' } });
    expect(update).toHaveBeenCalledWith({ where: { id: 'k' }, data: { turnIndex: 0, round: 2, turnStarted: false } });
  });

  it('sin nadie más del grupo, el combate queda sin vencedor', async () => {
    await expect(setUp({ alone: true }).service.retreat('p1')).resolves.toMatchObject({ abandoned: true, combatEnded: null });
  });

  it('no vale para los enemigos ni en un duelo', async () => {
    await expect(setUp().service.retreat('p2')).rejects.toThrow('Solo pueden retirarse');
    await expect(setUp({ pvp: {} }).service.retreat('p1')).rejects.toThrow('entre jugadores');
  });
});

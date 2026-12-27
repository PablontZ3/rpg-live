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

import { StatusEffectsService } from './status-effects.service';

const definitions = [
  { id: 'poisoned', name: 'Envenenado', numericEffect: { type: 'damage_per_turn', value: 6 } },
  { id: 'stunned', name: 'Aturdido', numericEffect: { type: 'skip_turn' } },
  { id: 'charmed', name: 'Encantado', numericEffect: { type: 'skip_turn' }, turnsAgainstAllies: true },
];

const setup = (statusIds: string[]) => {
  const update = jest.fn();
  const prisma = {
    statusEffectInstance: { findMany: async ({ where }: any) => where.magnitude ? [] : statusIds.map((statusId) => ({ id: statusId, statusId })), update: jest.fn() },
    npcInstance: { update },
  };
  const content = { findById: (_type: string, id: string) => definitions.find((d) => d.id === id) };
  return { service: new StatusEffectsService(prisma as any, content as any), update };
};

describe('processTurnStart con un NPC', () => {
  const npc = { npcInstanceId: 'n' };

  it('el veneno le quita vida y el aturdimiento, el turno', async () => {
    const { service, update } = setup(['poisoned', 'stunned']);
    const result = await service.processTurnStart(npc, { hp: 20, maxHp: 20 }, false);
    expect(result).toMatchObject({ skipTurn: true, hpAfter: 14 });
    expect(update).toHaveBeenCalledWith({ where: { id: 'n' }, data: { currentHp: 14 } });
  });

  it('encantado, solo pierde el turno si lo lleva el máster', async () => {
    const { service } = setup(['charmed']);
    expect((await service.processTurnStart(npc, { hp: 20, maxHp: 20 }, false)).skipTurn).toBe(true);
    expect((await service.processTurnStart(npc, { hp: 20, maxHp: 20 }, true)).skipTurn).toBe(false);
  });
});

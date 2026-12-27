import { perTurnAmount } from './combat.status';
import { StatusEffectsService } from './status-effects.service';
import { applyStatusEffect } from './status-effects.util';

const definitions = [
  { id: 'poisoned', name: 'Envenenado', numericEffect: { type: 'damage_per_turn', value: 6 } },
  { id: 'stunned', name: 'Aturdido', numericEffect: { type: 'skip_turn' } },
  { id: 'charmed', name: 'Encantado', numericEffect: { type: 'skip_turn' }, turnsAgainstAllies: true },
];

const setup = (statusIds: string[]) => {
  const update = jest.fn();
  const prisma = {
    statusEffectInstance: { findMany: async () => [], update: jest.fn() },
    npcInstance: { update },
  };
  const content = { findById: (_type: string, id: string) => definitions.find((d) => d.id === id) };
  return { service: new StatusEffectsService(prisma as any, content as any), update, statuses: statusIds.map((statusId) => ({ id: statusId, statusId, remainingTurns: 2 })) as any };
};

describe('processTurnStart con un NPC', () => {
  const npc = { npcInstanceId: 'n' };

  it('el veneno le quita vida y el aturdimiento, el turno', async () => {
    const { service, update, statuses } = setup(['poisoned', 'stunned']);
    const result = await service.processTurnStart(npc, { hp: 20, maxHp: 20 }, false, statuses);
    expect(result).toMatchObject({ skipTurn: true, hpAfter: 14 });
    expect(update).toHaveBeenCalledWith({ where: { id: 'n' }, data: { currentHp: 14 } });
  });

  it('encantado, solo pierde el turno si lo lleva el máster', async () => {
    const { service, statuses } = setup(['charmed']);
    expect((await service.processTurnStart(npc, { hp: 20, maxHp: 20 }, false, statuses)).skipTurn).toBe(true);
    expect((await service.processTurnStart(npc, { hp: 20, maxHp: 20 }, true, statuses)).skipTurn).toBe(false);
  });
});

describe('perTurnAmount', () => {
  it('crece con la vida máxima, entre el mínimo y el tope', () => {
    const poison = { value: 3, maxHpRatio: 0.05, maxValue: 20 };
    expect([20, 100, 2000].map((hp) => perTurnAmount(poison, hp))).toEqual([3, 5, 20]);
    expect(perTurnAmount({ value: 6 }, 2000)).toBe(6);
  });
});

describe('estados que no se encadenan', () => {
  it('quien acaba de sufrirlo no lo repite hasta que se le pasa la protección', async () => {
    const rows: any[] = [];
    const prisma = {
      statusEffectInstance: {
        findFirst: async ({ where }: any) => rows.find((r) => r.statusId === where.statusId) ?? null,
        create: async ({ data }: any) => rows.push(data),
        update: jest.fn(),
      },
    };
    const stun = () => applyStatusEffect(prisma as any, { enemyInstanceId: 'e' }, { statusId: 'stunned', duration: 1 }, { thenImmune: { statusId: 'steadfast', turns: 2 } });
    expect(await stun()).toBe(true);
    expect(await stun()).toBe(false);
    expect(rows.map((r) => [r.statusId, r.remainingTurns])).toEqual([['steadfast', 3], ['stunned', 1]]);
  });
});

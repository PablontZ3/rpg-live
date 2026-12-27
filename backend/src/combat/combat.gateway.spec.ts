import { KeyLock } from '../realtime/key-lock';
import { CombatGateway } from './combat.gateway';

/** Combate de mentira con turnos de Ana, Beto y Cloe */
function build() {
  const combat = { status: 'ACTIVE', round: 1, turnIndex: 0, participants: ['ana', 'beto', 'cloe'].map((id) => ({ id })) };
  const pause = () => new Promise((resolve) => setTimeout(resolve, 1));
  const service = {
    getCombatState: jest.fn(async () => ({ ...combat })),
    currentTurn: jest.fn(async () => ({ status: combat.status, round: combat.round, participantId: combat.participants[combat.turnIndex].id })),
    endTurn: jest.fn(async () => {
      const next = combat.turnIndex + 1;
      await pause();
      combat.turnIndex = next;
      return { ...combat, turnLog: [], combatEnded: null };
    }),
  };
  Object.assign(service, { passBlockedTurn: jest.fn(async () => null), recordLog: jest.fn(), combatResult: jest.fn() });
  const access = { assertCombatMember: jest.fn(async () => ({ id: 'c', code: 'X-1' })), assertCanAct: jest.fn(async () => ({})) };
  const lock = new KeyLock();
  const gateway = new CombatGateway(
    service as any, { campaignRoom: () => 'sala' } as any, {} as any, access as any, {} as any, {} as any,
    { campaign: (id: string, action: () => Promise<unknown>) => lock.run([id], action) } as any,
  );
  gateway.server = { to: () => ({ emit: jest.fn() }) } as any;
  const client = () => ({ data: { user: { sub: 'u' } }, emit: jest.fn() }) as any;
  return { gateway, combat, service, client };
}

describe('terminar turno a la vez', () => {
  it('el jugador y el máster acaban el mismo turno: no se salta el siguiente', async () => {
    const { gateway, combat, service, client } = build();
    const turn = { combatId: 'x', participantId: 'ana', round: 1 };
    const [player, master] = [client(), client()];
    await Promise.all([gateway.endTurn(player, turn), gateway.endTurn(master, turn), gateway.endTurn(player, turn)]);
    expect(combat.turnIndex).toBe(1);
    expect(service.endTurn).toHaveBeenCalledTimes(1);
    expect(master.emit).not.toHaveBeenCalled(); // llegar tarde no es un error
  });

  it('un combate terminado no se reanuda', async () => {
    const { gateway, combat, service, client } = build();
    combat.status = 'FINISHED';
    await gateway.endTurn(client(), { combatId: 'x' });
    expect(service.endTurn).not.toHaveBeenCalled();
  });
});

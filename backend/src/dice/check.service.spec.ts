import { CheckService } from './check.service';

describe('tiradas de quien se va de la campaña', () => {
  function release(characterIds: string[], rolled: string[], members: string[]) {
    const update = jest.fn(async ({ data }: any) => data);
    const prisma = {
      campaignMember: { findMany: async () => members.map((characterId) => ({ characterId })) },
      abilityCheck: { findMany: async () => [{ id: 't', characterIds, rolls: rolled.map((characterId) => ({ characterId })) }], update },
    };
    return new CheckService(prisma as any, {} as any, {} as any).releaseAbsent('c');
  }

  it('se cierra si solo faltaba quien se ha ido, y sigue abierta si falta alguien más', async () => {
    expect(await release(['ana', 'leo'], ['ana'], ['ana'])).toEqual([{ characterIds: ['ana'], isOpen: false }]);
    expect(await release(['ana', 'leo', 'eva'], ['ana'], ['ana', 'eva'])).toEqual([{ characterIds: ['ana', 'eva'], isOpen: true }]);
  });

  it('no toca las demás, ni borra lo que ya tiró quien se fue', async () => {
    expect(await release(['ana', 'leo'], ['leo'], ['ana'])).toEqual([]);
  });
});

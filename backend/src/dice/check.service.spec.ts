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

it('a quien ya ha tirado desde otra ventana no se le dice que la cerró el máster', async () => {
  const prisma = {
    abilityCheck: { findFirst: async () => check, findUnique: async () => check },
    campaignMember: { findFirst: async () => ({ character: { id: 'ana' } }) },
  };
  const check = { id: 't', campaignId: 'c', isOpen: false, characterIds: ['ana'], rolls: [{ characterId: 'ana' }] };
  const service = new CheckService(prisma as any, {} as any, {} as any);
  await expect(service.roll('c', 'u', 't')).rejects.toThrow('Ya has hecho esa tirada.');
  check.rolls = [];
  await expect(service.roll('c', 'u', 't')).rejects.toThrow('El máster ya ha cerrado esa tirada.');
});

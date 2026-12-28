import { EconomyService } from './economy.service';
import { AccessService } from '../access/access.service';

/** `scenes`: en qué escena está cada personaje de la campaña (null = la principal) */
function build(scenes: Record<string, string | null>) {
  const prisma = {
    campaignMember: {
      findUnique: jest.fn().mockResolvedValue({ kicked: false, characterId: 'ana', campaign: { status: 'EXPLORATION', openShopId: null } }),
      findFirst: jest.fn().mockResolvedValue({ kicked: false, characterId: 'ana', campaign: { status: 'EXPLORATION', openShopId: null }, character: { name: 'Beto' } }),
      findMany: jest.fn().mockResolvedValue(Object.entries(scenes).map(([characterId, scene]) => ({ characterId, scene }))),
    },
    $transaction: jest.fn(),
  };
  const access = new AccessService(prisma as any);
  jest.spyOn(access, 'assertNotInCombat').mockResolvedValue();
  jest.spyOn(access, 'isFightElsewhere').mockResolvedValue(false);
  const service = new EconomyService(prisma as any, {} as any, {} as any, access, { emit: jest.fn() } as any);
  jest.spyOn(service as any, 'unequippedItem').mockResolvedValue({ item: { itemId: 'potion' }, definition: { name: 'Poción' }, owner: { name: 'Ana' } });
  return { prisma, give: () => service.give('c', 'user-ana', 'item', 'beto') };
}

describe('dar un objeto a un compañero', () => {
  it('se puede con el grupo junto o en la misma escena', async () => {
    await expect(build({ ana: null, beto: null }).give()).resolves.toMatchObject({ message: 'Le has dado Poción a Beto.' });
    await expect(build({ ana: 'El molino', beto: 'El molino' }).give()).resolves.toBeDefined();
  });

  it('no se puede a quien está en la otra escena', async () => {
    const { prisma, give } = build({ ana: null, beto: 'El molino' });
    await expect(give()).rejects.toThrow('no está contigo');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

import { readFileSync } from 'fs';
import { join } from 'path';
import { World } from '../world/world.rules';
import { WorldService } from '../world/world.service';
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
  const service = new EconomyService(prisma as any, {} as any, {} as any, access, { emit: jest.fn() } as any, {} as any, {} as any);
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

describe('las tiendas de donde está el grupo', () => {
  const read = (type: string) => JSON.parse(readFileSync(join(__dirname, '../../content', `${type}.json`), 'utf-8'));
  const content: any = { findAll: read, findById: (type: string, id: string) => read(type).find((x: any) => x.id === id) };
  const world = new World(read('world')[0]);
  const at = (id: string | null, members: any[] = []) => {
    const place = world.data.places.find((p) => p.id === id);
    const campaign: any = { code: 'X', openShopId: null, worldX: place?.x ?? null, worldY: place?.y ?? null, worldZ: 0 };
    const prisma: any = { campaign: { findUniqueOrThrow: async () => campaign, update: async ({ data }: any) => Object.assign(campaign, data) }, campaignMember: { findMany: async () => members } };
    const service = new EconomyService(prisma, content, {} as any, {} as any, { emit: jest.fn() } as any, { worldOf: async () => world } as any, new WorldService(content));
    return { service, campaign };
  };

  it('salen primero las de la ciudad, y no se repiten entre las demás', async () => {
    const { here, others, place } = await at('valtor').service.shops('c');
    expect(place).toBe('Valtor');
    expect(here.map((s) => s.name)).toContain('La Novena Legión');
    expect(others.map((s) => s.id)).toEqual(['blacksmith', 'traveling_bard']);
  });

  it('abrir una tienda de las aventuras abre la de esa ciudad, si la tiene', async () => {
    const { service } = at('valtor');
    await service.setShop('c', 'arcane_bazaar');
    expect(await service.openShop('c')).toMatchObject({ name: 'Tinta y Sortilegio', kind: 'Bazar Arcano' });
    await service.setShop('c', 'blacksmith');
    expect(await service.openShop('c')).toMatchObject({ id: 'blacksmith', name: 'Herrería' });
  });

  it('con el grupo separado, se abre en la escena principal si el máster no dice otra', async () => {
    const split = at('valtor', [{ userId: 'ana', scene: null }, { userId: 'leo', scene: 'La cripta' }]);
    await split.service.setShop('c', 'blacksmith');
    expect(split.campaign.shopAudience).toBe('main');
    await split.service.setShop('c', 'blacksmith', 'apart');
    expect(split.campaign.shopAudience).toBe('apart');
    await split.service.setShop('c', 'blacksmith', 'all');
    expect(split.campaign.shopAudience).toBeNull();
    const together = at('valtor', [{ userId: 'ana', scene: null }]);
    await together.service.setShop('c', 'blacksmith', 'apart');
    expect(together.campaign.shopAudience).toBeNull();
  });

  it('sin el grupo en el mapa, una tienda vende todo lo suyo al precio normal', async () => {
    const { here, others } = await at(null).service.shops('c');
    expect(here).toEqual([]);
    const forge = others.find((s) => s.id === 'blacksmith')!;
    const all = read('items').filter((i: any) => ['Armas', 'Armaduras'].includes(i.category) && i.price && i.price <= 200);
    expect(forge.prices).toEqual(Object.fromEntries(all.map((i: any) => [i.id, i.price])));
  });

  it('un sitio en el que no se compra no se puede abrir', async () => {
    const inn = read('sites').find((s: any) => !s.shop).id;
    await expect(at('valtor').service.setShop('c', inn)).rejects.toThrow('no existe');
  });
});

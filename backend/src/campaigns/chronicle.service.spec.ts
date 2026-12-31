import { readFileSync } from 'fs';
import { join } from 'path';
import { WorldService } from '../world/world.service';
import { ChronicleService } from './chronicle.service';

const read = (type: string) => JSON.parse(readFileSync(join(__dirname, '../../content', `${type}.json`), 'utf-8'));
const content: any = { findAll: read };
const HOUR = 3_600_000;

/** Tres campañas en memoria: `a` y `b` en el mundo público, y `p` en uno privado. Cada una con su máster (`ma`…) y su jugador (`ja`…) */
function setUp() {
  const campaigns: Record<string, any> = {
    a: { sharedWorld: true, worldX: 43, worldY: 66, worldZ: 0 },
    b: { sharedWorld: true, worldX: 43, worldY: 66, worldZ: 0 },
    p: { sharedWorld: false, worldX: 43, worldY: 66, worldZ: 0 },
  };
  const deeds: any[] = [];
  const news: any[] = [];
  const told: Record<string, string[]> = {};
  const fits = (row: any, where: any) => Object.entries(where).every(([key, value]) => row[key] === value);
  const newest = () => [...deeds].reverse();
  const prisma: any = {
    campaign: { findUniqueOrThrow: async ({ where }: any) => campaigns[where.id] },
    campaignMember: {
      findMany: async ({ where }: any) => {
        const id = where.campaignId;
        const character = { id: `c${id}`, ownerId: `j${id}`, name: `Héroe ${id}`, raceId: 'dwarf', classId: 'warrior', appearance: null };
        return !where.characterId || where.characterId.in.includes(character.id) ? [{ userId: `j${id}`, character }] : [];
      },
    },
    quest: { count: async () => 1 },
    deed: {
      findMany: async ({ where }: any) => newest().filter((d) => fits(d, where)),
      findFirst: async ({ where }: any) => newest().find((d) => fits(d, where)) ?? null,
      count: async ({ where }: any) => deeds.filter((d) => fits(d, where)).length,
      create: ({ data }: any) => { const deed = { id: `d${deeds.length}`, createdAt: new Date(), questId: null, ...data, worldX: data.worldX ?? null, worldY: data.worldY ?? null }; deeds.push(deed); return deed; },
      deleteMany: async ({ where }: any) => { const i = deeds.findIndex((d) => fits(d, where)); if (i >= 0) deeds.splice(i, 1); return { count: i >= 0 ? 1 : 0 }; },
    },
    deedNews: {
      findMany: async ({ where }: any) => news.filter((n) => fits(n, where)),
      count: async ({ where }: any) => news.filter((n) => fits(n, where)).length,
      create: ({ data }: any) => { news.push(data); return data; },
    },
    gameEvent: { create: ({ data }: any) => { (told[data.campaignId] ??= []).push(data.text); return data; } },
    $transaction: (steps: unknown[]) => Promise.all(steps),
  };
  const access: any = {
    assertMaster: async ({ id }: any, user: string) => { if (user !== `m${id}`) throw new Error('no es el máster'); return { code: id }; },
    assertMember: async ({ id }: any) => ({ code: id, masterId: `m${id}` }),
    assertNotFinished: async () => undefined,
  };
  const lock: any = { chronicle: (_id: string, action: () => unknown) => action() };
  const service = new ChronicleService(prisma, content, { worldOf: async () => new WorldService(content).world } as any, access, lock, { emit: jest.fn() } as any);
  const kill = (campaign: string, extra: object = {}) => service.record(campaign, `m${campaign}`, { text: 'El rey ha muerto en su trono', subjectId: 'figure:rodrik', outcomeId: 'dies', characterIds: [`c${campaign}`], ...extra });
  return { service, campaigns, deeds, told, kill };
}

describe('la crónica entre campañas', () => {
  it('lo que hace una pública les llega a las otras públicas, y nunca a una privada', async () => {
    const { service, kill } = setUp();
    await kill('a');
    const b = (await service.read('b', 'mb')).master!;
    expect(b.world.map((d) => d.subjectId)).toEqual(['figure:rodrik']);
    expect(b.news).toHaveLength(1);
    const p = await service.read('p', 'mp');
    expect([p.own, p.master!.world, p.master!.news]).toEqual([[], [], []]);
  });

  it('lo de una privada no sale de ella, y el mismo rey puede morir en cada mundo', async () => {
    const { service, kill } = setUp();
    await kill('p');
    expect((await service.read('a', 'ma')).master!.world).toEqual([]);
    await kill('a');
    await expect(kill('b')).rejects.toThrow('la muerte del rey Rodrik el Joven');
    await expect(kill('p')).rejects.toThrow('la muerte');
    await service.record('b', 'mb', { text: 'El rey ha salido de su tumba', subjectId: 'figure:rodrik', outcomeId: 'returns', characterIds: [] });
    expect((await service.read('a', 'ma')).master!.world).toMatchObject([{ outcomeId: 'returns' }]);
  });

  it('los jugadores solo reciben lo suyo y lo que su máster les cuenta', async () => {
    const { service, deeds, told, kill } = setUp();
    await kill('a');
    expect(await service.read('b', 'jb')).toEqual({ own: [], told: [], master: null });
    await service.tell('b', 'mb', deeds[0].id);
    expect((await service.read('b', 'jb')).told).toHaveLength(1);
    expect(told.b[0]).toContain('Héroe a');
    expect((await service.read('b', 'mb')).master!.news).toEqual([]);
    await expect(service.tell('b', 'mb', deeds[0].id)).rejects.toThrow('ya se la has contado');
    await expect(service.tell('a', 'ma', deeds[0].id)).rejects.toThrow('este grupo');
    await expect(service.tell('p', 'mp', deeds[0].id)).rejects.toThrow('ya no está');
  });

  it('lejos llega más tarde y sin nombres', async () => {
    const { service, campaigns, deeds, kill } = setUp();
    await kill('a', { placeId: 'valtor' });
    Object.assign(campaigns.b, { worldX: 143, worldY: 66 });
    const before = (await service.read('b', 'mb')).master!;
    expect([before.news.length, before.world[0].hoursLeft]).toEqual([0, 20]);
    deeds[0].createdAt = new Date(Date.now() - 21 * HOUR);
    const [news] = (await service.read('b', 'mb')).master!.news;
    expect(news.news).toContain('rumor');
    expect(news.news).not.toContain('Héroe a');
  });

  it('no enseña de qué campaña ni de qué cuenta viene', async () => {
    const { service, kill } = setUp();
    await kill('a');
    const seen = JSON.stringify((await service.read('b', 'mb')).master);
    for (const secret of ['campaignId', 'ownerId', 'characterId', '"ja"', '"ca"']) expect(seen).not.toContain(secret);
  });

  it('un inventado se puede volver a elegir en su mundo, y no en otro', async () => {
    const { service, deeds } = setUp();
    await service.record('a', 'ma', { text: 'El gigante cae al río', subjectName: 'Brum el gigante', subjectKind: 'person', outcomeId: 'dies', characterIds: [] });
    const again = { text: 'El gigante se levanta', subjectId: deeds[0].subjectId, outcomeId: 'returns', characterIds: [] };
    await expect(service.record('p', 'mp', again)).rejects.toThrow('Elige a quién');
    await service.record('b', 'mb', again);
    expect(deeds[1]).toMatchObject({ subjectName: 'Brum el gigante', shared: true });
  });

  it('lo que le pasa a un lugar, pasó allí aunque el grupo esté en otro', async () => {
    const { deeds, kill } = setUp();
    await kill('a', { subjectId: 'place:vadohondo', outcomeId: 'saved' });
    const { x, y } = read('world')[0].places.find((p: any) => p.id === 'vadohondo');
    expect([deeds[0].worldX, deeds[0].worldY]).toEqual([x, y]);
  });

  it('una misión se apunta una vez, y solo retira una hazaña quien la apuntó', async () => {
    const { service, deeds, kill } = setUp();
    await kill('a', { questId: 'q' });
    await expect(service.record('a', 'ma', { text: 'Valtor se ha salvado', subjectId: 'place:valtor', outcomeId: 'saved', characterIds: [], questId: 'q' })).rejects.toThrow('ya está en la crónica');
    await expect(service.withdraw('b', 'mb', deeds[0].id)).rejects.toThrow('ya no está');
    await service.withdraw('a', 'ma', deeds[0].id);
    expect(deeds).toEqual([]);
  });
});

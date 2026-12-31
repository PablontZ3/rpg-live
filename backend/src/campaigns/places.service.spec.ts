import { readFileSync } from 'fs';
import { join } from 'path';
import { WorldService } from '../world/world.service';
import { PlacesService } from './places.service';

const read = (type: string) => JSON.parse(readFileSync(join(__dirname, '../../content', `${type}.json`), 'utf-8'));

/** `a` y `b` juegan en el mundo público; `p`, en uno privado */
function setUp() {
  const rows: any[] = [];
  const fits = (row: any, where: any): boolean =>
    Object.entries(where).every(([key, value]: [string, any]) => (key === 'OR' ? value.some((w: any) => fits(row, w)) : value?.has ? row[key].includes(value.has) : row[key] === value));
  const prisma: any = {
    campaign: { findUniqueOrThrow: async ({ where: { id } }: any) => ({ id, sharedWorld: id !== 'p' }) },
    campaignPlace: {
      findMany: async ({ where }: any) => rows.filter((r) => fits(r, where)),
      count: async ({ where }: any) => rows.filter((r) => fits(r, where)).length,
      create: async ({ data }: any) => rows.push({ id: `l${rows.length}`, createdAt: new Date(), updatedAt: new Date(), ...data }),
      updateMany: async ({ where, data }: any) => { const found = rows.filter((r) => fits(r, where)); found.forEach((r) => Object.assign(r, data)); return { count: found.length }; },
      deleteMany: async ({ where }: any) => { const i = rows.findIndex((r) => fits(r, where)); if (i >= 0) rows.splice(i, 1); return { count: i >= 0 ? 1 : 0 }; },
    },
  };
  const access: any = {
    assertMaster: async ({ id }: any, user: string) => { if (user !== `m${id}`) throw new Error('no es el máster'); return { code: id }; },
    assertMember: async () => ({}),
    assertNotFinished: async () => undefined,
  };
  const lock: any = { chronicle: (_id: string, action: () => unknown) => action() };
  const service = new PlacesService(prisma, new WorldService({ findAll: read } as any), access, lock, { emit: jest.fn() } as any);
  const put = (campaign: string, extra: object = {}) => service.create(campaign, `m${campaign}`, { name: 'Aldea Mía', kind: 'hamlet', x: 47, y: 70, text: '', shared: false, ...extra });
  const seen = async (campaign: string) => (await service.list(campaign, 'x')).map((p) => p.name);
  return { service, rows, put, seen };
}

describe('los lugares de los másteres', () => {
  it('sin compartir, solo los ve su partida; compartidos, todo el mundo público', async () => {
    const { service, rows, put, seen } = setUp();
    await put('a');
    expect([await seen('a'), await seen('b')]).toEqual([['Aldea Mía'], []]);
    await service.update('a', 'ma', rows[0].id, { name: 'Aldea Nuestra', kind: 'village', x: 0, y: 0, shared: true });
    expect([await seen('b'), await seen('p')]).toEqual([['Aldea Nuestra'], []]);
    expect(rows[0]).toMatchObject({ worldX: 47, worldY: 70, territory: 'valtoria' });
    expect((await service.worldOf('b')).describe({ x: 47, y: 70, z: 0 }).text).toBe('Aldea Nuestra (Valtoria)');
    expect((await service.list('b', 'x'))[0]).toMatchObject({ isOwn: false });
    expect(JSON.stringify(await service.list('b', 'x'))).not.toContain('campaignId');
  });

  it('lo de un mundo privado no sale de él aunque se pida', async () => {
    const { put, seen, rows } = setUp();
    await put('p', { shared: true });
    expect(rows[0]).toMatchObject({ shared: false, branches: [] });
    expect([await seen('p'), await seen('a')]).toEqual([['Aldea Mía'], []]);
  });

  it('no se pone en el mar, fuera del mapa ni encima de otro', async () => {
    const { put } = setUp();
    await expect(put('a', { x: 5, y: 5 })).rejects.toThrow('mar');
    await expect(put('a', { x: 500, y: 5 })).rejects.toThrow('fuera del mapa');
    await expect(put('a', { x: 43.9, y: 66 })).rejects.toThrow('cerca de Valtor');
    await put('a');
    await expect(put('a', { x: 47.5, y: 70 })).rejects.toThrow('cerca de Aldea Mía');
  });

  it('solo lo cambia o lo quita quien lo puso', async () => {
    const { service, rows, put } = setUp();
    await put('a', { shared: true });
    await expect(service.remove('b', 'mb', rows[0].id)).rejects.toThrow('no es de vuestra partida');
    await expect(service.update('b', 'mb', rows[0].id, { name: 'X', kind: 'inn', x: 1, y: 1, shared: true })).rejects.toThrow('no es de vuestra partida');
    await service.remove('a', 'ma', rows[0].id);
    expect(rows).toEqual([]);
  });
});

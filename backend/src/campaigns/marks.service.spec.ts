import { MarksService } from './marks.service';

function setUp({ isMember = true } = {}) {
  const rows: any[] = [];
  const prisma: any = {
    campaignMember: { count: async () => (isMember ? 1 : 0) },
    characterMark: {
      findMany: async ({ where }: any) => rows.filter((r) => r.characterId === where.characterId),
      create: async ({ data }: any) => { const row = { id: `m${rows.length}`, ...data }; rows.push(row); return row; },
      deleteMany: async ({ where }: any) => { const i = rows.findIndex((r) => r.id === where.id && r.campaignId === where.campaignId); if (i >= 0) rows.splice(i, 1); },
    },
  };
  const access: any = {
    assertMaster: async (_ref: any, user: string) => { if (user !== 'máster') throw new Error('Solo el máster'); return { id: 'c', code: 'C-1' }; },
    assertNotFinished: async () => {},
  };
  const emit = jest.fn();
  return { rows, emit, marks: new MarksService(prisma, access, { campaign: (_id: string, run: any) => run() } as any, { emit } as any) };
}

describe('las marcas de un personaje', () => {
  it('las pone y las quita el máster, y se avisa a la sala', async () => {
    const { marks, rows, emit } = setUp();
    const { id } = await marks.add('c', 'máster', 'ana', '  Maldita por la bruja ');
    expect(rows).toMatchObject([{ characterId: 'ana', text: 'Maldita por la bruja' }]);
    expect(emit).toHaveBeenCalledWith('lobby.campaignChanged', { campaignCode: 'C-1' });
    await expect(marks.add('c', 'ana', 'ana', 'Reina')).rejects.toThrow('Solo el máster');
    await marks.remove('otra', 'máster', id);
    expect(rows).toHaveLength(1);
    await marks.remove('c', 'máster', id);
    expect(rows).toHaveLength(0);
  });

  it('ni en blanco, ni repetidas, ni sin fin, ni a quien no está', async () => {
    const { marks } = setUp();
    await marks.add('c', 'máster', 'ana', 'Maldita');
    await expect(marks.add('c', 'máster', 'ana', ' ')).rejects.toThrow('en blanco');
    await expect(marks.add('c', 'máster', 'ana', 'maldita')).rejects.toThrow('Ya tiene');
    for (let i = 0; i < 7; i++) await marks.add('c', 'máster', 'ana', `Deuda ${i}`);
    await expect(marks.add('c', 'máster', 'ana', 'Otra')).rejects.toThrow('más de 8');
    await expect(setUp({ isMember: false }).marks.add('c', 'máster', 'ana', 'x')).rejects.toThrow('ya no está');
  });
});

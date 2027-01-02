import { GroupNotesService } from './group-notes.service';

function setUp() {
  const rows: any[] = [];
  const prisma: any = {
    groupNote: {
      count: async () => rows.length,
      findMany: async () => rows,
      findFirst: async ({ where }: any) => rows.find((r) => r.id === where.id && r.campaignId === where.campaignId) ?? null,
      create: async ({ data }: any) => { const row = { id: `n${rows.length}`, ...data }; rows.push(row); return row; },
      update: async ({ where, data }: any) => Object.assign(rows.find((r) => r.id === where.id), data),
      deleteMany: async ({ where }: any) => rows.splice(rows.findIndex((r) => r.id === where.id), 1),
    },
  };
  const access: any = {
    assertMember: async (_ref: any, user: string) => { if (user === 'extraño') throw new Error('no está en la campaña'); return { id: 'c', code: 'C-1', masterId: 'máster' }; },
    findPlayer: async (_campaign: string, user: string) => ({ name: `Personaje de ${user}` }),
  };
  const emit = jest.fn();
  return { rows, emit, notes: new GroupNotesService(prisma, access, { emit } as any) };
}

describe('el cuaderno del grupo', () => {
  it('todos lo leen, firmado, y se avisa a la sala', async () => {
    const { notes, emit } = setUp();
    await notes.add('c', 'ana', '  La llave está en el pozo ');
    await notes.add('c', 'máster', 'Faltan tres días');
    expect(await notes.list('c', 'leo')).toMatchObject([{ author: 'Personaje de ana', text: 'La llave está en el pozo' }, { author: 'Máster' }]);
    expect(emit).toHaveBeenCalledWith('lobby.groupNotesChanged', { campaignCode: 'C-1' });
    await expect(notes.add('c', 'ana', '  ')).rejects.toThrow('en blanco');
    await expect(notes.list('c', 'extraño')).rejects.toThrow();
  });

  it('un apunte solo lo cambia quien lo escribió, y el máster puede borrarlo', async () => {
    const { notes, rows } = setUp();
    const { id } = await notes.add('c', 'ana', 'El molinero miente');
    await expect(notes.edit('c', 'leo', id, 'no')).rejects.toThrow('de otra persona');
    await expect(notes.edit('c', 'máster', id, 'no')).rejects.toThrow('de otra persona');
    await expect(notes.remove('c', 'leo', id)).rejects.toThrow('de otra persona');
    await expect(notes.remove('otra', 'ana', id)).rejects.toThrow('ya no está');
    await notes.edit('c', 'ana', id, 'El molinero no miente');
    expect(rows[0].text).toBe('El molinero no miente');
    await notes.remove('c', 'máster', id);
    expect(rows).toEqual([]);
  });
});

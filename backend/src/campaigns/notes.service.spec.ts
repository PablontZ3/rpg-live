import { NotesService } from './notes.service';

function setUp() {
  const rows = new Map<string, any>();
  const key = ({ campaignId_userId: { campaignId, userId } }: any) => `${campaignId} ${userId}`;
  const prisma: any = {
    campaignNotes: {
      findUnique: async ({ where }: any) => rows.get(key(where)) ?? null,
      createMany: async ({ data }: any) => data.forEach((row: any) => { const id = `${row.campaignId} ${row.userId}`; if (!rows.has(id)) rows.set(id, { ...row }); }),
      updateMany: async ({ where: { campaignId, userId, text }, data }: any) => {
        const row = rows.get(`${campaignId} ${userId}`);
        if (!row || (text !== undefined && row.text !== text)) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
    },
  };
  const access: any = { assertMember: async (_campaign: any, user: string) => { if (user === 'extraño') throw new Error('no está en la campaña'); } };
  return { rows, notes: new NotesService(prisma, access) };
}

describe('el cuaderno de notas', () => {
  it('cada uno lee solo lo suyo, también el máster', async () => {
    const { notes } = setUp();
    await notes.save('a', 'ana', 'El tabernero miente');
    await notes.save('a', 'ana', 'El tabernero miente, y lo sabe');
    await notes.save('a', 'máster', 'Ana sospecha');
    expect(await notes.read('a', 'ana')).toEqual({ text: 'El tabernero miente, y lo sabe' });
    expect(await notes.read('a', 'máster')).toEqual({ text: 'Ana sospecha' });
    expect(await notes.read('b', 'ana')).toEqual({ text: '' });
  });

  it('no pisa lo escrito desde otro dispositivo', async () => {
    const { notes } = setUp();
    await notes.save('a', 'ana', 'El molinero miente', '');
    await notes.save('a', 'ana', 'El molinero miente. La llave está en el pozo', 'El molinero miente');
    await expect(notes.save('a', 'ana', 'El molinero miente. Y su hija', 'El molinero miente')).rejects.toThrow('otro dispositivo');
    expect(await notes.read('a', 'ana')).toEqual({ text: 'El molinero miente. La llave está en el pozo' });
  });

  it('quien no está en la campaña no lee ni escribe', async () => {
    const { notes, rows } = setUp();
    await expect(notes.read('a', 'extraño')).rejects.toThrow();
    await expect(notes.save('a', 'extraño', 'x')).rejects.toThrow();
    expect(rows.size).toBe(0);
  });
});

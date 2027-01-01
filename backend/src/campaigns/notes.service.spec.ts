import { NotesService } from './notes.service';

function setUp() {
  const rows = new Map<string, any>();
  const key = ({ campaignId_userId: { campaignId, userId } }: any) => `${campaignId} ${userId}`;
  const prisma: any = {
    campaignNotes: {
      findUnique: async ({ where }: any) => rows.get(key(where)) ?? null,
      upsert: async ({ where, create, update }: any) => rows.set(key(where), { ...(rows.get(key(where)) ?? create), ...update }),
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

  it('quien no está en la campaña no lee ni escribe', async () => {
    const { notes, rows } = setUp();
    await expect(notes.read('a', 'extraño')).rejects.toThrow();
    await expect(notes.save('a', 'extraño', 'x')).rejects.toThrow();
    expect(rows.size).toBe(0);
  });
});

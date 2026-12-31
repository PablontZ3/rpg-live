import { readFileSync } from 'fs';
import { join } from 'path';
import { WorldService } from '../world/world.service';
import { BranchesService } from './branches.service';
import { ChronicleService } from './chronicle.service';

const read = (type: string) => JSON.parse(readFileSync(join(__dirname, '../../content', `${type}.json`), 'utf-8'));
const content: any = { findAll: read };
const HOUR = 3_600_000;

/** Tres campañas en memoria: `a` y `b` en el mundo público, y `p` en uno privado. Cada una con su máster (`ma`…) y su jugador (`ja`…) */
function setUp() {
  const campaigns: Record<string, any> = {
    a: { sharedWorld: true, branchId: 'main', playingSince: null, worldX: 43, worldY: 66, worldZ: 0 },
    b: { sharedWorld: true, branchId: 'main', playingSince: null, worldX: 43, worldY: 66, worldZ: 0 },
    p: { sharedWorld: false, branchId: 'main', playingSince: null, worldX: 43, worldY: 66, worldZ: 0 },
  };
  const deeds: any[] = [];
  const news: any[] = [];
  const told: Record<string, string[]> = {};
  const branches: any[] = [];
  const days: any[] = [];
  const places: any[] = [];
  for (const id of Object.keys(campaigns)) Object.assign(campaigns[id], { days: 0, id, code: id, masterId: `m${id}` });
  const fits = (row: any, where: any): boolean => Object.entries(where).every(([key, value]: [string, any]) =>
    key === 'OR' ? value.some((w: any) => fits(row, w))
    : key === 'NOT' ? !fits(row, value)
    : value?.has !== undefined ? row[key].includes(value.has)
    : value?.in ? value.in.includes(row[key])
    : value?.notIn ? !value.notIn.includes(row[key])
    : value?.not !== undefined ? (row[key] ?? null) !== value.not
    : (row[key] ?? null) === value);
  const change = (rows: any[], { where, data }: any) => {
    for (const row of rows.filter((r) => fits(r, where))) for (const [key, value] of Object.entries<any>(data)) row[key] = value?.push ? [...row[key], value.push] : value;
  };
  const newest = () => [...deeds].reverse();
  const prisma: any = {
    campaign: {
      findUniqueOrThrow: async ({ where }: any) => campaigns[where.id],
      findMany: async ({ where }: any) => Object.values(campaigns).filter((c) => fits(c, where)).map((c) => ({ ...c })),
      update: async (args: any) => change(Object.values(campaigns), args),
      updateMany: async (args: any) => change(Object.values(campaigns), args),
      groupBy: async () => [],
    },
    branch: {
      create: async ({ data }: any) => { branches.push({ mergedIntoId: null, createdAt: new Date(), ...data }); },
      findMany: async ({ where }: any) => branches.filter((b) => fits(b, where)),
      count: async ({ where }: any) => branches.filter((b) => fits(b, where)).length,
      update: async (args: any) => change(branches, args),
      updateMany: async (args: any) => change(branches, args),
      delete: async ({ where }: any) => { branches.splice(branches.findIndex((b) => fits(b, where)), 1); },
    },
    campaignMember: {
      findMany: async ({ where }: any) => {
        const id = where.campaignId;
        const character = { id: `c${id}`, ownerId: `j${id}`, name: `Héroe ${id}`, raceId: 'dwarf', classId: 'warrior', appearance: null };
        return !where.characterId || where.characterId.in.includes(character.id) ? [{ userId: `j${id}`, character }] : [];
      },
    },
    quest: { count: async () => 1 },
    dayPassed: { findMany: async ({ where }: any) => days.filter((d) => fits(d, where)) },
    campaignPlace: { updateMany: async (args: any) => change(places, args) },
    deed: {
      findMany: async ({ where }: any) => newest().filter((d) => fits(d, where)).map((d) => ({ ...d, branches: [...d.branches] })),
      updateMany: async (args: any) => change(deeds, args),
      update: async (args: any) => change(deeds, args),
      findFirst: async ({ where }: any) => newest().find((d) => fits(d, where)) ?? null,
      count: async ({ where }: any) => deeds.filter((d) => fits(d, where)).length,
      create: ({ data }: any) => { const deed = { id: `d${deeds.length}`, createdAt: new Date(), ...data, questId: data.questId ?? null, rulesId: data.rulesId ?? null, worldX: data.worldX ?? null, worldY: data.worldY ?? null }; deeds.push(deed); return deed; },
      deleteMany: async ({ where }: any) => { const i = deeds.findIndex((d) => fits(d, where)); if (i >= 0) deeds.splice(i, 1); return { count: i >= 0 ? 1 : 0 }; },
    },
    deedNews: {
      findMany: async ({ where }: any) => news.filter((n) => fits(n, where)),
      count: async ({ where }: any) => news.filter((n) => fits(n, where)).length,
      create: ({ data }: any) => { news.push(data); return data; },
    },
    gameEvent: { create: ({ data }: any) => { (told[data.campaignId] ??= []).push(data.text); return data; } },
    $transaction: (steps: any) => (typeof steps === 'function' ? steps(prisma) : Promise.all(steps)),
  };
  const access: any = {
    assertMaster: async ({ id }: any, user: string) => { if (user !== `m${id}`) throw new Error('no es el máster'); return { code: id }; },
    assertMember: async ({ id }: any) => ({ code: id, masterId: `m${id}` }),
    assertNotFinished: async () => undefined,
  };
  const lock: any = { chronicle: (_id: string, action: () => unknown) => action() };
  const worlds = new WorldService(content);
  const branching = new BranchesService(prisma, content, worlds);
  const service = new ChronicleService(prisma, content, { worldOf: async () => worlds.world } as any, access, lock, { emit: jest.fn() } as any, branching);
  const kill = (campaign: string, extra: object = {}) => service.record(campaign, `m${campaign}`, { text: 'El rey ha muerto en su trono', subjectId: 'figure:rodrik', outcomeId: 'dies', characterIds: [`c${campaign}`], ...extra });
  /** Lo que le hace una campaña a alguien; el rey Rodrik, si no se dice otro */
  const act = (campaign: string, outcomeId: string, extra: object = {}): Promise<any> => service.record(campaign, `m${campaign}`, { text: 'Algo grande ha pasado hoy', subjectId: 'figure:rodrik', outcomeId, characterIds: [], ...extra });
  /** Lo mismo, contestando a la pregunta si choca */
  const answer = async (campaign: string, clash: 'after' | 'instead', outcomeId: string, extra: object = {}) => act(campaign, outcomeId, { ...extra, clash, clashWith: (await act(campaign, outcomeId, extra)).clash.deedId });
  const playing = (...ids: string[]) => ids.forEach((id) => { campaigns[id].playingSince = new Date(Date.now() - HOUR); });
  return { service, branching, days, campaigns, deeds, branches, places, told, kill, act, answer, playing };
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
    expect(await service.read('b', 'jb')).toEqual({ own: [], told: [], ruler: { territory: 'Valtoria', name: 'el emperador Aurelio XII', isNew: false }, master: null });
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
    expect([before.news.length, before.world[0].daysLeft]).toEqual([0, 34]);
    deeds[0].createdAt = new Date(Date.now() - 21 * HOUR);
    const [news] = (await service.read('b', 'mb')).master!.news;
    expect(news.news).toContain('rumor');
    expect(news.news).not.toContain('Héroe a');
  });

  it('un viaje de semanas acerca la noticia, y lo que hicieron lleva su fecha', async () => {
    const { service, campaigns, days, kill, playing } = setUp();
    playing('b');
    await kill('a', { placeId: 'valtor' });
    Object.assign(campaigns.b, { worldX: 143, worldY: 66, days: 40 });
    expect((await service.read('b', 'mb')).master!.news).toEqual([]);
    days.push({ campaignId: 'b', days: 40, createdAt: new Date(Date.now() + 1) });
    expect((await service.read('b', 'mb')).master!.news).toHaveLength(1);
    campaigns.a.days = 95;
    expect((await service.read('a', 'ma')).own[0].date).toBe('día 6 de verano de 1150');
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

describe('las ramas del mundo público', () => {
  it('sin jugar a la vez no hay ramas: lo que hizo otro es el pasado', async () => {
    const { campaigns, branches, act } = setUp();
    await act('a', 'dies');
    campaigns.b.playingSince = new Date(Date.now() + 1000); // se sienta a jugar después
    await expect(act('b', 'saved')).rejects.toThrow('la muerte del rey Rodrik');
    expect(branches).toEqual([]);
  });

  it('jugando a la vez, si chocan se pregunta antes, y al dividirse cada una sigue con lo suyo', async () => {
    const { service, campaigns, deeds, told, playing, act, answer } = setUp();
    playing('a', 'b');
    await act('a', 'saved', { subjectId: 'place:valtor' });
    await act('a', 'dies');
    const asked = await act('b', 'saved');
    expect(asked.clash).toMatchObject({ deedId: 'd1', canFollow: false });
    expect(deeds).toHaveLength(2);

    await answer('b', 'instead', 'saved');
    expect(campaigns.b.branchId).not.toBe('main');
    const outcomes = async (id: string) => (await service.read(id, `m${id}`)).master!.world.map((d) => `${d.subjectId} ${d.outcomeId}`);
    expect(await outcomes('a')).toEqual(['figure:rodrik dies', 'place:valtor saved']);
    expect(await outcomes('b')).toEqual(['figure:rodrik saved', 'place:valtor saved']);
    expect(told.b[0]).toContain('la muerte del rey Rodrik');

    // Desde entonces, lo de una no llega a la otra
    await act('a', 'ruined', { subjectId: 'place:arcos' });
    expect(await outcomes('b')).toHaveLength(2);
    const { tree } = (await service.read('b', 'mb')).master!;
    expect(tree!.branches.map((b) => [b.name, b.splits])).toEqual([
      ['Mundo original', []],
      ['La salvación del rey Rodrik el Joven', [{ subjectName: 'el rey Rodrik el Joven', here: 'se salva', there: 'muere' }]],
    ]);
  });

  it('la historia de cada rama dice qué se decidió, por dónde va y quién gobierna, sin decir quién fue', async () => {
    const { branching, campaigns, playing, act, answer } = setUp();
    playing('a', 'b');
    await act('a', 'saved', { text: 'Valtor resiste', subjectId: 'place:valtor' });
    await act('a', 'dies', { text: 'El rey cae en su trono', characterIds: ['ca'] });
    await act('a', 'rises', { text: 'Marta se corona', subjectId: undefined, subjectName: 'Marta la Roja', subjectKind: 'person', rulesId: 'castrania' });
    await answer('b', 'instead', 'saved', { text: 'El rey escapa vivo' });

    const main = await branching.story('main');
    expect(main.decisions).toEqual([{ about: 'el rey Rodrik el Joven', here: 'El rey cae en su trono.', others: [{ text: 'El rey escapa vivo.', branches: [campaigns.b.branchId] }] }]);
    expect(main.story.map((d) => [d.text, d.isOnlyHere])).toEqual([['Valtor resiste.', false], ['El rey cae en su trono.', true], ['Marta se corona.', true]]);
    expect(main.rulers.filter((r) => r.isNew)).toEqual([{ territory: 'Castrania', name: 'Marta la Roja', before: 'el rey Rodrik el Joven', isNew: true }]);
    const other = await branching.story(campaigns.b.branchId);
    expect(other.story.map((d) => d.text)).toEqual(['Valtor resiste.', 'El rey escapa vivo.']);
    expect(other.rulers.filter((r) => r.isNew)).toEqual([]);
    for (const secret of ['campaignId', 'ownerId', 'Héroe a']) expect(JSON.stringify([main, other])).not.toContain(secret);
  });

  it('se unen cuando dejan de chocar, y cada una recibe lo de la otra', async () => {
    const { service, campaigns, branches, playing, act, answer } = setUp();
    playing('a', 'b');
    await act('a', 'dies');
    await answer('b', 'instead', 'saved');
    await act('b', 'ruined', { subjectId: 'place:arcos' });
    expect((await act('b', 'dies')).message).toContain('vuelven a ser una');
    expect(campaigns.b.branchId).toBe('main');
    expect(branches[0].mergedIntoId).toBe('main');
    expect((await service.read('a', 'ma')).master!.world.map((d) => d.subjectId)).toContain('place:arcos');
  });

  it('los lugares compartidos siguen en las dos al separarse, y al unirse se juntan', async () => {
    const { campaigns, places, playing, act, answer } = setUp();
    places.push({ id: 'viejo', shared: true, branches: ['main'] }, { id: 'suyo', shared: false, branches: [] });
    playing('a', 'b');
    await act('a', 'dies');
    await answer('b', 'instead', 'saved');
    const fresh = campaigns.b.branchId;
    expect(places.map((p) => p.branches)).toEqual([['main', fresh], []]);
    places.push({ id: 'nuevo', shared: true, branches: [fresh] });
    await act('b', 'dies');
    expect(places.map((p) => p.branches)).toEqual([['main', fresh], [], [fresh, 'main']]);
  });

  it('también se unen al retirar lo que las separaba', async () => {
    const { service, campaigns, deeds, playing, act, answer } = setUp();
    playing('a', 'b');
    await act('a', 'dies');
    await answer('b', 'instead', 'saved');
    await service.withdraw('a', 'ma', deeds[0].id);
    expect(campaigns.b.branchId).toBe('main');
  });

  it('quien hace lo mismo que ya pasó en otra rama entra en ella, sin abrir otra', async () => {
    const { campaigns, branches, playing, act, answer } = setUp();
    campaigns.c = { ...campaigns.a, id: 'c', code: 'c' };
    playing('a', 'b', 'c');
    await act('a', 'dies');
    await answer('b', 'instead', 'saved');
    expect((await answer('c', 'instead', 'saved')).message).toContain('Ya había una rama');
    expect(campaigns.c.branchId).toBe(campaigns.b.branchId);
    expect(branches).toHaveLength(1);
  });

  it('si al dividirse encaja con otra rama, a los jugadores no se les dice que el mundo se ha partido', async () => {
    const { campaigns, told, playing, act, answer } = setUp();
    campaigns.c = { ...campaigns.a, id: 'c', code: 'c' };
    playing('a', 'b', 'c');
    await act('a', 'dies');
    await answer('b', 'instead', 'saved');
    campaigns.c.branchId = campaigns.b.branchId;
    await act('b', 'falls');
    await answer('c', 'instead', 'dies');
    expect(campaigns.c.branchId).toBe('main');
    expect(told.b[0]).toContain('el mundo se parte en dos');
    expect(told.c[0]).not.toContain('se parte en dos');
  });

  it('tras unirse dos ramas no llega que se salvó quien ya había muerto, y una segunda muerte llega como otra versión', async () => {
    const { service, campaigns, playing, act, answer } = setUp();
    campaigns.c = { ...campaigns.a, id: 'c', code: 'c' };
    playing('a', 'b');
    await act('a', 'dies', { text: 'Lo mató su guardia' });
    await answer('b', 'instead', 'saved', { text: 'Salió vivo por la despensa' });
    await act('b', 'dies', { text: 'Se atragantó con una aceituna' });
    expect(campaigns.b.branchId).toBe('main');
    const { news } = (await service.read('c', 'mc')).master!;
    expect(news.map((n) => n.text)).toEqual(['Se atragantó con una aceituna.', 'Lo mató su guardia.']);
    await service.tell('c', 'mc', news[1].id);
    expect((await service.read('c', 'mc')).master!.news[0].news).toMatch(/^Hay quien lo cuenta de otra manera/);
    // Para quien ya lo mató, la otra muerte no es algo que dejar fuera
    Object.assign(campaigns.a, { awaySince: new Date(Date.now() - HOUR), playingSince: new Date(Date.now() + 1000) });
    expect((await service.read('a', 'ma')).master!.meanwhile).toEqual([]);
    await expect(service.deny('a', 'ma', news[0].id)).rejects.toThrow('otra versión');
  });

  it('hacer lo mismo a la vez no divide nada, y lo que ya se ha contado es pasado', async () => {
    const { service, branches, deeds, playing, act } = setUp();
    playing('a', 'b');
    await act('a', 'dies');
    expect((await act('b', 'dies')).message).toContain('dos versiones');
    await act('a', 'falls', { subjectId: 'figure:ysolda' });
    await service.tell('b', 'mb', deeds[2].id);
    expect((await act('b', 'rises', { subjectId: 'figure:ysolda' })).clash).toBeUndefined();
    expect(branches).toEqual([]);
  });

  it('si puede ir detrás, el máster elige que pasó después y no se divide', async () => {
    const { branches, playing, act, answer } = setUp();
    playing('a', 'b');
    await act('a', 'falls');
    expect((await act('b', 'saved')).clash.canFollow).toBe(true);
    await answer('b', 'after', 'saved');
    expect(branches).toEqual([]);
  });

  it('cada rama tiene su rey, y con dos distintos no se unen', async () => {
    const { service, campaigns, deeds, playing, act, answer } = setUp();
    Object.assign(campaigns.a, { worldX: 68, worldY: 81 });
    Object.assign(campaigns.b, { worldX: 68, worldY: 81 });
    playing('a', 'b');
    const ruler = async (id: string) => (await service.read(id, `j${id}`)).ruler!.name;
    expect(await ruler('a')).toBe('el rey Rodrik el Joven');
    await act('a', 'dies');
    expect(await ruler('a')).toBeNull();
    const crown = (subjectName: string) => ({ subjectId: undefined, subjectName, subjectKind: 'person', rulesId: 'castrania' });
    await act('a', 'rises', crown('Marta la Roja'));
    expect(await ruler('a')).toBe('Marta la Roja');
    expect(await ruler('b')).toBe('el rey Rodrik el Joven'); // no le cambia el rey a mitad de partida

    await act('b', 'dies');
    await answer('b', 'instead', 'rises', crown('Tomás el Manco'));
    expect([await ruler('a'), await ruler('b')]).toEqual(['Marta la Roja', 'Tomás el Manco']);
    expect((await service.read('b', 'mb')).master!.tree!.branches[1].splits).toEqual([{ subjectName: 'Quién gobierna Castrania', here: 'Tomás el Manco', there: 'Marta la Roja' }]);
    // Al caer uno, queda el otro en las dos
    await act('b', 'dies', { subjectId: deeds.find((d) => d.subjectName === 'Tomás el Manco').subjectId });
    expect(campaigns.b.branchId).toBe('main');
    campaigns.b.playingSince = null;
    // Su máster ya lo sabe; los jugadores, cuando se lo cuente
    expect((await service.read('b', 'mb')).ruler!.name).toBe('Marta la Roja');
    expect(await ruler('b')).toBeNull();
    await service.tell('b', 'mb', deeds.find((d) => d.subjectName === 'Marta la Roja').id);
    expect(await ruler('b')).toBe('Marta la Roja');
  });

  it('al volver, el máster ve lo que cambió mientras no jugaban, y nada de lo que pasa ya jugando', async () => {
    const { service, campaigns, deeds, act } = setUp();
    await act('a', 'saved', { subjectId: 'place:arcos' });
    await act('a', 'dies');
    await act('a', 'falls', { subjectId: 'figure:ysolda' });
    deeds.forEach((d, i) => { d.createdAt = new Date(Date.now() - (3 - i) * HOUR); });
    Object.assign(campaigns.b, { awaySince: new Date(Date.now() - 2.5 * HOUR), playingSince: new Date(Date.now() - 1.5 * HOUR) });
    expect((await service.read('b', 'mb')).master!.meanwhile.map((d) => d.id)).toEqual(['d1']);
    campaigns.b.playingSince = null; // aún en pausa: también lo último
    expect((await service.read('b', 'mb')).master!.meanwhile.map((d) => d.id)).toEqual(['d2', 'd1']);
  });

  it('si lo de mientras no jugaban rompe su historia, sigue en una rama donde no pasó, y se une si allí también pasa', async () => {
    const { service, campaigns, act } = setUp();
    await act('a', 'dies');
    Object.assign(campaigns.b, { awaySince: new Date(Date.now() - HOUR), playingSince: new Date(Date.now() + 1000) });
    await expect(act('b', 'saved')).rejects.toThrow('Mientras no jugabais');
    await service.deny('b', 'mb', 'd0');
    const { tree, meanwhile } = (await service.read('b', 'mb')).master!;
    expect([tree!.branches[1].name, tree!.branches[1].splits, meanwhile]).toEqual(['Todo sigue igual para el rey Rodrik el Joven', [{ subjectName: 'el rey Rodrik el Joven', here: 'sigue como estaba', there: 'muere' }], []]);
    expect((await service.read('b', 'jb')).own).toEqual([]);
    await act('b', 'dies');
    expect(campaigns.b.branchId).toBe('main');
  });

  it('lo que ya conocían o se ha contado no se puede dejar fuera', async () => {
    const { service, campaigns, act } = setUp();
    await act('a', 'dies');
    campaigns.b.playingSince = new Date(Date.now() + 1000);
    await expect(service.deny('b', 'mb', 'd0')).rejects.toThrow('ya forma parte');
    campaigns.b.awaySince = new Date(Date.now() - HOUR);
    await service.tell('b', 'mb', 'd0');
    await expect(service.deny('b', 'mb', 'd0')).rejects.toThrow('ya forma parte');
  });

  it('un mundo privado nunca se divide', async () => {
    const { playing, branches, act } = setUp();
    playing('a', 'p');
    await act('a', 'dies');
    await act('p', 'saved');
    expect(branches).toEqual([]);
  });

  it('el rey salvado en su rama no se encuentra con la sucesora que coronaron en la otra, ni al unirse le llega su muerte', async () => {
    const { service, act, answer, kill, playing } = setUp();
    playing('a', 'b');
    await kill('a');
    await act('a', 'rises', { subjectId: undefined, subjectName: 'la capitana Elvira', subjectKind: 'person', rulesId: 'castrania' });
    await answer('b', 'instead', 'saved');
    expect((await service.read('b', 'mb')).master!.world.map((e) => e.outcomeId)).toEqual(['saved']);
    await act('a', 'returns'); // ya no chocan
    expect((await service.read('b', 'mb')).master!.news.map((e) => e.outcomeId)).not.toContain('dies');
  });

  it('quien gobierna no cambia hasta que la noticia llega', async () => {
    const { service, campaigns, act } = setUp();
    Object.assign(campaigns.b, { worldX: 76, worldY: 13 });
    const ruler = async () => (await service.read('b', 'mb')).master!.rulers.find((r) => r.territory === 'Castrania')?.name;
    await act('a', 'rises', { subjectId: undefined, subjectName: 'la capitana Elvira', subjectKind: 'person', rulesId: 'castrania', placeId: 'castra' });
    expect(await ruler()).not.toBe('la capitana Elvira');
    const { x, y } = read('world')[0].places.find((p: any) => p.id === 'castra');
    Object.assign(campaigns.b, { worldX: x, worldY: y });
    expect(await ruler()).toBe('la capitana Elvira');
  });

  it('en Alcaraván, a la orilla de la frontera, gobierna quien manda en su territorio', async () => {
    const { service, campaigns } = setUp();
    const { x, y } = read('world')[0].places.find((p: any) => p.id === 'alcaravan');
    Object.assign(campaigns.b, { worldX: x, worldY: y });
    expect((await service.read('b', 'jb')).ruler?.territory).toBe('Valtoria');
  });

  it('al unirse, avisa al máster de la rama que deja de existir, y el gobernante de antes no reaparece', async () => {
    const { service, told, act, answer, playing } = setUp();
    playing('a', 'b');
    const crown = (name: string) => ({ subjectId: undefined, subjectName: name, subjectKind: 'person', rulesId: 'castrania' });
    await act('a', 'rises', crown('la panadera Oria'));
    await answer('b', 'instead', 'rises', crown('Bruno el cartero'));
    const isNotice = (text: string) => /se ha unido a otra/.test(text);
    expect((told.b ?? []).some(isNotice)).toBe(false);
    await act('a', 'falls', { subjectId: undefined, subjectName: 'la panadera Oria', subjectKind: 'person' });
    expect(told.b.filter(isNotice)).toHaveLength(1);
    expect((told.a ?? []).some(isNotice)).toBe(false);
    const rulerFor = async (id: string) => (await service.read(id, `m${id}`)).master!.rulers.find((r) => r.territory === 'Castrania')?.name;
    expect(await rulerFor('b')).toBe('Bruno el cartero');
    expect(await rulerFor('a')).toBeNull(); // aún no sabe de Bruno, y a Rodrik lo echó Oria
  });
});

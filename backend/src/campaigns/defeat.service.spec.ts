import { readFileSync } from 'fs';
import { join } from 'path';
import { World } from '../world/world.rules';
import { consequencesText, defeatProblems, goldTaken } from './defeat.rules';
import { DefeatService } from './defeat.service';
import { TimeService } from './time.service';

const read = (type: string) => JSON.parse(readFileSync(join(__dirname, '../../content', `${type}.json`), 'utf-8'));
const content: any = { findAll: read, findById: (type: string, id: string) => read(type).find((x: any) => x.id === id) };
const world = new World(read('world')[0]);
const categories: string[] = [...new Set<string>(read('enemies').filter((e: any) => e.category !== 'Invocaciones').map((e: any) => e.category))];

/** Kael y Mira han caído con Tobi, un NPC; Alba no luchó */
function setUp({ scene = null as string | null, at = null as { x: number; y: number } | null } = {}) {
  const campaign: any = { defeat: { combatId: 'f', foes: ['Humanos'], defeatId: null, since: '' }, worldX: at?.x ?? null, worldY: at?.y ?? null, worldZ: at ? -1 : 0, days: 0 };
  const people = [{ id: 'kael', name: 'Kael', gold: 101 }, { id: 'mira', name: 'Mira', gold: 1 }, { id: 'alba', name: 'Alba', gold: 50 }];
  const combat: any = { loot: null };
  const npc = { currentHp: 0, maxHp: 20 };
  const told: any[] = [];
  const members = people.map((p) => ({ userId: `u-${p.id}`, characterId: p.id, scene: p.id === 'alba' ? scene : null, character: p }));
  const prisma: any = {
    campaign: { findUniqueOrThrow: async () => campaign, update: async ({ data: { days, ...data } }: any) => Object.assign(campaign, data, days ? { days: campaign.days + days.increment } : {}) },
    campaignMember: { findMany: async () => members },
    combatParticipant: { findMany: async ({ where }: any) => (where.combatId ? [{ characterId: 'kael' }, { characterId: 'mira' }, { npcId: 'tobi' }, {}] : []) },
    combat: { update: async ({ data }: any) => Object.assign(combat, data) },
    character: {
      findMany: async ({ where }: any) => people.filter((p) => where.id.in.includes(p.id)),
      update: async ({ where, data }: any) => { people.find((p) => p.id === where.id)!.gold -= data.gold.decrement; },
    },
    npcInstance: { findUnique: async () => npc, update: async ({ data }: any) => Object.assign(npc, data) },
    dayPassed: { create: async ({ data }: any) => data },
    gameEvent: { create: async ({ data }: any) => { told.push(data); return data; } },
    $queryRaw: async () => [],
    $transaction: (action: any) => action(prisma),
  };
  const woken: string[] = [];
  const characters: any = { recover: async (id: string, share: number) => { woken.push(`${id} ${share}`); } };
  const access: any = { assertMaster: async () => ({ code: 'X' }), assertNotFinished: async () => undefined };
  const lock: any = { campaign: (_id: string, action: () => unknown) => action(), characters: (_ids: string[], action: () => unknown) => action() };
  const service = new DefeatService(prisma, content, access, lock, characters, { worldOf: async () => world } as any, new TimeService(prisma, content, characters), { emit: jest.fn() } as any);
  return { service, campaign, people, combat, npc, told, woken };
}

describe('después de una derrota', () => {
  it('el JSON no tiene errores, y cada tipo de enemigo tiene alguna salida suya', () => {
    const defeats = read('defeats');
    const ids = (file: string) => read(file).map((x: any) => x.id);
    expect(defeatProblems(defeats, categories, ids('zones'), ids('places'))).toEqual([]);
    for (const category of categories) expect([category, defeats.some((d: any) => d.foes?.includes(category))]).toEqual([category, true]);
    expect(defeatProblems([{ id: 'x', name: 'x', description: '', text: '', foes: ['Nadie'], recovery: 0, days: -1, goldLoss: 2 }], [], [], [])).toHaveLength(6);
    expect(defeatProblems([...defeats, { ...defeats[0], zones: ['luna'], places: ['nave'] }], categories, ids('zones'), ids('places'))).toHaveLength(2);
  });

  it('el oro se redondea a favor del jugador, y quien no pierde no sale', () => {
    expect(goldTaken([{ id: 'a', gold: 101 }, { id: 'b', gold: 1 }], 0.5)).toEqual([{ characterId: 'a', gold: 50 }]);
    expect(consequencesText({ recovery: 0.25, days: 2, taken: [{ name: 'Kael', gold: 50 }], place: 'Arcos' })).toBe('Volvéis en sí con un 25 % de la vida y del recurso. Han pasado 2 días. Estáis en Arcos. Perdéis oro: Kael, 50.');
  });

  it('presos: vuelven en sí quienes lucharon, pasan los días y el oro queda guardado para devolverlo', async () => {
    const { service, campaign, people, combat, npc, told, woken } = setUp();
    await service.resolve('c', 'm', { defeatId: 'captured', text: 'Os despierta el frío.', days: 2, goldLoss: 0.5 });
    expect([woken, npc.currentHp, campaign.days]).toEqual([['kael 0.5', 'mira 0.5'], 10, 2]);
    expect(people.map((p) => p.gold)).toEqual([51, 1, 50]);
    expect(combat.loot).toEqual({ gold: 50, items: [], owners: [{ characterId: 'kael', gold: 50 }] });
    expect(told[0]).toMatchObject({ recipientIds: [], text: expect.stringContaining('Os despierta el frío.\n\nVolvéis en sí con la mitad') });
    expect(campaign.defeat.defeatId).toBe('captured');
    await expect(service.resolve('c', 'm', { defeatId: 'escape', text: 'Otra', days: 0, goldLoss: 0 })).rejects.toThrow('Ya has contado');
    await service.dismiss('c', 'm');
    expect(campaign.defeat?.combatId).toBeUndefined();
  });

  it('si alguien los recoge despiertan en un sitio habitado; con el grupo separado, nadie se mueve ni se entera el resto', async () => {
    const rescue = { defeatId: 'rescued', text: 'Una manta.', days: 3, goldLoss: 0 };
    const near = setUp({ at: { x: 43, y: 66 } });
    await near.service.resolve('c', 'm', rescue);
    const place = world.placeAt({ x: near.campaign.worldX, y: near.campaign.worldY })!;
    expect(['capital', 'city', 'village', 'hamlet', 'inn']).toContain(place.kind);
    expect([near.campaign.worldZ, near.told[0].text]).toEqual([0, expect.stringContaining(`Estáis en ${place.name}`)]);
    const split = setUp({ at: { x: 43, y: 66 }, scene: 'La torre' });
    await split.service.resolve('c', 'm', rescue);
    expect([split.campaign.worldX, split.told[0].recipientIds]).toEqual([43, ['u-kael', 'u-mira']]);
  });
});

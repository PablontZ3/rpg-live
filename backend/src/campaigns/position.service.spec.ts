import { readFileSync } from 'fs';
import { join } from 'path';
import { World } from '../world/world.rules';
import { WorldService } from '../world/world.service';
import { PositionService, journeyText } from './position.service';

const read = (type: string) => JSON.parse(readFileSync(join(__dirname, '../../content', `${type}.json`), 'utf-8'));
const content: any = { findAll: read, findById: (type: string, id: string) => read(type).find((x: any) => x.id === id) };
const world = new World(read('world')[0]);
const place = (id: string) => world.data.places.find((p) => p.id === id)!;

/** Una campaña en memoria, con sus combates */
function setUp(at: { x: number; y: number } | null, { fighting = false } = {}) {
  const campaign: any = { worldX: at?.x ?? null, worldY: at?.y ?? null, worldZ: 0 };
  const combats: any[] = [];
  const told: string[] = [];
  const prisma: any = {
    campaign: { findUniqueOrThrow: async () => ({ ...campaign }), update: ({ data }: any) => Object.assign(campaign, data) },
    combat: {
      count: async () => (fighting ? 1 : 0),
      findFirst: async ({ where }: any) => combats.find((c) => ['worldX', 'worldY', 'worldZ', 'mapZone', 'mapPlace'].every((k) => c[k] === where[k] || (c[k] && where[k]?.not === null))) ?? null,
    },
    gameEvent: { create: ({ data }: any) => { told.push(data.text); return data; } },
    $transaction: (steps: unknown[]) => Promise.all(steps),
  };
  const access: any = { assertMaster: async () => ({ code: 'X' }), assertNotFinished: async () => undefined };
  const lock: any = { campaign: (_id: string, action: () => unknown) => action() };
  const service = new PositionService(prisma, content, new WorldService(content), { worldOf: async () => world } as any, access, lock, { emit: jest.fn() } as any);
  return { service, campaign, combats, told };
}

describe('la posición del grupo', () => {
  it('colocarlo no se narra; viajar, sí, y se llega', async () => {
    const { service, campaign, told } = setUp(null);
    await service.place('c', 'm', { x: 43.2, y: 66.1, z: 0 });
    expect(campaign).toMatchObject({ worldX: 43, worldY: 66 });
    expect(told).toEqual([]);
    await service.travel('c', 'm', { ...place('arcos'), onFoot: false });
    expect(campaign).toMatchObject({ worldX: 56, worldY: 60 });
    expect(told).toEqual(['El grupo viaja 14 días a caballo y llega a Arcos (Valtoria).']);
  });

  it('viajar deja atrás la tienda abierta; colocar, no', async () => {
    const { service, campaign } = setUp(place('valtor'));
    campaign.openShopId = 'blacksmith';
    await service.place('c', 'm', { x: 43, y: 66, z: -1 });
    expect(campaign.openShopId).toBe('blacksmith');
    await service.travel('c', 'm', { ...place('arcos'), onFoot: false });
    expect(campaign.openShopId).toBeNull();
  });

  it('puede quedarse a medio camino', async () => {
    const { service, told } = setUp(place('valtor'));
    await service.travel('c', 'm', { ...place('arcos'), onFoot: true, days: 6 });
    expect(told).toEqual(['El grupo viaja 6 días a pie y se detiene a 3 días de Valtor, en el camino a Arcos (Valtoria).']);
  });

  it('no se mueve en pleno combate, ni viaja sin estar en el mapa, ni sale de él', async () => {
    await expect(setUp(place('valtor'), { fighting: true }).service.place('c', 'm', { x: 1, y: 1, z: 0 })).rejects.toThrow('combate');
    await expect(setUp(null).service.travel('c', 'm', { ...place('arcos'), onFoot: false })).rejects.toThrow('coloca al grupo');
    await expect(setUp(null).service.place('c', 'm', { x: 500, y: 1, z: 0 })).rejects.toThrow('fuera del mapa');
  });

  it('en el mismo sitio sale siempre el mismo mapa de pelea, y como quedó la última vez', async () => {
    const { service, combats, campaign } = setUp(place('valtor'));
    const first = await service.battlefield('c', 'm', {});
    expect(first).toMatchObject({ zone: 'plains', place: 'street', isKnown: false });
    expect(await service.battlefield('c', 'm', {})).toEqual(first);
    combats.push({ worldX: 43, worldY: 66, worldZ: 0, mapZone: 'plains', mapPlace: 'street', terrain: ['..'], floor: null });
    expect(await service.battlefield('c', 'm', {})).toMatchObject({ rows: ['..'], isKnown: true });
    expect((await service.battlefield('c', 'm', { place: 'house' })).isKnown).toBe(false);
    // Si el máster eligió otro sitio, al volver sale ese
    combats[0].mapPlace = 'cave';
    expect(await service.battlefield('c', 'm', {})).toMatchObject({ place: 'cave', rows: ['..'], isKnown: true });
    Object.assign(campaign, { worldX: 56, worldY: 60 });
    expect((await service.battlefield('c', 'm', {})).rows).not.toEqual(first.rows);
  });

  it('cuenta aparte los días de barco', () => {
    const trip = world.journey(place('valtor'), place('ultimaluz'))!;
    expect(journeyText(trip, 1, false)).toBe('17 días a caballo y 11 días en barco');
    expect(journeyText(trip, 10 / trip.days, false)).toBe('10 días a caballo');
  });
});

import { readFileSync } from 'fs';
import { join } from 'path';
import { World } from '../world/world.rules';
import { WorldService } from '../world/world.service';
import { TimeService } from './time.service';
import { PositionService, journeyDays, journeyText } from './position.service';

const read = (type: string) => JSON.parse(readFileSync(join(__dirname, '../../content', `${type}.json`), 'utf-8'));
const content: any = { findAll: read, findById: (type: string, id: string) => read(type).find((x: any) => x.id === id) };
const world = new World(read('world')[0]);
const place = (id: string) => world.data.places.find((p) => p.id === id)!;

/** Una campaña en memoria, con sus combates */
function setUp(at: { x: number; y: number } | null, { fighting = false } = {}) {
  const campaign: any = { worldX: at?.x ?? null, worldY: at?.y ?? null, worldZ: 0, days: 0, journey: null };
  const combats: any[] = [];
  const told: string[] = [];
  const prisma: any = {
    campaign: { findUniqueOrThrow: async () => ({ ...campaign }), update: ({ data: { days, journey, ...data } }: any) => Object.assign(campaign, data, journey === undefined ? {} : { journey: journey?.to ? journey : null }, days ? { days: campaign.days + days.increment } : {}) },
    combat: {
      count: async () => (fighting ? 1 : 0),
      findFirst: async ({ where }: any) => combats.find((c) => ['worldX', 'worldY', 'worldZ', 'mapZone', 'mapPlace'].every((k) => c[k] === where[k] || (c[k] && where[k]?.not === null))) ?? null,
    },
    dayPassed: { create: ({ data }: any) => data },
    gameEvent: { create: ({ data }: any) => { told.push(data.text); return data; } },
    $transaction: (steps: unknown[]) => Promise.all(steps),
  };
  const access: any = { assertMaster: async () => ({ code: 'X' }), assertNotFinished: async () => undefined };
  const lock: any = { campaign: (_id: string, action: () => unknown) => action(), characters: (_ids: string[], action: () => unknown) => action() };
  const rested: string[] = [];
  const characters: any = { rest: async (id: string, type: string) => { rested.push(`${id} ${type}`); } };
  Object.assign(prisma, {
    campaignMember: { findMany: async () => [{ character: { id: 'kael', name: 'Kael' } }] },
    combatParticipant: { findMany: async () => [] },
    npcInstance: { findMany: async () => [] },
  });
  const service = new PositionService(prisma, content, new WorldService(content), { worldOf: async () => world } as any, access, lock, { emit: jest.fn() } as any, new TimeService(prisma, content, characters));
  return { service, rested, campaign, combats, told };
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

  it('la tienda de una ciudad se cierra si los colocan en otro sitio', async () => {
    const { service, campaign } = setUp(place('valtor'));
    campaign.openShopId = 'valtor__la_novena_legion';
    await service.place('c', 'm', { x: 43, y: 66, z: 1 });
    expect(campaign.openShopId).toBe('valtor__la_novena_legion');
    await service.place('c', 'm', { ...place('arcos'), z: 0 });
    expect(campaign.openShopId).toBeNull();
  });

  it('puede quedarse a medio camino', async () => {
    const { service, told } = setUp(place('valtor'));
    await service.travel('c', 'm', { ...place('arcos'), onFoot: true, days: 6 });
    expect(told).toEqual(['El grupo viaja 6 días a pie y se detiene a 3 días de Valtor, en el camino a Arcos (Valtoria). Aún les quedan 22 días hasta Arcos.']);
  });

  it('pasan los días del viaje, y durmiendo por el camino se recuperan', async () => {
    const { service, campaign, rested, told } = setUp(place('valtor'));
    await service.travel('c', 'm', { ...place('arcos'), onFoot: false, rests: true });
    expect([campaign.days, campaign.journey, rested]).toEqual([14, null, ['kael long']]);
    expect(told[0]).toContain('Duermen por el camino');
  });

  it('si algo les sale al paso se paran, y pueden seguir hasta llegar', async () => {
    const { service, campaign } = setUp(place('valtor'));
    const random = jest.spyOn(Math, 'random').mockReturnValue(0.05);
    const { journey } = await service.travel('c', 'm', { ...place('arcos'), onFoot: false, encounters: true });
    expect(journey).toMatchObject({ to: { x: 56, y: 60 }, name: 'Arcos (Valtoria)', encounters: true });
    expect(content.findAll('travel_events').map((e: any) => e.id)).toContain(journey!.eventId);
    expect(campaign.days).toBeGreaterThan(0.6); // en el camino: a menos de eso seguirían en Valtor
    expect(campaign.days).toBeLessThan(2);
    random.mockReturnValue(0.9);
    await service.travel('c', 'm', { ...place('arcos'), onFoot: false, encounters: true });
    expect(campaign.journey).toBeNull();
    expect(campaign.days).toBeCloseTo(14, 0);
    random.mockRestore();
  });

  it('lo que sale al paso ocurre en el camino, no en un pueblo', async () => {
    for (let i = 0; i < 40; i++) {
      const { service } = setUp(place('valtor'));
      const { position, journey } = await service.travel('c', 'm', { ...place('castra'), onFoot: true, encounters: true });
      if (journey?.eventId) expect(position.placeId).toBeNull();
    }
  });

  it('colocarlos en otro sitio deja el viaje; bajar a una cueva del camino, no', async () => {
    const { service, campaign } = setUp(place('valtor'));
    await service.travel('c', 'm', { ...place('arcos'), onFoot: false, days: 6 });
    expect(campaign.journey).toMatchObject({ eventId: null, daysLeft: 8 });
    await service.place('c', 'm', { x: campaign.worldX, y: campaign.worldY, z: -1 });
    expect(campaign.journey).not.toBeNull();
    await service.place('c', 'm', { ...place('valtor'), z: 0 });
    expect(campaign.journey).toBeNull();
  });

  it('con un suceso del viaje sin resolver, se pelea donde ocurre', async () => {
    const { service, campaign } = setUp({ x: 45, y: 66 });
    campaign.journey = { eventId: 'boarders' };
    expect(await service.battlefield('c', 'm', {})).toMatchObject({ place: 'deck', floor: 'wood' });
    expect((await service.battlefield('c', 'm', { place: 'house' })).place).toBe('house'); // manda lo que elija el máster
    campaign.journey = null;
    expect((await service.battlefield('c', 'm', {})).place).not.toBe('deck');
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
    // El calendario avanza los días que se han contado
    expect([journeyDays(trip, 1), journeyDays(trip, 2.5 / trip.days), journeyDays(trip, 0.5 / trip.days)]).toEqual([28, 3, 0.5]);
  });
});

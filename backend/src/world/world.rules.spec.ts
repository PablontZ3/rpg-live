import { readFileSync } from 'fs';
import { join } from 'path';
import { withSequels } from '../content/adventures.rules';
import { World, daysText, worldProblems } from './world.rules';

const read = (file: string) => JSON.parse(readFileSync(join(__dirname, '../../content', file), 'utf-8'));
const [data] = read('world.json');
const world = new World(data);
const at = (name: string) => data.places.find((p: any) => p.name === name)!;
const ground = (x: number, y: number, z = 0) => ({ x, y, z });

describe('el mundo', () => {
  it('está bien escrito', () => {
    expect(worldProblems([data], read('zones.json').map((z: any) => z.id))).toEqual([]);
    const wrong = { ...data, places: [...data.places, { ...data.places[0], id: 'x', territory: 'nada', x: 0, y: 0 }] };
    expect(worldProblems([wrong], ['plains']).length).toBeGreaterThan(2);
  });

  it('las aventuras ocurren en un punto que existe', () => {
    for (const { id, at: spot } of withSequels(read('adventures.json'))) {
      expect({ id, onLand: !!spot && !!world.territoryAt(spot) }).toEqual({ id, onLand: true });
    }
  });

  it('dice qué hay en cada punto y con qué se pelea ahí', () => {
    expect(world.describe({ ...at('Valtor'), z: 0 })).toMatchObject({ placeId: 'valtor', text: 'Valtor (Valtoria)', zone: 'plains', site: 'street' });
    expect(world.describe({ ...at('Altarriba'), z: 0 }).text).toBe('Altarriba');
    expect(world.describe({ ...at('Valtor'), z: -1 })).toMatchObject({ zone: 'underground', site: 'cave', text: 'Valtor (Valtoria), bajo tierra' });
    expect(world.describe({ ...at('Nácar'), z: 1 })).toMatchObject({ zone: 'ice', site: 'house' });
    expect(world.describe(ground(5, 5))).toMatchObject({ territory: null, zone: 'coast' });
    // A sus puertas es como estar dentro, y siempre en el mismo punto
    expect(world.settle(ground(43.3, 65.8))).toEqual(ground(43, 66));
  });

  it('en un camino dice entre qué dos sitios', () => {
    const trip = world.journey(at('Valtor'), at('Arcos'))!;
    expect(trip.days).toBeCloseTo(14);
    const spot = world.describe({ ...world.along(trip, 4), z: 0 });
    expect(spot).toMatchObject({ site: 'clearing', placeId: null, text: 'a 4 días de Valtor, en el camino a Arcos (Valtoria)' });
    // Y desde ahí se sigue por donde se iba
    expect(world.journey(spot, at('Arcos'))!.days).toBeCloseTo(10, 0);
    expect(world.journey(spot, at('Valtor'))!.days).toBeCloseTo(4, 0);
  });

  it('se llega a todos los lugares, y a pie se tarda el doble', () => {
    for (const place of data.places) expect(world.journey(at('Valtor'), place)).not.toBeNull();
    const [riding, walking] = [false, true].map((onFoot) => world.journey(at('Valtor'), at('Castra'), onFoot)!.days);
    expect(walking).toBeCloseTo(riding * 2);
    expect(world.journey(at('Puertoclaro'), at('Últimaluz'), true)).toMatchObject({ days: 11, legs: [{ by: 'sea', to: 'Últimaluz', days: 11 }] });
  });

  it('tarda lo que dice la tabla de la biblia del mundo', () => {
    const days = (from: string, to: string) => Math.round(world.journey(at(from), at(to))!.days);
    expect([days('Valtor', 'Nácar'), days('Valtor', 'Cayado'), days('Castra', 'Sahira'), days('Frentealta', 'Tresaguas'), days('Nácar', 'Frentealta')]).toEqual([80, 96, 87, 84, 194]);
  });

  it('por el campo tarda más, y no cruza el mar andando', () => {
    const field = ground(50, 64);
    const trip = world.journey(at('Valtor'), field)!;
    expect(trip.legs[trip.legs.length - 1]).toMatchObject({ by: 'field', to: null });
    expect(trip.path[trip.path.length - 1].slice(0, 2)).toEqual([50, 64]);
    const overseas = world.journey(at('Valtor'), at('Frentealta'))!;
    expect(overseas.path.every(([x, y], i) => i === 0 || world.territoryAt({ x, y }) !== null || overseas.legs.some((l) => l.by === 'sea'))).toBe(true);
  });

  it('el viaje avanza sin saltos', () => {
    const trip = world.journey(ground(50, 64), at('Sahira'))!;
    trip.path.slice(1).forEach(([, , days], i) => expect(days).toBeGreaterThanOrEqual(trip.path[i][2]));
    expect(trip.legs.reduce((sum, l) => sum + l.days, 0)).toBeCloseTo(trip.days);
    expect(world.along(trip, 0)).toEqual({ x: 50, y: 64 });
    expect(world.along(trip, trip.days + 5)).toEqual({ x: at('Sahira').x, y: at('Sahira').y });
  });

  it('a los pueblos se llega, y se tarda lo mismo a la ida que a la vuelta', () => {
    const small = data.places.filter((p: any) => p.text);
    expect(small.length).toBeGreaterThan(80);
    for (const place of small) {
      const [there, back] = [world.journey(at('Valtor'), place), world.journey(place, at('Valtor'))];
      expect({ id: place.id, days: there?.days.toFixed(3) }).toEqual({ id: place.id, days: back?.days.toFixed(3) });
    }
    // Parar en uno del camino no alarga el viaje
    const [first, second] = [world.journey(at('Muralla'), at('Veteranos'))!, world.journey(at('Veteranos'), at('Castra'))!];
    expect(first.days + second.days).toBeCloseTo(world.journey(at('Muralla'), at('Castra'))!.days);
  });

  it('cada territorio tiene pueblos, y ninguno se confunde con el de al lado', () => {
    for (const t of data.territories) expect({ id: t.id, enough: data.places.filter((p: any) => p.territory === t.id && p.text).length >= 3 }).toEqual({ id: t.id, enough: true });
    for (const place of data.places) expect(world.describe({ ...place, z: 0 }).placeId).toBe(place.id);
    expect(world.describe({ ...at('El Peaje'), z: 0 })).toMatchObject({ site: 'house', about: expect.stringContaining('Cobran') });
  });

  it('con los lugares de un máster, el resto del mundo no cambia', () => {
    const mine = { id: 'mio', name: 'Aldea Mía', kind: 'hamlet' as const, territory: 'valtoria', x: 47, y: 70, text: 'Es nuestra.' };
    const ours = world.with([mine]);
    expect(ours.describe(ground(47.2, 70))).toMatchObject({ placeId: 'mio', x: 47, y: 70, text: 'Aldea Mía (Valtoria)', about: 'Es nuestra.' });
    expect(world.describe(ground(47.2, 70)).placeId).toBeNull();
    expect(ours.journey(at('Valtor'), mine)!.days).toBeCloseTo(world.journey(at('Valtor'), mine)!.days);
    expect(ours.journey(at('Valtor'), at('Sahira'))!.days).toBe(world.journey(at('Valtor'), at('Sahira'))!.days);
  });

  it('dice los días', () => {
    expect([0.3, 1.2, 13.6].map(daysText)).toEqual(['menos de un día', '1 día', '14 días']);
  });
});

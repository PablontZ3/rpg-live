import { readFileSync } from 'fs';
import { join } from 'path';
import { calendarProblems, dateText } from './calendar.rules';
import { nextIncident, pickEvent, travelProblems } from './travel.rules';

const read = (type: string) => JSON.parse(readFileSync(join(__dirname, '../../content', `${type}.json`), 'utf-8'));
const events = read('travel_events');

describe('lo que pasa por el camino', () => {
  it('los JSON no tienen errores, y en cualquier zona puede pasar algo', () => {
    expect(travelProblems(events, read('zones').map((z: any) => z.id), read('enemies').map((e: any) => e.category), read('places').map((p: any) => p.id), read('enemies').map((e: any) => e.id))).toEqual([]);
    expect(travelProblems([{ id: 'x', name: 'x', text: '', by: ['air' as any], zones: ['luna'], fight: 'imposible' as any, foes: ['Nadie'], enemies: ['nadie'], site: { place: 'nube', zone: 'luna' } }], [], [], [], [])).toHaveLength(8);
    expect(calendarProblems(read('calendar'))).toEqual([]);
  });

  it('un viaje de 36 días a caballo trae unos cuantos sucesos, no uno cada día', () => {
    const trip = { days: 36, legs: [{ by: 'road' as const, to: null, days: 36 }] };
    let total = 0;
    for (let i = 0; i < 500; i++) {
      for (let left = trip.days; left > 0;) {
        const next = nextIncident({ days: left, legs: [{ ...trip.legs[0], days: left }] });
        if (!next) break;
        expect(next.day).toBeLessThan(left);
        total++;
        left -= next.day;
      }
    }
    expect(total / 500).toBeGreaterThan(2);
    expect(total / 500).toBeLessThan(6);
  });

  it('no mira más allá de donde se paran, y sabe si iban en barco', () => {
    const trip = { days: 10, legs: [{ by: 'road' as const, to: null, days: 4 }, { by: 'sea' as const, to: null, days: 6 }] };
    const seventh = () => { let n = 0; return () => (n++ < 12 ? 0.9 : 0.01); };
    expect(nextIncident(trip, 3, 0, seventh())).toBeNull();
    expect(nextIncident(trip, 10, 0, seventh())).toMatchObject({ by: 'sea' });
  });

  it('no para más de tres veces en un viaje, ni nada más salir de la anterior', () => {
    const trip = { days: 40, legs: [{ by: 'road' as const, to: null, days: 40 }] };
    expect(nextIncident(trip, 40, 0, () => 0)!.day).toBeLessThan(1);
    expect(nextIncident(trip, 40, 2, () => 0)!.day).toBeGreaterThan(2);
    expect(nextIncident(trip, 40, 3, () => 0)).toBeNull();
  });

  it('elige algo que encaje con el sitio y no lo repite mientras quede otra cosa', () => {
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      const event = pickEvent(events, 'sea', 'coast', seen)!;
      expect(event.by).toContain('sea');
      expect(seen).not.toContain(event.id);
      seen.push(event.id);
    }
    for (let i = 0; i < 50; i++) expect(pickEvent(events, 'road', 'desert', [])!.zones ?? ['desert']).toContain('desert');
  });
});

describe('el calendario', () => {
  it('cuenta los días por estaciones y cambia de año', () => {
    const [calendar] = read('calendar');
    expect([0, 0.9, 36.4, 90, 359, 360].map((d) => dateText(d, calendar))).toEqual(['día 1 de primavera de 1150', 'día 1 de primavera de 1150', 'día 37 de primavera de 1150', 'día 1 de verano de 1150', 'día 90 de invierno de 1150', 'día 1 de primavera de 1151']);
  });
});

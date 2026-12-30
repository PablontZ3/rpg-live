import { readFileSync } from 'fs';
import { join } from 'path';
import { Place, Zone, generateMap, hasBottleneck, mapgenProblems } from './combat.mapgen';
import { Ground, Terrain, mapProblems, safeCells } from './combat.terrain';
import { placeCombatants } from './combat.grid';

const read = (file: string) => JSON.parse(readFileSync(join(__dirname, '../../content', file), 'utf-8'));
const kinds: Terrain[] = read('terrain.json');
const zones: Zone[] = read('zones.json');
const places: Place[] = read('places.json');
const zone = (id: string) => zones.find((z) => z.id === id)!;
const place = (id: string) => places.find((p) => p.id === id)!;
const SEEDS = Array.from({ length: 25 }, (_, i) => `sitio ${i}`);

describe('mapas generados', () => {
  it('zones.json y places.json no tienen errores', () => {
    expect(mapgenProblems(zones, places, kinds)).toEqual([]);
  });

  it('cada suelo existe, y siempre hay uno', () => {
    const floors = read('floors.json').map((f: any) => f.id);
    for (const { floor } of [...zones, ...read('maps.json')]) expect(floors).toContain(floor);
    for (const { floor } of places) if (floor) expect(floors).toContain(floor);
  });

  it('avisa de lo que está mal escrito', () => {
    const wrong = { ...place('house'), width: 40, zoneShare: 3, features: [{ terrain: 'nada', shape: 'scatter' as const }] };
    expect(mapgenProblems([], [wrong], kinds)).toHaveLength(4);
  });

  it.each(places.map((p) => [p.id, p] as const))('%s: mide lo suyo, se llega a todas partes sin quemarse y cabe la gente', (_, p) => {
    for (const z of zones) {
      for (const seed of SEEDS) {
        const rows = generateMap(z, p, seed, kinds);
        expect([rows.length, rows[0].length]).toEqual([p.height, p.width]);
        expect(mapProblems([{ id: `${z.id} ${seed}`, name: 'M', rows }], kinds)).toEqual([]);
        expect(hasBottleneck(safeCells(new Ground(rows, kinds)).safe)).toBe(false);
        const ids = (side: string, n: number) => Array.from({ length: n }, (_, i) => `${side}${i}`);
        const cells = Object.values(placeCombatants(ids('p', 8), ids('e', 14), {}, Math.random, new Ground(rows, kinds)));
        expect(new Set(cells.map(({ x, y }) => `${x},${y}`)).size).toBe(22);
      }
    }
  });

  it('reconoce un paso donde un solo caído dejaría a los demás sin camino', () => {
    const cells = (...rows: string[]) => rows.flatMap((row, y) => [...row].flatMap((c, x) => (c === '.' ? [{ x, y }] : [])));
    expect(hasBottleneck(cells('..#..', '.....', '..#..'))).toBe(true);
    expect(hasBottleneck(cells('..#..', '..#..'))).toBe(true);
    expect(hasBottleneck(cells('....', '...#', '..##'))).toBe(true); // rincón al que se entra por una
    expect(hasBottleneck(cells('.....', '.....', '..#..'))).toBe(false);
  });

  it('volver al mismo sitio da el mismo mapa, y otro sitio, otro', () => {
    const at = (seed: string) => generateMap(zone('forest'), place('open_field'), seed, kinds).join();
    expect(at('120,45')).toBe(at('120,45'));
    expect(new Set(SEEDS.map(at)).size).toBe(SEEDS.length);
  });

  it('dentro de una casa no hay nada de la zona, y en el campo sí', () => {
    const has = (p: string, symbol: string) => SEEDS.some((seed) => generateMap(zone('volcano'), place(p), seed, kinds).join('').includes(symbol));
    expect([has('house', '!'), has('open_field', '!')]).toEqual([false, true]);
  });
});

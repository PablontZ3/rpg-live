import { readFileSync } from 'fs';
import { join } from 'path';
import { Ground, Terrain, isBare, mapProblems, terrainKindProblems, terrainProblem } from './combat.terrain';
import { Cell } from './combat.grid';

const read = (file: string) => JSON.parse(readFileSync(join(__dirname, '../../content', file), 'utf-8'));
const kinds: Terrain[] = read('terrain.json');
const maps: { id: string; name: string; rows: string[] }[] = read('maps.json');
const at = (x: number, y: number): Cell => ({ x, y });
const ground = (rows: string[], ignores: string[] = []) => new Ground(Array.from({ length: 10 }, (_, y) => (rows[y] ?? '').padEnd(10, '.')), kinds, ignores);

describe('contenido', () => {
  it('terrain.json y maps.json no tienen errores', () => {
    expect([...terrainKindProblems(kinds), ...mapProblems(maps, kinds)]).toEqual([]);
  });

  it('los enemigos solo ignoran terrenos que existen', () => {
    const ids = kinds.map((k) => k.id);
    expect(read('enemies.json').flatMap((e: any) => e.ignoresTerrain ?? []).filter((id: string) => !ids.includes(id))).toEqual([]);
  });

  it.each([
    ['le faltan filas', ['..........']],
    ['es demasiado grande', Array(17).fill('.'.repeat(17))],
    ['una fila es corta', [...Array(9).fill('..........'), '...']],
    ['hay un símbolo desconocido', [...Array(9).fill('..........'), '....?.....']],
    ['no es un mapa', 'nada'],
  ])('rechaza un terreno si %s', (_, rows) => {
    expect(terrainProblem(rows, kinds)).not.toBeNull();
  });

  it('avisa de un mapa partido en dos', () => {
    expect(mapProblems([{ id: 'm', name: 'M', rows: Array(10).fill('....!!....') }], kinds)).toHaveLength(1);
    expect(isBare(Array(10).fill('..........'))).toBe(true);
  });
});

describe('línea de visión', () => {
  it('un muro corta la recta, y el agua y la lava no', () => {
    expect(ground(['..#..']).sees(at(0, 0), at(4, 0))).toBe(false);
    expect(ground(['.~!..']).sees(at(0, 0), at(4, 0))).toBe(true);
    expect(ground(['', '..#..']).sees(at(0, 0), at(4, 0))).toBe(true);
  });

  it('rozar una esquina no corta; colarse entre dos muros en diagonal, sí', () => {
    expect(ground(['.#', '..']).sees(at(0, 0), at(1, 1))).toBe(true);
    expect(ground(['.#', '#.']).sees(at(0, 0), at(1, 1))).toBe(false);
  });

  it('quien está junto al muro no se estorba a sí mismo, y se ve igual en los dos sentidos', () => {
    const map = ground(['..........', '...##.....', '...#...#..', '......##..', '.#........', '........#.', '..##......', '..#...#...', '.....##...']);
    const cells = Array.from({ length: 100 }, (_, i) => at(i % 10, Math.floor(i / 10)));
    for (const a of cells) for (const b of cells) expect(map.sees(a, b)).toBe(map.sees(b, a));
    for (const a of cells) expect(map.sees(a, at(a.x + 1, a.y))).toBe(true);
  });
});

describe('a quién afecta', () => {
  it('quien ignora un terreno lo pisa como si fuera suelo, pero no atraviesa muros', () => {
    const forAll = ground(['!~#']);
    expect([forAll.harm(at(0, 0))?.id, forAll.cost(at(1, 0)), forAll.hampers(at(1, 0))?.id]).toEqual(['lava', 2, 'water']);
    const flying = ground(['!~#'], ['lava', 'water', 'wall']);
    expect([flying.harm(at(0, 0)), flying.cost(at(1, 0)), flying.hampers(at(1, 0)), flying.blocks(at(2, 0))]).toEqual([undefined, 1, undefined, true]);
  });

  it('sin terreno no cambia nada', () => {
    const flat = new Ground(null, kinds);
    expect([flat.isRough, flat.blocks(at(0, 0)), flat.cost(at(0, 0)), flat.sees(at(0, 0), at(9, 9))]).toEqual([false, false, 1, true]);
  });
});

import { readFileSync } from 'fs';
import { join } from 'path';
import { FaithDefinition, OriginDefinition, originProblems } from './origin.rules';

const load = (file: string) => JSON.parse(readFileSync(join(__dirname, '../../content', `${file}.json`), 'utf-8'));

describe('content/origins.json y content/faiths.json', () => {
  const origins: OriginDefinition[] = load('origins');
  const faiths: FaithDefinition[] = load('faiths');
  const known = {
    territories: load('world').flatMap((w: any) => w.territories.map((t: any) => t.id)) as string[],
    races: load('races').map((r: any) => r.id) as string[],
  };

  it('no tienen errores, y hay un origen por territorio del mapa', () => {
    expect(originProblems(origins, faiths, known)).toEqual([]);
  });

  it('no repiten ids', () => {
    for (const entries of [origins, faiths]) expect(new Set(entries.map((e) => e.id)).size).toBe(entries.length);
  });

  it('los territorios se llaman igual que en el mapa', () => {
    const names = new Map(load('world').flatMap((w: any) => w.territories.map((t: any) => [t.id, t.name])));
    for (const origin of origins) if (names.has(origin.id)) expect(origin.name).toBe(names.get(origin.id));
  });

  it('son solo historia: ninguno lleva atributos, objetos ni oro', () => {
    for (const entry of [...origins, ...faiths]) {
      for (const key of Object.keys(entry)) expect(['id', 'name', 'region', 'description', 'faiths', 'races']).toContain(key);
    }
  });

  it('avisa de una fe y una raza que no existen, y de un territorio sin origen', () => {
    const origin = { id: 'x', name: 'X', region: 'R', description: 'D', faiths: ['nada'], races: ['nadie'] };
    expect(originProblems([origin], [], { territories: ['y'], races: [] })).toHaveLength(3);
  });
});

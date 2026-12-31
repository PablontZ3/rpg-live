import { readFileSync } from 'fs';
import { join } from 'path';
import { siteProblems } from './sites.rules';

const load = (file: string) => JSON.parse(readFileSync(join(__dirname, '../../content', `${file}.json`), 'utf-8'));
const sites = load('sites');
const worlds = load('world');
const content = { sites, worlds, shops: load('shops'), markets: load('markets') };

describe('sitios de las ciudades', () => {
  it('no tienen errores', () => {
    expect(siteProblems(content)).toEqual([]);
  });

  it('toda ciudad tiene dónde dormir y dónde comprar, y todo lugar, su descripción', () => {
    for (const place of worlds[0].places) {
      expect([place.id, !!place.text]).toEqual([place.id, true]);
      if (!['capital', 'city'].includes(place.kind)) continue;
      const here = sites.filter((s: any) => s.place === place.id);
      expect([place.id, here.length >= 4, here.some((s: any) => s.shop && !s.hidden)]).toEqual([place.id, true, true]);
    }
  });

  it('cada territorio tiene su mercado', () => {
    expect(content.markets.map((m: any) => m.id).sort()).toEqual(worlds[0].territories.map((t: any) => t.id).sort());
  });

  it('no nombran a nadie que pueda dejar de estar ahí en alguna rama del mundo', () => {
    const texts = JSON.stringify([sites, worlds[0].places]);
    const names = ['Aurelio', 'Rodrik', 'Isolde', 'Ysolda', 'Brennus', 'Adalwin', 'Eidra', 'Torvald', 'Sigrun', 'Aslaug', 'Eirik', 'Idrén', 'Ishara', 'Saelwyn', 'Azariel', 'Clemencia', 'Grosha'];
    expect(names.filter((name) => texts.includes(name))).toEqual([]);
  });

  it('avisa de lo mal escrito', () => {
    const wrong = [
      { id: 'blacksmith', place: 'nada', kind: 'Posada', name: 'A', text: 'b' },
      { id: 'x', place: 'valtor', kind: 'Herrería', name: 'A', text: 'b', shop: 'nada' },
      { id: 'y', place: 'valtor', kind: 'Herrería', name: 'A', text: 'b', shop: 'nada' },
    ];
    expect(siteProblems({ ...content, sites: wrong })).toEqual([
      expect.stringContaining('no existe el lugar "nada"'),
      expect.stringContaining('ya es de una tienda'),
      expect.stringContaining('no existe la tienda "nada"'),
      expect.stringContaining('no existe la tienda "nada"'),
      expect.stringContaining('ya hay otra tienda'),
    ]);
  });
});

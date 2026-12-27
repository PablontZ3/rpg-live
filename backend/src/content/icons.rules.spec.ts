import { readFileSync } from 'fs';
import { join } from 'path';
import { iconProblems } from './icons.rules';

const load = (file: string): any[] => JSON.parse(readFileSync(join(__dirname, '../../content', `${file}.json`), 'utf-8'));

describe('content/icons.json', () => {
  const icons = load('icons');
  const enemies = load('enemies');

  it('no tiene errores ni ids repetidos', () => {
    expect(iconProblems(icons, enemies)).toEqual([]);
    expect(new Set(icons.map((i) => i.id)).size).toBe(icons.length);
  });

  it('cada enemigo e invocación tiene un icono distinto', () => {
    expect(enemies.filter((e) => !e.icon).map((e) => e.id)).toEqual([]);
    expect(new Set(enemies.map((e) => e.icon)).size).toBe(enemies.length);
  });

  it('avisa de un dibujo mal copiado, de que falta el de por defecto y de un icono que no existe', () => {
    expect(iconProblems([{ id: 'a', path: '<svg>' }], [{ id: 'goblin', icon: 'b' }, { id: 'sin_icono' }])).toHaveLength(3);
  });
});

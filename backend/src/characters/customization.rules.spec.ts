import { readFileSync } from 'fs';
import { join } from 'path';
import { CustomizationOption, NPC_PORTRAIT, customizationProblems, styleError, traitsError } from './customization.rules';

const load = (file: string) => JSON.parse(readFileSync(join(__dirname, '../../content', `${file}.json`), 'utf-8'));

describe('elegir una opción de personalización', () => {
  const title: CustomizationOption = { id: 't', type: 'title', name: 'Matadragones', minLevel: 15 };

  it('rechaza lo que no existe o es de otro tipo', () => {
    expect(styleError('portrait', undefined, 1)).toMatch('no existe');
    expect(styleError('portrait', title, 20)).toMatch('no existe');
  });

  it('un título con nivel solo se puede elegir al alcanzarlo', () => {
    expect(styleError('title', title, 14)).toMatch('nivel 15');
    expect(styleError('title', title, 15)).toBeNull();
  });
});

describe('content/customization.json', () => {
  const options: CustomizationOption[] = load('customization');
  const classes: string[] = load('classes').map((c: any) => c.id);
  const owners = new Set([NPC_PORTRAIT, ...classes, ...load('races').map((r: any) => r.id)]);

  it('no tiene errores ni ids repetidos', () => {
    expect(options.flatMap((o) => customizationProblems(o, (id) => owners.has(id)).map((p) => `${o.id}: ${p}`))).toEqual([]);
    expect(new Set(options.map((o) => o.id)).size).toBe(options.length);
  });

  it('avisa de un retrato sin dibujo, un color mal escrito y una clase que no existe', () => {
    const problems = (option: Partial<CustomizationOption>) => customizationProblems({ id: 'x', name: 'X', type: 'color', ...option }, () => false);
    expect(problems({ type: 'portrait', suggestedFor: ['nadie'] })).toHaveLength(2);
    expect(problems({ hex: 'rojo' })).toHaveLength(1);
  });

  it('desde el nivel 1 hay de todo donde elegir', () => {
    for (const type of ['portrait', 'color', 'title', 'trait'] as const) {
      expect(options.filter((o) => styleError(type, o, 1) === null).length).toBeGreaterThanOrEqual(8);
    }
  });

  it('los rasgos son tres, uno de cada tipo', () => {
    const traits = (...categories: string[]) => categories.map((category) => ({ category }));
    expect(traitsError(traits('Manías', 'Virtudes', 'Defectos'))).toBeNull();
    expect(traitsError([])).toBe('Elige un rasgo de cada tipo. Falta una virtud, un defecto y una manía.');
    expect(traitsError(traits('Virtudes', 'Virtudes', 'Manías'))).toContain('Falta un defecto');
    expect(traitsError(traits('Virtudes', 'Virtudes', 'Manías', 'Defectos'))).toContain('Solo se elige');
  });
});

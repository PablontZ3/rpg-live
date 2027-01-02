import { readFileSync } from 'fs';
import { join } from 'path';
import { CHECK_STATS } from './check.rules';
import { Proficiency, contentCheckProblem, countedTraits, edgeOn, edgeProblems, learnProblem, learnedSource } from './proficiency.rules';

const read = (file: string) => JSON.parse(readFileSync(join(process.cwd(), 'content', file), 'utf-8'));
const proficiencies: Proficiency[] = read('proficiencies.json');
const backgrounds = read('backgrounds.json');
const traits = read('customization.json').filter((o: any) => o.type === 'trait');
const exists = (id: string) => proficiencies.some((p) => p.id === id);

const merchant = { name: 'Mercader', advantages: ['persuasion'], disadvantages: ['athletics'] };
const honest = { name: 'Honestidad', category: 'Virtudes', advantages: ['persuasion'] };
const distrust = { name: 'Desconfianza', category: 'Defectos', disadvantages: ['persuasion'] };

describe('ventaja y desventaja en una pericia', () => {
  it('no se acumulan, y una de cada se anulan haya las que haya', () => {
    expect(edgeOn([merchant, honest], 'persuasion')).toEqual({ edge: 'advantage', reason: 'Ventaja por Mercader y Honestidad' });
    expect(edgeOn([merchant], 'athletics').edge).toBe('disadvantage');
    expect(edgeOn([merchant, honest, distrust], 'persuasion')).toEqual({ edge: null, reason: 'Se anulan: ventaja por Mercader y Honestidad y desventaja por Desconfianza' });
    expect(edgeOn([merchant], 'history')).toEqual({ edge: null, reason: null });
  });

  it('lo que marca el máster cuenta como una más, también sin pericia', () => {
    expect(edgeOn([merchant], 'athletics', 'advantage').edge).toBeNull();
    expect(edgeOn([merchant], null, 'disadvantage')).toEqual({ edge: 'disadvantage', reason: 'Desventaja por el máster' });
    expect(edgeOn([merchant], null).edge).toBeNull();
  });

  it('de dos rasgos del mismo tipo solo cuenta el primero', () => {
    const brave = { name: 'Valentía', category: 'Virtudes' };
    expect(countedTraits([honest, brave, distrust])).toEqual([honest, distrust]);
  });
});

describe('contenido de las pericias', () => {
  it('cada una es de un atributo, y entre todas los usan todos', () => {
    expect(new Set(proficiencies.map((p) => p.stat))).toEqual(new Set(CHECK_STATS));
  });

  it('cada trasfondo da dos ventajas y una desventaja', () => {
    for (const b of backgrounds) expect([b.id, b.advantages?.length, b.disadvantages?.length, edgeProblems(b, exists)]).toEqual([b.id, 2, 1, []]);
  });

  it('una virtud da ventaja, un defecto desventaja y una manía, una de cada', () => {
    const expected: Record<string, [number, number]> = { Virtudes: [1, 0], Defectos: [0, 1], Manías: [1, 1] };
    for (const t of traits) expect([t.id, [t.advantages?.length ?? 0, t.disadvantages?.length ?? 0], edgeProblems(t, exists)]).toEqual([t.id, expected[t.category], []]);
  });

  it('las tiradas ya escritas llevan pericia, y ninguna pericia se queda sin usar', () => {
    const checks = [...read('adventures.json').flatMap((a: any) => a.scenes), ...read('travel_events.json'), ...read('defeats.json')].map((x) => x.check).filter(Boolean);
    expect(checks.map((c) => contentCheckProblem(c, proficiencies)).filter(Boolean)).toEqual([]);
    expect(proficiencies.filter((p) => !checks.some((c) => c.proficiency === p.id))).toEqual([]);
  });

  it('avisa de lo mal escrito', () => {
    expect(edgeProblems({ name: 'X', advantages: ['nope', 'history'], disadvantages: ['history'] }, exists)).toHaveLength(2);
    expect(contentCheckProblem({ label: 'X', stat: 'str', proficiency: 'history' }, proficiencies)).toContain('su pericia');
    expect(contentCheckProblem({ label: 'X', stat: 'str' }, proficiencies)).toContain('no tiene');
  });
});

describe('pericias que dan los niveles', () => {
  const stealth = { id: 'stealth', name: 'Sigilo', stat: 'dex' as const };

  it('una a nivel 5, 10 y 15, y no donde ya hay ventaja', () => {
    expect(learnProblem(4, [], [], stealth)).toBe('La próxima pericia se elige en el nivel 5.');
    expect(learnProblem(5, [], [], stealth)).toBeNull();
    expect(learnProblem(9, ['history'], [], stealth)).toBe('La próxima pericia se elige en el nivel 10.');
    expect(learnProblem(20, ['history', 'arcana', 'nature'], [], stealth)).toContain('todas');
    expect(learnProblem(10, [], [{ name: 'Ladrón', advantages: ['stealth'] }], stealth)).toBe('Ya tienes ventaja en Sigilo.');
  });

  it('quien baja de nivel deja de contar con las últimas', () => {
    expect(learnedSource(20, ['history', 'stealth']).advantages).toEqual(['history', 'stealth']);
    expect(edgeOn([learnedSource(9, ['history', 'stealth'])], 'stealth').edge).toBeNull();
    expect(edgeOn([learnedSource(5, ['history', 'stealth']), { name: 'Despiste', disadvantages: ['history'] }], 'history')).toEqual({ edge: null, reason: 'Se anulan: ventaja por experiencia y desventaja por Despiste' });
  });
});

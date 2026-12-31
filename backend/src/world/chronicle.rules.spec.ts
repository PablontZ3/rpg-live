import { readFileSync } from 'fs';
import { join } from 'path';
import { Clock, Hero, Outcome, chronicleProblems, findSubject, newsReach, newsText, ofName, outcomeProblem, ownSubjectId } from './chronicle.rules';

const read = (type: string) => JSON.parse(readFileSync(join(__dirname, '../../content', `${type}.json`), 'utf-8'));
const content = { worlds: read('world'), figures: read('figures'), outcomes: read('outcomes') as Outcome[] };
const outcome = (id: string) => content.outcomes.find((o) => o.id === id)!;
const king = findSubject('figure:rodrik', content)!;
const kael: Hero = { characterId: 'k', ownerId: 'fabio', name: 'Kael', race: 'Enano', className: 'Guerrero', appearance: 'Barba roja y un ojo de cristal.' };

describe('la crónica del mundo', () => {
  it('los JSON no tienen errores, y todas las aventuras dejan algo en ella', () => {
    expect(chronicleProblems(content, read('adventures'))).toEqual([]);
    for (const { id, scenes } of read('adventures')) expect([id, scenes.some((s: any) => s.quest?.deed)]).toEqual([id, true]);
    expect(new Set(content.figures.map((f: any) => f.id)).size).toBe(content.figures.length);
  });

  it('avisa de lo que no existe', () => {
    const quest = (deed: object) => [{ id: 'x', scenes: [{ quest: { deed: { text: 'T', subjectId: 'figure:rodrik', outcome: 'dies', ...deed } } }] }] as any;
    expect(chronicleProblems(content, quest({}))).toEqual([]);
    expect(chronicleProblems(content, quest({ subjectId: 'figure:nadie' }))).toHaveLength(1);
    expect(chronicleProblems(content, quest({ outcome: 'ruined' }))).toHaveLength(1);
    expect(chronicleProblems({ ...content, figures: [{ ...content.figures[0], place: 'nada', territory: 'nada' }] }, [])).toHaveLength(2);
    expect(chronicleProblems({ ...content, outcomes: content.outcomes.filter((o) => !o.restores) }, []).length).toBeGreaterThan(0);
  });

  it('a un muerto ya no le pasa nada, salvo volver', () => {
    expect(outcomeProblem(king, outcome('dies'), null)).toBeNull();
    expect(outcomeProblem(king, outcome('dies'), outcome('falls'))).toBeNull();
    expect(outcomeProblem(king, outcome('dies'), outcome('dies'))).toContain('la muerte del rey Rodrik el Joven');
    expect(outcomeProblem(king, outcome('rises'), outcome('dies'))).not.toBeNull();
    expect(outcomeProblem(king, outcome('returns'), outcome('dies'))).toBeNull();
    expect(outcomeProblem(king, outcome('ruined'), null)).not.toBeNull();
  });

  it('el mismo inventado en el mismo territorio es el mismo', () => {
    expect(ownSubjectId('El Alcalde Fermín', 'person', 'harvenia')).toBe(ownSubjectId('alcalde fermin ', 'person', 'harvenia'));
    expect(ownSubjectId('Alcalde', 'person', 'harvenia')).not.toBe(ownSubjectId('Alcalde', 'person', 'qasira'));
    expect(ownSubjectId('¿?', 'person', null)).toBeNull();
  });

  it('la noticia tarda más cuanto más lejos, y de lejos llega como rumor', () => {
    const when = new Date('2026-12-31T10:00:00Z');
    const after = (hours: number, extra: object = {}): Clock => ({ now: new Date(when.getTime() + hours * 3_600_000), playingSince: null, daysSince: () => 0, ...extra });
    const happened = { at: { x: 100, y: 100 }, when };
    expect(newsReach(happened, { x: 100, y: 100 }, after(0))).toEqual({ distance: 0, isKnown: true, daysLeft: 0 });
    expect(newsReach(happened, { x: 120, y: 100 }, after(1))).toEqual({ distance: 20, isKnown: true, daysLeft: 5 });
    expect(newsReach(happened, { x: 120, y: 100 }, after(4)).daysLeft).toBe(0);
    expect(newsReach(happened, { x: 200, y: 100 }, after(17))).toMatchObject({ isKnown: false, daysLeft: 5 });
    expect(newsReach({ at: null, when }, { x: 1, y: 1 }, after(0))).toEqual({ distance: null, isKnown: false, daysLeft: 0 });
  });

  it('mientras juegan corre por los días de la partida, y no por el reloj', () => {
    const when = new Date('2026-12-31T10:00:00Z');
    const now = new Date('2026-12-31T20:00:00Z');
    const left = (clock: Partial<Clock>) => newsReach({ at: { x: 0, y: 0 }, when }, { x: 60, y: 0 }, { now, playingSince: when, daysSince: () => 0, ...clock }).daysLeft;
    expect(left({})).toBe(20);
    expect(left({ daysSince: () => 14 })).toBe(6);
    expect(left({ daysSince: () => 36 })).toBe(0);
    // Las seis horas antes de sentarse a jugar, y las seis desde que el máster se fue, sí cuentan
    expect(left({ playingSince: new Date('2026-12-31T16:00:00Z') })).toBe(10);
    expect(left({ masterLeftAt: new Date('2026-12-31T14:00:00Z') })).toBe(10);
  });

  it('de cerca se saben los nombres; de lejos, solo cómo eran', () => {
    const deed = { text: 'El rey ha caído en su trono.', subjectName: king.name, heroes: [kael] };
    const near = newsText(deed, outcome('dies'), { distance: 10, isKnown: true, daysLeft: 0 }, 'Castra');
    expect(near).toBe('Llegan noticias de Castra. El rey ha caído en su trono. Se habla de Kael.');
    const far = newsText(deed, outcome('dies'), { distance: 90, isKnown: false, daysLeft: 0 }, 'Castra');
    expect(far).toBe('Llega un rumor de lejos, de Castra: se habla de la muerte del rey Rodrik el Joven. Nadie sabe su nombre, pero en el rumor sale alguien con pinta de guerrero enano («Barba roja y un ojo de cristal»).');
    expect(newsText({ ...deed, heroes: [] }, outcome('rises'), { distance: null, isKnown: false, daysLeft: 0 }, null)).toContain('se habla del ascenso del rey');
    expect(newsText({ ...deed, heroes: [] }, outcome('dies'), { distance: null, isKnown: false, daysLeft: 0 }, null)).toContain('Nadie sabe quién estuvo detrás.');
  });

  it('junta bien el «de»', () => {
    expect(ofName('el sultán')).toBe('del sultán');
    expect(ofName('la reina Ysolda')).toBe('de la reina Ysolda');
  });
});

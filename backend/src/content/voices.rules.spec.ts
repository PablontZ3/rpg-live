import { readFileSync } from 'fs';
import { join } from 'path';
import { Voice, voiceOfSpeaker, voiceProblems } from './voices.rules';

const read = (file: string) => JSON.parse(readFileSync(join(__dirname, '../../content', file), 'utf-8'));
const voices: Voice[] = read('voices.json');
const categories = [...new Set<string>(read('enemies.json').map((e: { category: string }) => e.category))];

describe('voces', () => {
  it('voices.json no tiene errores', () => {
    expect(voiceProblems(voices, categories)).toEqual([]);
  });

  it.each([
    ['un tono imposible', { pitch: 5 }],
    ['un género que no existe', { gender: 'otro' }],
    ['una voz descargable que no existe', { neural: [10] }],
    ['ninguna voz descargable', { neural: [] }],
    ['una categoría que no existe', { enemyCategories: ['Muebles'] }],
  ])('avisa de %s', (_, change) => {
    expect(voiceProblems([{ ...voices[0], ...change } as Voice], categories)).toHaveLength(1);
  });

  it('el NPC habla con la suya, el enemigo con la de su categoría y los demás, sin ninguna puesta', () => {
    const npcs = [{ name: 'Berta', voiceId: 'voice_old_woman' }, { name: 'Lobo', voiceId: null }];
    const enemies = [{ displayName: 'Lobo', category: 'Bestias' }, { displayName: 'Lobo 2', category: 'Bestias' }, { displayName: 'Bandido', category: 'Humanoides' }];
    const voice = (speaker: string) => voiceOfSpeaker(speaker, npcs, enemies, voices);
    expect(voice('Berta')).toBe('voice_old_woman');
    expect(voice('Lobo')).toBeNull(); // manda el NPC
    expect(voice('Lobo 2')).toBe('voice_monster');
    expect(voiceOfSpeaker('Lobo', [], enemies.slice(1), voices)).toBe('voice_monster'); // en pie solo queda «Lobo 2»
    expect(voice('Bandido')).toBeNull();
    expect(voice('Un pregonero')).toBeNull();
  });
});

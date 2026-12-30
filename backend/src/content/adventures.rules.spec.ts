import { readFileSync } from 'fs';
import { join } from 'path';
import { Adventure, adventureProblems, chainLevels, companionProblems } from './adventures.rules';

const read = (file: string) => JSON.parse(readFileSync(join(__dirname, '../../content', file), 'utf-8'));
const catalogs = { enemies: read('enemies.json'), items: read('items.json'), shops: read('shops.json'), customization: read('customization.json'), voices: read('voices.json') };
const withScene = (scene: object) => [{ id: 'x', name: 'X', description: '', levels: [1, 2], scenes: [{ title: 'T', text: 'T', ...scene }] }] as unknown as Adventure[];

describe('aventuras', () => {
  it('adventures.json no tiene errores', () => {
    expect(adventureProblems(read('adventures.json'), catalogs)).toEqual([]);
  });

  it('hay compañeros de sobra para quien juega a solas, y con su retrato', () => {
    const companions = read('companions.json');
    expect(companionProblems(companions, catalogs.customization, catalogs.voices)).toEqual([]);
    expect(new Set(companions.map((c: { name: string }) => c.name)).size).toBeGreaterThanOrEqual(2);
    expect(companionProblems([{ id: 'x', name: 'X', description: 'X', portraitId: 'nada' }], catalogs.customization, catalogs.voices)).toHaveLength(1);
    expect(companionProblems([{ ...companions[0], voiceId: 'nada' }], catalogs.customization, catalogs.voices)).toHaveLength(1);
  });

  it.each([
    ['una sola opción', { options: [{ label: 'Entrar' }, { label: 'Entrar' }] }],
    ['una trampa que quita más vida de la que hay', { check: { label: 'Saltar', stat: 'dex', difficulty: 10, lifeLost: 1.5 } }],
    ['un atributo que no existe', { check: { label: 'Saltar', stat: 'luck', difficulty: 10 } }],
    ['una tienda que no existe', { shopId: 'nada' }],
    ['un objeto que no existe', { quest: { title: 'Una', description: 'Dos', itemRewards: [{ itemId: 'nada', quantity: 1 }] } }],
    ['un enemigo que no existe', { encounter: { difficulty: 'easy', enemies: ['goblin'], leader: 'nadie' } }],
    ['un cambio en una escena que no existe', { options: [{ label: 'Entrar', changes: [{ scene: 4, note: 'x' }] }, { label: 'Salir' }] }],
    ['un cambio en un combate que no hay', { options: [{ label: 'Entrar', changes: [{ scene: 1, note: 'x', initiative: 'party' }] }, { label: 'Salir' }] }],
    ['alguien que no está en el reparto', { cast: ['nadie'] }],
    ['un duelo en una aventura que se puede jugar a solas', { duel: { mode: 'ffa', allowItems: true, xpPrize: 0 } }],
    ['una recompensa vacía', { reward: { text: 'Nada' } }],
    ['enemigos demasiado fuertes', { encounter: { difficulty: 'easy', enemies: ['ancient_dragon'] } }],
  ])('avisa de %s', (_, scene) => {
    expect(adventureProblems(withScene(scene), catalogs)).toHaveLength(1);
  });

  it('jugadas seguidas, cada una deja al grupo con nivel para la siguiente', () => {
    for (const { adventure, arrives } of chainLevels(read('adventures.json'))) {
      expect([adventure.name, arrives >= adventure.levels[0] && arrives <= adventure.levels[1]]).toEqual([adventure.name, true]);
    }
  });

  it('avisa de unos jugadores al revés y de un duelo mal escrito', () => {
    const duel = { mode: 'nada', allowItems: true, xpPrize: 0 };
    expect(adventureProblems([{ ...withScene({})[0], players: [3, 2] }], catalogs)).toHaveLength(1);
    expect(adventureProblems([{ ...withScene({ duel })[0], players: [2, 4] }], catalogs)).toHaveLength(1);
    expect(adventureProblems([{ ...withScene({ duel: { ...duel, mode: 'ffa' } })[0], players: [2, 4] }], catalogs)).toEqual([]);
  });

  it('avisa de unos niveles al revés', () => {
    expect(adventureProblems([{ ...withScene({})[0], levels: [5, 2] }], catalogs)).toHaveLength(1);
  });
});

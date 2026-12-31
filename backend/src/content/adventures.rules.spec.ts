import { readFileSync } from 'fs';
import { join } from 'path';
import { placeCombatants } from '../combat/combat.grid';
import { Ground } from '../combat/combat.terrain';
import { Adventure, adventureProblems, chainLevels, companionProblems, withSequels } from './adventures.rules';

const read = (file: string) => JSON.parse(readFileSync(join(__dirname, '../../content', file), 'utf-8'));
const adventures = withSequels(read('adventures.json'));
const catalogs = { enemies: read('enemies.json'), items: read('items.json'), shops: read('shops.json'), customization: read('customization.json'), voices: read('voices.json'), terrain: read('terrain.json'), zones: read('zones.json'), places: read('places.json'), floors: read('floors.json') };
const fight = { difficulty: 'easy', enemies: ['goblin'] };
const map = { name: 'M', description: 'M', zone: 'forest', place: 'cave', floor: 'mud', rows: Array(6).fill('......') };
const withScene = (scene: object) => [{ id: 'x', name: 'X', description: '', levels: [1, 2], scenes: [{ title: 'T', text: 'T', ...scene }] }] as unknown as Adventure[];

describe('aventuras', () => {
  it('adventures.json no tiene errores', () => {
    expect(adventureProblems(adventures, catalogs)).toEqual([]);
  });

  it('todos sus combates tienen mapa, y en él cabe la gente sin salir en el agua ni en la lava', () => {
    for (const { name, scenes } of adventures) {
      scenes.forEach(({ encounter, duel, map }, i) => {
        if (!encounter && !duel) return;
        expect([name, i + 1, !!map]).toEqual([name, i + 1, true]);
        const ground = new Ground(map!.rows, catalogs.terrain);
        const ids = (side: string, n: number) => Array.from({ length: n }, (_, k) => `${side}${k}`);
        const cells = Object.values(placeCombatants(ids('p', 8), ids('e', 11), {}, Math.random, ground)); // siete jugadores proponen diez enemigos como mucho
        expect([name, i + 1, cells.filter((c) => ground.harm(c) || ground.hampers(c))]).toEqual([name, i + 1, []]);
      });
    }
  });

  it('cada aventura tiene una continuación, con sus combates y lo que da, y con su propia historia', () => {
    const originals = adventures.filter((a) => !a.after);
    for (const original of originals) {
      const sequels = adventures.filter((a) => a.after === original.id);
      expect([original.name, sequels.length]).toEqual([original.name, 1]);
      const fights = ({ levels, players, scenes }: Adventure) => ({ levels, players, scenes: scenes.map(({ encounter, duel, map, quest, reward }) => [encounter?.enemies, encounter?.leader, encounter?.difficulty, duel, map?.rows, quest?.xpReward, reward?.xpReward, reward?.goldReward, reward?.itemRewards]) });
      expect(fights(sequels[0])).toEqual(fights(original));
      expect(sequels[0].scenes.map((s) => s.title)).not.toEqual(original.scenes.map((s) => s.title));
    }
    // Por el título se sabe qué misión se ha completado, y por la hazaña, qué ha pasado ya en ese mundo
    const quests = adventures.flatMap((a) => a.scenes.flatMap((s) => s.quest ?? []));
    expect(new Set(quests.map((q) => q.title)).size).toBe(adventures.length);
    expect(new Set(quests.map((q) => q.deed?.subjectId)).size).toBe(adventures.length);
  });

  it('avisa de una continuación mal escrita', () => {
    const quest = { title: 'Una', description: 'Dos' };
    const [original] = withScene({ quest, reward: { text: 'Nada', xpReward: 5 } });
    const sequel = (change: object) => adventureProblems(withSequels([original, { id: 'y', name: 'Y', description: '', after: 'x', scenes: [{ title: 'S', text: 'S', quest: { title: 'Tres', description: 'Cuatro' }, reward: { text: 'Algo' } }], ...change } as unknown as Adventure]), catalogs);
    expect(sequel({})).toEqual([]);
    expect(sequel({ after: 'nada' })).toHaveLength(1);
    expect(sequel({ scenes: [{ title: 'S', text: 'S' }] })).toHaveLength(2);
    expect(sequel({ scenes: [...original.scenes, ...original.scenes] })).toHaveLength(1);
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
    ['un mapa donde no se pelea', { map }],
    ['un mapa de una zona que no existe', { encounter: fight, map: { ...map, zone: 'nada' } }],
    ['un mapa con un símbolo que no existe', { encounter: fight, map: { ...map, rows: ['..?...', ...map.rows.slice(1)] } }],
    ['un mapa que un caído puede partir en dos', { encounter: fight, map: { ...map, rows: ['......', ...Array(5).fill('..#...')] } }],
    ['una recompensa vacía', { reward: { text: 'Nada' } }],
    ['enemigos demasiado fuertes', { encounter: { difficulty: 'easy', enemies: ['ancient_dragon'] } }],
  ])('avisa de %s', (_, scene) => {
    expect(adventureProblems(withScene(scene), catalogs)).toHaveLength(1);
  });

  it('jugadas seguidas, cada una deja al grupo con nivel para la siguiente', () => {
    for (const { adventure, arrives } of chainLevels(adventures)) {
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

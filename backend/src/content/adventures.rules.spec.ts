import { readFileSync } from 'fs';
import { join } from 'path';
import { Adventure, adventureProblems } from './adventures.rules';

const read = (file: string) => JSON.parse(readFileSync(join(__dirname, '../../content', file), 'utf-8'));
const catalogs = { enemies: read('enemies.json'), items: read('items.json'), shops: read('shops.json') };
const withScene = (scene: object) => [{ id: 'x', name: 'X', description: '', levels: [1, 2], scenes: [{ title: 'T', text: 'T', ...scene }] }] as unknown as Adventure[];

describe('aventuras', () => {
  it('adventures.json no tiene errores', () => {
    expect(adventureProblems(read('adventures.json'), catalogs)).toEqual([]);
  });

  it.each([
    ['una sola opción', { options: ['Entrar', 'Entrar'] }],
    ['un atributo que no existe', { check: { label: 'Saltar', stat: 'luck', difficulty: 10 } }],
    ['una tienda que no existe', { shopId: 'nada' }],
    ['un objeto que no existe', { quest: { title: 'Una', description: 'Dos', itemRewards: [{ itemId: 'nada', quantity: 1 }] } }],
    ['un enemigo que no existe', { encounter: { difficulty: 'easy', enemies: ['goblin'], leader: 'nadie' } }],
    ['enemigos demasiado fuertes', { encounter: { difficulty: 'easy', enemies: ['ancient_dragon'] } }],
  ])('avisa de %s', (_, scene) => {
    expect(adventureProblems(withScene(scene), catalogs)).toHaveLength(1);
  });

  it('avisa de unos niveles al revés', () => {
    expect(adventureProblems([{ ...withScene({})[0], levels: [5, 2] }], catalogs)).toHaveLength(1);
  });
});

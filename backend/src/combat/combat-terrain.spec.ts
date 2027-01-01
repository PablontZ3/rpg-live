import { Logger } from '@nestjs/common';
import { ContentService } from '../content/content.service';
import { Game, createGame } from '../../scripts/balance/game';

/** Con los servicios de verdad sobre la base en memoria del simulador */
Logger.overrideLogger(['error']);
const content = new ContentService();
content.onModuleInit();
const map = (...rows: string[]) => Array.from({ length: 10 }, (_, y) => (rows[y] ?? '').padEnd(10, '.'));
const cell = (x: number, y: number) => ({ x, y });

async function fight(terrain: string[] | undefined, hero: { x: number; y: number }, enemy: { x: number; y: number }, enemyId = 'ogre', enemyHp?: number) {
  const game: Game = createGame(content);
  const { id } = await game.characters.create('player', { name: 'Lumbre', classId: 'warrior', raceId: 'human', backgroundId: content.findAll('backgrounds')[0].id, traitIds: ['trait_brave', 'trait_proud', 'trait_tidy'] } as any);
  game.db.insert('enemyInstance', { id: 'foe', enemyId, displayName: 'Rival', currentHp: enemyHp ?? content.findById('enemies', enemyId).hp, isAlive: true, campaignId: 'campaign' });
  const combat = await game.lifecycle.startCombat({
    campaignId: 'campaign', characterIds: [id], enemyInstanceIds: ['foe'], initialPositions: { [id]: hero, foe: enemy }, initiativeModifiers: { [id]: 100 }, terrain,
  });
  await game.turns.playUntilCharacterTurn(combat.id);
  const row = (kind: 'characterId' | 'enemyId') => game.db.rows('combatParticipant').find((p) => p[kind])!;
  const hp = () => game.db.rows('character')[0].currentHp;
  return { game, combatId: combat.id, me: () => row('characterId'), foe: () => row('enemyId'), hp, foeHp: () => game.db.rows('enemyInstance')[0].currentHp };
}

describe('el terreno en un combate', () => {
  it('andar por la lava quema por cada casilla', async () => {
    const { game, combatId, me, hp } = await fight(map(...Array(10).fill('.!!.')), cell(0, 0), cell(9, 9));
    const before = hp();
    const result = await game.movement.manualMove(combatId, me().id, 3, 0);
    expect(result).toMatchObject({ moved: 3, posX: 3 });
    expect(result.effects).toEqual([`Lumbre pierde ${before - hp()} de vida al pisar lava`]);
    expect(hp()).toBeLessThanOrEqual(before - 6);
  });

  it('quien cae en la lava se queda donde ha caído, y el combate acaba si era el último', async () => {
    const { game, combatId, me, hp } = await fight(map(...Array(10).fill('.!!.')), cell(0, 0), cell(9, 9));
    game.db.rows('character')[0].currentHp = 1;
    const result = await game.movement.manualMove(combatId, me().id, 3, 0);
    expect([hp(), me().posX, result.moved, result.combatEnded]).toEqual([0, 1, 1, 'defeat']);
    expect(game.db.rows('campaign')[0].defeat).toMatchObject({ combatId, foes: ['Humanoides'], defeatId: null }); // para que el máster elija qué pasa después
  });

  it('empezar el turno en la lava quema, menos a quien vive en ella', async () => {
    const burnt = await fight(map(...Array(10).fill('!!!!!!!!!!')), cell(0, 0), cell(9, 9), 'zombie');
    const mine = burnt.hp();
    await burnt.game.turns.endTurn(burnt.combatId);
    expect(burnt.hp()).toBeLessThan(mine);
    expect(burnt.foeHp()).toBeLessThan(content.findById('enemies', 'zombie').hp);
    const atHome = await fight(map('..........', '........!!'), cell(0, 0), cell(9, 1), 'fire_elemental');
    await atHome.game.turns.endTurn(atHome.combatId);
    expect(atHome.foeHp()).toBe(content.findById('enemies', 'fire_elemental').hp);
  });

  it('desde el agua se ataca con desventaja, y desde tierra no', async () => {
    const wet = await fight(map('~.........'), cell(0, 0), cell(1, 0));
    const attack: any = await wet.game.attack.basicAttack({ combatId: wet.combatId, actorParticipantId: wet.me().id, targetParticipantId: wet.foe().id });
    expect(attack.disadvantage.from).toBe('Agua');
    expect(attack.disadvantage.discarded).toBeGreaterThanOrEqual(attack.attackRoll);
    const dry = await fight(map('.~........'), cell(0, 0), cell(1, 0));
    expect(await dry.game.attack.basicAttack({ combatId: dry.combatId, actorParticipantId: dry.me().id, targetParticipantId: dry.foe().id })).not.toHaveProperty('disadvantage');
  });

  it('al atacar, a una persona no se la mete en la lava sin avisar', async () => {
    const { game, combatId, me, foe, hp } = await fight(map(...Array(10).fill('.!!.')), cell(0, 0), cell(3, 0));
    const before = hp();
    await expect(game.attack.basicAttack({ combatId, actorParticipantId: me().id, targetParticipantId: foe().id })).rejects.toThrow('daño');
    expect([hp(), me().posX]).toEqual([before, 0]);
  });

  it('un enemigo cruza la lava si no hay otro camino, y puede caer en ella', async () => {
    const { game, combatId, foe, foeHp } = await fight(map(...Array(10).fill('....!!....')), cell(0, 0), cell(6, 0), 'goblin', 1);
    const state = await game.turns.endTurn(combatId);
    expect([foeHp(), foe().posX, state.combatEnded]).toEqual([0, 5, 'victory']);
    expect(state.turnLog[0].message ?? state.turnLog[0].text).toContain('al pisar lava y cae');
  });

  it('un muro no deja disparar a través', async () => {
    const { game, combatId, me, foe } = await fight(map(...Array(10).fill('....#.....')), cell(0, 0), cell(5, 0), 'goblin_archer');
    const { hp } = { hp: game.db.rows('character')[0].currentHp };
    await game.turns.endTurn(combatId);
    expect(game.db.rows('character')[0].currentHp).toBe(hp);
    const mine: any = await game.attack.basicAttack({ combatId, actorParticipantId: me().id, targetParticipantId: foe().id });
    expect(mine.outOfRange).toBe(true);
  });

  it('el máster empuja a la lava, no dentro de un muro, y no entierra a nadie al pintar', async () => {
    const { game, combatId, me, foe, foeHp } = await fight(map('..!#......'), cell(0, 0), cell(9, 9), 'goblin', 1);
    await expect(game.movement.relocate(combatId, foe().id, 3, 0)).rejects.toThrow('obstáculo');
    await expect(game.movement.setTerrain(combatId, map('#.........'), 'Cae el techo')).rejects.toThrow('Lumbre');
    await expect(game.movement.setTerrain(combatId, ['x'], 'Cae el techo')).rejects.toThrow('filas');
    await expect(game.movement.setTerrain(combatId, map('..~#......'), ' ')).rejects.toThrow('Lo que ocurre');
    await expect(game.movement.setTerrain(combatId, map('..!#......'), 'Nada')).rejects.toThrow('el mismo');
    expect(me().posX).toBe(0);
    const { message, combatEnded } = await game.movement.relocate(combatId, foe().id, 2, 0);
    expect([foeHp(), combatEnded]).toEqual([0, 'victory']);
    expect(message).toContain('al pisar lava y cae');
  });

  it('un mapa grande se anda entero, y en mitad del combate no cambia de tamaño', async () => {
    const field = (symbol = '.') => [...Array(11).fill('.'.repeat(14)), `${'.'.repeat(13)}${symbol}`];
    const { game, combatId, me } = await fight(field(), cell(9, 9), cell(0, 0));
    expect(game.db.rows('combat')[0].terrain).toEqual(field());
    expect(await game.movement.manualMove(combatId, me().id, 11, 11)).toMatchObject({ posX: 11, posY: 11 });
    await expect(game.movement.manualMove(combatId, me().id, 11, 12)).rejects.toThrow('14×12');
    await expect(game.movement.relocate(combatId, me().id, 14, 0)).rejects.toThrow('14×12');
    await expect(game.movement.setTerrain(combatId, map(), 'Encoge')).rejects.toThrow('tamaño');
    await game.movement.setTerrain(combatId, field('~'), 'Llueve');
    await game.movement.setTerrain(combatId, null, 'Escampa');
    expect(game.db.rows('combat')[0].terrain).toEqual(field());
  });

  it('en un mapa pequeño nadie sale de él', async () => {
    const { game, combatId, me } = await fight(Array(8).fill('........'), cell(0, 0), cell(7, 7));
    await expect(game.movement.manualMove(combatId, me().id, 8, 0)).rejects.toThrow('8×8');
    await expect(game.movement.relocate(combatId, me().id, 0, 8)).rejects.toThrow('8×8');
  });

  it('un suceso cambia el terreno y dice qué ha pasado', async () => {
    const { game, combatId } = await fight(map('..!.......'), cell(0, 0), cell(9, 9));
    expect(await game.movement.setTerrain(combatId, map('..#.......'), 'Se derrumba la torre')).toBe('Se derrumba la torre. El terreno cambia.');
    expect(await game.movement.setTerrain(combatId, null, '¡Todo desaparece!')).toBe('¡Todo desaparece! El terreno cambia.');
  });

  it('sin terreno, un enemigo tampoco pierde el turno yendo a por alguien rodeado por los suyos', async () => {
    const game: Game = createGame(content);
    const hero = async (name: string, classId: string) =>
      (await game.characters.create('player', { name, classId, raceId: 'human', backgroundId: content.findAll('backgrounds')[0].id, traitIds: ['trait_brave', 'trait_proud', 'trait_tidy'] } as any)).id;
    const [mage, front, side] = [await hero('Maga', 'mage'), await hero('Delante', 'warrior'), await hero('Al lado', 'warrior')];
    // La araña prefiere a quien lleva menos armadura, que está en la esquina con los otros dos delante
    game.db.insert('enemyInstance', { id: 'foe', enemyId: 'giant_spider', displayName: 'Araña', currentHp: 50, isAlive: true, campaignId: 'campaign' });
    const combat = await game.lifecycle.startCombat({
      campaignId: 'campaign', characterIds: [mage, front, side], enemyInstanceIds: ['foe'],
      initialPositions: { [mage]: cell(0, 0), [front]: cell(1, 0), [side]: cell(0, 1), foe: cell(3, 0) }, initiativeModifiers: { [mage]: 100, [front]: -100, [side]: -100 },
    });
    await game.turns.playUntilCharacterTurn(combat.id);
    // Que no le salga usar una habilidad: la telaraña sí llega a la esquina, a tres casillas
    const random = jest.spyOn(Math, 'random').mockReturnValue(0.99);
    const { turnLog } = await game.turns.endTurn(combat.id).finally(() => random.mockRestore());
    expect(['Delante', 'Al lado']).toContain(turnLog[0].targetName);
  });

  it('quien ya no se levanta solo no tapa una puerta, y al reanimarlo sale en la casilla de al lado', async () => {
    const game: Game = createGame(content);
    const hero = async (name: string) =>
      (await game.characters.create('player', { name, classId: 'warrior', raceId: 'human', backgroundId: content.findAll('backgrounds')[0].id, traitIds: ['trait_brave', 'trait_proud', 'trait_tidy'] } as any)).id;
    const [walker, body] = [await hero('Ana'), await hero('Beto')];
    game.db.insert('enemyInstance', { id: 'foe', enemyId: 'zombie', displayName: 'Zombi', currentHp: 50, isAlive: true, campaignId: 'campaign' });
    const { id } = await game.lifecycle.startCombat({
      campaignId: 'campaign', characterIds: [walker, body], enemyInstanceIds: ['foe'], terrain: map('..#.......', '..........', ...Array(8).fill('..#.......')),
      initialPositions: { [walker]: cell(1, 1), [body]: cell(2, 1), foe: cell(9, 9) }, initiativeModifiers: { [walker]: 100, [body]: -100 },
    });
    const row = (characterId: string) => game.db.rows('combatParticipant').find((p) => p.characterId === characterId)!;
    game.db.rows('character').find((c) => c.id === body)!.currentHp = 0;
    await expect(game.movement.manualMove(id, row(walker).id, 2, 1)).rejects.toThrow('ocupada');

    row(body).deathFailures = 3;
    expect(await game.movement.manualMove(id, row(walker).id, 2, 1)).toMatchObject({ posX: 2, posY: 1 });
    await game.attack.dmAdjustHp(row(body).id, 5);
    expect([row(walker).posX, row(walker).posY]).toEqual([2, 1]);
    expect(Math.abs(row(body).posX - 2) + Math.abs(row(body).posY - 1)).toBe(1);

    // Y lo mismo si es por su ficha o con una poción
    Object.assign(row(body), { posX: 2, posY: 1 });
    await game.characters.dmAdjustHp(body, 1);
    expect(row(body)).not.toMatchObject({ posX: 2, posY: 1 });
  });
});

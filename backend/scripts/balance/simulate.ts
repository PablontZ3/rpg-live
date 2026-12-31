/**
 * Simulador de equilibrio: miles de combates con las reglas reales del juego, en
 * memoria. No toca ninguna base de datos. Uso, desde backend/:
 *   npm run balance                 (300 combates por encuentro)
 *   npm run balance -- 1000 5,10    (1000 por encuentro, solo niveles 5 y 10)
 *   npm run balance -- 300 5 novatos (peor equipo y decisiones a medias)
 *   npm run balance -- 300 5 novatos mapas (cada combate en un mapa de content/maps.json, al azar)
 *   npm run balance -- 300 5 novatos generados (cada combate en un mapa generado, de una zona y un sitio al azar)
 *   npm run balance -- 300 5 novatos generados formacion (los de cuerpo a cuerpo, delante)
 *   npm run balance -- 60 1,3 novatos aventuras (los combates de content/adventures.json, cada uno en su mapa; con `llano`, sin él)
 */
import { fork } from 'child_process';
import { readFileSync } from 'fs';
import { cpus } from 'os';
import { join } from 'path';
import { Logger } from '@nestjs/common';
import { generateMap } from '../../src/combat/combat.mapgen';
import { proposeEnemies } from '../../src/campaigns/encounter.rules';
import { ContentService } from '../../src/content/content.service';
import { playTurn } from './brain';
import { Game, createGame, createHero, pick, rest } from './game';

/** Un NPC que lucha con el grupo y juega solo */
interface Ally { currentHp: number; weaponDamage: string; accuracy: number }
interface Encounter { name: string; level: number; players: number; enemies: string[]; party?: string[]; allies?: Ally[]; rows?: string[]; propose?: () => string[] }
interface Result {
  encounter: string; level: number; players: number; map?: string; won: boolean; stalled: boolean; rounds: number; downs: number;
  heroes: { classId: string; damage: number; healing: number; down: boolean; turns: number; maxHp: number; mpUsed: number; idle: number; early: number }[];
}

const MAX_ROUNDS = 60;
const FRONT_LINE = ['warrior', 'paladin', 'barbarian', 'dark_knight', 'monk', 'rogue'];
type MapSource = 'mapas' | 'generados' | undefined;
const mapSource = (): MapSource => (['mapas', 'generados'] as const).find((source) => process.argv.includes(source));

function chooseMap(content: ContentService, source: MapSource): { name: string; rows: string[] } | null {
  if (!source) return null;
  if (source === 'mapas') return pick(content.findAll('maps'));
  const [zone, place] = [pick(content.findAll('zones')), pick(content.findAll('places'))];
  return { name: `${place.name} · ${zone.name}`, rows: generateMap(zone, place, String(Math.random()), content.findAll('terrain')) };
}

/** Los combates de las aventuras con el nivel mínimo de cada una, para cuatro (o los que admita). Los enemigos se proponen en cada combate, como en la partida */
function adventureEncounters(isBare: boolean): Encounter[] {
  const read = (file: string) => JSON.parse(readFileSync(join(__dirname, '../../content', file), 'utf-8'));
  const enemies: any[] = read('enemies.json');
  const find = (id: string) => enemies.find((e) => e.id === id);
  const originals = read('adventures.json').filter((a: any) => !a.after); // las continuaciones tienen los mismos combates
  return originals.flatMap(({ name, levels: [level], players: range, scenes }: any) => {
    const players = Math.min(4, range?.[1] ?? 4);
    return scenes.flatMap(({ encounter, map }: any, i: number) => (encounter ? [{
      name: `${level}: ${name}, escena ${i + 1}`, level, players, enemies: [], rows: isBare ? undefined : map?.rows,
      propose: () => proposeEnemies(encounter.enemies.map((id: string) => ({ ...find(id), category: undefined })), Array(players).fill(level), encounter.difficulty, Math.random, find(encounter.leader)),
    }] : []));
  });
}
const encounters: Encounter[] = process.argv.includes('aventuras') ? adventureEncounters(process.argv.includes('llano')) : JSON.parse(readFileSync(join(__dirname, 'encounters.json'), 'utf-8'));

/** Personajes ya hechos, para no crearlos en cada combate */
async function heroPool(content: ContentService, level: number, perClass: number, casual: boolean) {
  const pool: { classId: string; character: any; inventory: any[]; skills: any[] }[] = [];
  for (const { id: classId } of content.findAll('classes')) {
    for (let i = 0; i < perClass; i++) {
      const game = createGame(content);
      const id = await createHero(game, classId, level, casual);
      await rest(game, id, level);
      pool.push({ classId, character: game.db.rows('character')[0], inventory: game.db.rows('inventoryItem'), skills: game.db.rows('characterSkill') });
    }
  }
  return pool;
}

/** Los de cuerpo a cuerpo en la tercera columna y los demás en la primera, como se colocaría un grupo que protege a los suyos */
function formation(heroes: { id: string; classId: string }[], rows = Array(10).fill('.'.repeat(10))) {
  const taken = new Set<string>();
  return Object.fromEntries(heroes.flatMap(({ id, classId }) => {
    const column = FRONT_LINE.includes(classId) ? 2 : 0;
    const spots = rows.flatMap((row: string, y: number) => (row[column] === '.' && !taken.has(`${column},${y}`) ? [y] : []));
    if (spots.length === 0) return [];
    const y = spots.sort((a, b) => Math.abs(a - rows.length / 2) - Math.abs(b - rows.length / 2))[0];
    taken.add(`${column},${y}`);
    return [[id, { x: column, y }]];
  }));
}

async function fight(content: ContentService, { propose, ...given }: Encounter, pool: Awaited<ReturnType<typeof heroPool>>, casual: boolean, maps: MapSource): Promise<Result> {
  const encounter = { ...given, enemies: propose?.() ?? given.enemies };
  const game: Game = createGame(content);
  // Sin repetir clase, como suele ser un grupo de verdad
  const classes = encounter.party ?? [...new Set(pool.map((h) => h.classId))].sort(() => Math.random() - 0.5).slice(0, encounter.players);
  const heroes = classes.map((classId, i) => {
    const hero = pick(pool.filter((h) => h.classId === classId));
    const id = `hero${i}`;
    game.db.insert('character', { ...hero.character, id, name: `${classId}${i}`, ownerId: id });
    hero.inventory.forEach((item, n) => game.db.insert('inventoryItem', { ...item, id: `${id}-item${n}`, characterId: id }));
    hero.skills.forEach((skill, n) => game.db.insert('characterSkill', { ...skill, id: `${id}-skill${n}`, characterId: id }));
    return { id, name: `${classId}${i}`, classId, damage: 0, healing: 0, spent: 0, turns: 0, idle: 0, early: 0, maxHp: hero.character.currentHp, mp: hero.character.currentMp };
  });
  encounter.enemies.forEach((enemyId, i) => {
    game.db.insert('enemyInstance', { id: `enemy${i}`, enemyId, displayName: `${enemyId}${i}`, currentHp: content.findById('enemies', enemyId).hp, isAlive: true, campaignId: 'campaign' });
  });

  (encounter.allies ?? []).forEach((ally, i) => {
    game.db.insert('npcInstance', { ...ally, id: `npc${i}`, name: `npc${i}`, maxHp: ally.currentHp, controlledByMaster: false, campaignId: 'campaign' });
  });

  const map = chooseMap(content, maps);
  const { id: combatId } = await game.lifecycle.startCombat({ campaignId: 'campaign', characterIds: heroes.map((h) => h.id), enemyInstanceIds: encounter.enemies.map((_, i) => `enemy${i}`), npcIds: encounter.allies?.map((_, i) => `npc${i}`), terrain: encounter.rows ?? map?.rows, initialPositions: process.argv.includes('formacion') ? formation(heroes, encounter.rows ?? map?.rows) : undefined });
  // Golpes que recibe cada uno en la primera ronda: si se llega enseguida a los de atrás
  const countEarly = ({ turnLog = [] }: any) => {
    for (const { targetName, round, isAlly, hit } of turnLog) {
      const hero = heroes.find((h) => h.name === targetName);
      if (hero && !isAlly && hit !== undefined && round === 1) hero.early++;
    }
  };
  let state: any = await game.turns.playUntilCharacterTurn(combatId);
  countEarly(state);
  while (state.status === 'ACTIVE' && state.round <= MAX_ROUNDS) {
    const hero = heroes.find((h) => h.id === state.participants[state.turnIndex].characterId)!;
    hero.turns++;
    await playTurn(game, combatId, () => hero, casual);
    state = await game.turns.endTurn(combatId);
    countEarly(state);
  }
  const down = (id: string) => game.db.rows('character').find((c) => c.id === id)!.currentHp <= 0;
  return {
    encounter: encounter.name, level: encounter.level, players: heroes.length, map: map?.name, won: state.outcome === 'victory', stalled: state.status === 'ACTIVE',
    rounds: state.round, downs: heroes.filter((h) => down(h.id)).length,
    heroes: heroes.map((h) => ({ classId: h.classId, damage: h.damage, healing: h.healing, down: down(h.id), turns: h.turns, maxHp: h.maxHp, mpUsed: h.spent / h.mp, idle: h.idle / Math.max(1, h.turns), early: h.early })),
  };
}

async function worker(repeats: number, levels: number[], casual: boolean, maps: MapSource) {
  const content = new ContentService();
  content.onModuleInit();
  const results: Result[] = [];
  for (const level of levels) {
    const pool = await heroPool(content, level, 8, casual);
    for (const encounter of encounters.filter((e) => e.level === level)) {
      for (let i = 0; i < repeats; i++) results.push(await fight(content, encounter, pool, casual, maps));
    }
  }
  process.send!(results, () => process.exit(0));
}

const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);
const percent = (n: number) => `${Math.round(n * 100)}%`.padStart(4);
const cell = (n: number, digits = 1) => n.toFixed(digits).padStart(6);

function report(results: Result[]) {
  const levels = [...new Set(results.map((r) => r.level))].sort((a, b) => a - b);
  console.log(`${results.length} combates\n\nEncuentro                                               gana  rondas  caídos`);
  for (const { name, players } of encounters) {
    const own = results.filter((r) => r.encounter === name);
    if (own.length === 0) continue;
    const stalled = own.filter((r) => r.stalled).length;
    console.log(`${name.padEnd(54)} ${percent(mean(own.map((r) => +r.won)))} ${cell(mean(own.map((r) => r.rounds)))}  ${cell(mean(own.map((r) => r.downs)))} de ${players}${stalled ? `  (${stalled} sin acabar)` : ''}`);
  }

  const maps = [...new Set(results.flatMap((r) => r.map ?? []))].sort();
  if (maps.length > 0) console.log(`\n${'Mapa'.padEnd(54)} gana  rondas  caídos`);
  for (const map of maps) {
    const own = results.filter((r) => r.map === map);
    const stalled = own.filter((r) => r.stalled).length;
    console.log(`${map.padEnd(54)} ${percent(mean(own.map((r) => +r.won)))} ${cell(mean(own.map((r) => r.rounds)))}  ${cell(mean(own.map((r) => r.downs)))}${stalled ? `  (${stalled} sin acabar)` : ''}`);
  }

  // Cuánto gana un grupo con la clase, comparado con la media de los mismos encuentros
  const classes = [...new Set(results.flatMap((r) => r.heroes.map((h) => h.classId)))];
  const table = (title: string, value: (own: Result[], id: string) => string) => {
    console.log(`\n${title.padEnd(34)}${levels.map((l) => `n${l}`.padStart(7)).join('')}`);
    for (const id of classes) console.log(`${id.padEnd(34)}${levels.map((l) => value(results.filter((r) => r.level === l && r.heroes.some((h) => h.classId === id)), id).padStart(7)).join('')}`);
  };
  const mine = (own: Result[], id: string) => own.map((r) => r.heroes.find((h) => h.classId === id)!);
  table('Victorias con ella (dif. en puntos)', (own, id) => {
    const all = results.filter((r) => r.level === own[0]?.level && !encounters.find((e) => e.name === r.encounter)?.party);
    const free = own.filter((r) => all.includes(r));
    return (100 * (mean(free.map((r) => +r.won)) - mean(all.map((r) => +r.won)))).toFixed(1);
  });
  table('Daño por turno', (own, id) => mean(mine(own, id).map((h) => h.damage / Math.max(1, h.turns))).toFixed(1));
  table('Curación por turno', (own, id) => mean(mine(own, id).map((h) => h.healing / Math.max(1, h.turns))).toFixed(1));
  table('Veces que cae', (own, id) => percent(mean(mine(own, id).map((h) => +h.down))));
  table('Turnos sin llegar a nadie', (own, id) => percent(mean(mine(own, id).map((h) => h.idle))));
  table('Ataques recibidos en la ronda 1', (own, id) => mean(mine(own, id).map((h) => h.early)).toFixed(2));
  table('Vida máxima', (own, id) => mean(mine(own, id).map((h) => h.maxHp)).toFixed(0));
  table('Recurso gastado', (own, id) => percent(mean(mine(own, id).map((h) => h.mpUsed))));
}

async function main() {
  const repeats = Number(process.argv[2] ?? 300);
  const levels = process.argv[3]?.split(',').map(Number) ?? [...new Set(encounters.map((e) => e.level))];
  const casual = process.argv.includes('novatos');
  const maps = mapSource();
  const shards = cpus().length;
  const parts = await Promise.all(
    Array.from({ length: shards }, () => new Promise<Result[]>((resolve, reject) => {
      const child = fork(__filename, ['--worker', String(Math.ceil(repeats / shards)), levels.join(','), ...process.argv.slice(4)], { execArgv: ['-r', 'ts-node/register/transpile-only'] });
      child.on('message', (message) => resolve(message as Result[]));
      child.on('exit', (code) => code && reject(new Error(`Una parte de la simulación ha fallado (${code})`)));
    })),
  );
  report(parts.flat());
}

Logger.overrideLogger(['error', 'warn']);
if (process.argv[2] === '--worker') void worker(Number(process.argv[3]), process.argv[4].split(',').map(Number), process.argv.includes('novatos'), mapSource());
else void main();

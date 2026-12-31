import { MAX_LEVELS_ABOVE, DIFFICULTIES } from '../campaigns/encounter.rules';
import { NPC_DAMAGE_PATTERN } from '../campaigns/dto/npc.dto';
import { hasBottleneck } from '../combat/combat.mapgen';
import { Ground, Terrain, rowsProblems, safeCells } from '../combat/combat.terrain';
import { MAX_XP_AWARD, cumulativeXpForLevel, levelForXp } from '../combat/combat.formulas';

/** Reglas puras de content/adventures.json: historias por escenas que el máster cuenta desde su panel */

export const STATS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const MAX_DESCRIPTION = 500; // la de una misión y la de un NPC
const PVP_MODES = ['ffa', 'teams'];
const MAX_LABEL = 200; // lo que admite una decisión

export interface Adventure {
  id: string;
  name: string;
  description: string;
  levels: [number, number];
  at?: { x: number; y: number }; // en qué punto del mundo ocurre (content/world.json)
  players?: [number, number]; // para cuántos es, si no vale para cualquiera. Va suelta: no cuenta en la cadena de aventuras seguidas
  after?: string; // continúa esa otra: es lo que se juega en un mundo donde ya ocurrió
  cast?: AdventureNpc[];
  scenes: AdventureScene[];
}

/** Alguien de la historia, listo para crearlo como NPC */
export interface AdventureNpc {
  id: string;
  name: string;
  description: string;
  portraitId: string;
  voiceId?: string; // cómo suena al leer lo que dice, de voices.json
  hp?: number; // sin vida no combate
  weaponDamage?: string;
  accuracy?: number;
}

/** Lo que una decisión o una tirada cambia en esa escena o en una posterior */
export interface SceneChange {
  scene: number; // contando desde 1
  note: string; // para el máster
  text?: string; // se añade a lo que se cuenta
  difficulty?: string;
  initiative?: 'party' | 'enemies'; // quién sale con ventaja de iniciativa
  skipEncounter?: boolean;
  withoutLeader?: boolean;
}

interface Reward {
  xpReward?: number;
  goldReward?: number;
  itemRewards?: { itemId: string; quantity: number }[];
}

/** Lo que queda en la crónica del mundo si cumplen la misión. Lo comprueba world/chronicle.rules.ts */
export interface AdventureDeed {
  text: string;
  subjectId: string; // «figure:», «place:» o «territory:» y su id
  outcome: string; // de outcomes.json
}

export interface AdventureOption {
  label: string;
  text?: string; // qué ocurre, para contarlo
  changes?: SceneChange[];
}

export interface AdventureScene {
  title: string;
  text: string;
  hint?: string;
  cast?: string[]; // quién aparece, por su id
  options?: AdventureOption[];
  check?: { label: string; stat: string; difficulty: number; everyone?: boolean; lifeLost?: number; success: string; failure: string; onSuccess?: SceneChange[]; onFailure?: SceneChange[] };
  quest?: { title: string; description: string; deed?: AdventureDeed } & Reward;
  reward?: { text: string } & Reward; // para cada uno de los que están
  shopId?: string;
  encounter?: { difficulty: string; enemies: string[]; leader?: string; leaderName?: string };
  duel?: { mode: string; allowItems: boolean; xpPrize: number }; // entre jugadores, nunca a muerte
  map?: SceneMap; // dónde se pelea; sin él, en llano
}

/** El mapa de una escena, dibujado como los de maps.json: el grupo sale por la izquierda y los enemigos, por la derecha */
export interface SceneMap {
  name: string;
  description: string;
  zone: string; // con qué zona y sitio se genera otro parecido
  place: string;
  floor: string;
  rows: string[];
}

interface Catalogs {
  enemies: { id: string; level?: number; xpReward?: number }[];
  items: { id: string }[];
  shops: { id: string }[];
  customization: { id: string; type: string }[];
  voices: { id: string }[];
  terrain: Terrain[];
  zones: { id: string }[];
  places: { id: string }[];
  floors: { id: string }[];
}

const joined = <T extends object>(base: T | undefined, own: Partial<T> | undefined): T | undefined => (base || own ? ({ ...base, ...own } as T) : undefined);

/**
 * Una continuación (`after`) solo trae la historia: los niveles, el lugar, los combates, los mapas y lo que dan
 * las misiones y recompensas son los de la original, escena por escena. Así no hay que equilibrarla aparte.
 */
export function withSequels(adventures: Adventure[]): Adventure[] {
  return adventures.map((adventure) => {
    const original = adventure.after ? adventures.find((a) => a.id === adventure.after && !a.after) : undefined;
    if (!original) return adventure;
    const { levels, at, players } = original;
    const scenes = adventure.scenes?.map((own, i) => {
      const { quest, reward, shopId, encounter, duel, map } = original.scenes[i] ?? {};
      return JSON.parse(JSON.stringify({ // sin los campos que no tiene ninguna de las dos
        shopId, ...own,
        quest: joined(quest, own.quest), reward: joined(reward, own.reward), encounter: joined(encounter, own.encounter), duel: joined(duel, own.duel), map: joined(map, own.map),
      })) as AdventureScene;
    });
    return { ...adventure, levels, at, ...(players ? { players } : {}), scenes };
  });
}

/** Errores típicos al escribir una continuación. `adventures` va ya con lo heredado */
function sequelProblems({ after, scenes }: Adventure, adventures: Adventure[]): string[] {
  const original = adventures.find((a) => a.id === after);
  if (!original || original.after) return [`\`after\` es el id de una aventura que no sea también una continuación, no "${after}"`];
  if (scenes.length !== original.scenes.length) return [`necesita ${original.scenes.length} escenas, como «${original.name}»`];
  return scenes.flatMap((scene, i) => {
    const before = original.scenes[i];
    return [
      ...(scene.reward && scene.reward.text === before.reward?.text ? ['le falta el `text` de su `reward`'] : []),
      ...(scene.quest && scene.quest.title === before.quest?.title ? ['le falta el `title` de su `quest`'] : []),
      ...(scene.quest?.deed && scene.quest.deed.subjectId === before.quest?.deed?.subjectId ? ['su `deed` necesita otro `subjectId`: si no, en la crónica no se distinguen'] : []),
      ...(scene.encounter?.leaderName && scene.encounter.leaderName === before.encounter?.leaderName ? ['le falta el `leaderName` de su `encounter`'] : []),
    ].map((problem) => `escena ${i + 1}: ${problem}`);
  });
}

/** Experiencia que da a cada uno sin contar los combates, que pueden saltarse */
export const adventureXp = ({ scenes }: Adventure): number => scenes.reduce((sum, { quest, reward }) => sum + (quest?.xpReward ?? 0) + (reward?.xpReward ?? 0), 0);

/** Jugadas seguidas (sin las sueltas ni las continuaciones), de menor a mayor nivel: con qué nivel llega a cada una quien empieza la primera con el mínimo */
export function chainLevels(adventures: Adventure[]): { adventure: Adventure; arrives: number }[] {
  const inOrder = adventures.filter((a) => !a.players && !a.after).sort((a, b) => a.levels[0] - b.levels[0]);
  let xp = cumulativeXpForLevel(inOrder[0]?.levels[0] ?? 1);
  return inOrder.map((adventure) => {
    const arrives = levelForXp(xp);
    xp += adventureXp(adventure);
    return { adventure, arrives };
  });
}

/** Errores típicos al editar companions.json a mano: quienes acompañan a los grupos de uno o dos */
export function companionProblems(companions: { id: string; name?: string; description?: string; portraitId?: string; voiceId?: string }[], customization: Catalogs['customization'], voices: Catalogs['voices']): string[] {
  return companions.flatMap(({ id, name, description, portraitId, voiceId }) => [
    ...(name && description ? [] : ['necesita `name` y `description`']),
    ...(customization.some((o) => o.type === 'portrait' && o.id === portraitId) ? [] : [`no existe el retrato "${portraitId}"`]),
    ...(!voiceId || voices.some((v) => v.id === voiceId) ? [] : [`no existe la voz "${voiceId}"`]),
  ].map((problem) => `companions.json, "${id}": ${problem}`));
}

/** Errores típicos al editar adventures.json a mano */
export function adventureProblems(adventures: Adventure[], { enemies, items, shops, customization, voices, terrain, zones, places, floors }: Catalogs): string[] {
  const enemyById = new Map(enemies.map((e) => [e.id, e]));
  const has = (list: { id: string }[], id: string) => list.some((x) => x.id === id);

  return adventures.flatMap((adventure) => {
    const [from, to] = adventure.levels ?? [];
    if (!adventure.name || !adventure.scenes?.length) return [`adventures.json, "${adventure.id}": necesita \`name\` y al menos una escena`];
    const badSequel = adventure.after ? sequelProblems(adventure, adventures) : [];
    if (badSequel.length > 0) return badSequel.map((problem) => `adventures.json, "${adventure.id}": ${problem}`);
    if (!(from >= 1 && to >= from && to <= 20)) return [`adventures.json, "${adventure.id}": \`levels\` son dos niveles entre 1 y 20, el menor primero`];

    const [fewest, most] = adventure.players ?? [1, 1];
    if (!(fewest >= 1 && most >= fewest)) return [`adventures.json, "${adventure.id}": \`players\` son el mínimo y el máximo de jugadores`];

    const cast = adventure.cast ?? [];
    const castProblems = cast.flatMap((npc) => [
      ...(!npc.name || !npc.description || npc.description.length > MAX_DESCRIPTION ? [`necesita \`name\` y una \`description\` de ${MAX_DESCRIPTION} letras como mucho`] : []),
      ...(customization.some((o) => o.type === 'portrait' && o.id === npc.portraitId) ? [] : [`no existe el retrato "${npc.portraitId}"`]),
      ...(!npc.voiceId || has(voices, npc.voiceId) ? [] : [`no existe la voz "${npc.voiceId}"`]),
      ...(npc.weaponDamage && !NPC_DAMAGE_PATTERN.test(npc.weaponDamage) ? [`daño mal escrito, "${npc.weaponDamage}"`] : []),
    ].map((problem) => `adventures.json, "${adventure.id}", personaje "${npc.id}": ${problem}`));

    return [...castProblems, ...adventure.scenes.flatMap((scene, i) => {
      const { options, check, quest, reward, encounter, duel, map } = scene;
      const problems: string[] = [];
      if (!scene.title || !scene.text) problems.push('necesita `title` y `text`');
      if (options && (options.length < 2 || new Set(options.map((o) => o.label)).size < options.length || options.some((o) => !o.label || o.label.length > MAX_LABEL))) {
        problems.push(`\`options\` necesita al menos dos opciones con \`label\` distintos, de ${MAX_LABEL} letras como mucho`);
      }
      for (const id of scene.cast ?? []) if (!has(cast, id)) problems.push(`"${id}" no está en el \`cast\` de la aventura`);
      for (const change of [...(options ?? []).flatMap((o) => o.changes ?? []), ...(check?.onSuccess ?? []), ...(check?.onFailure ?? [])]) {
        const target = adventure.scenes[change.scene - 1];
        if (!target || change.scene < i + 1) problems.push(`un cambio apunta a la escena ${change.scene}, que no existe o ya ha pasado`);
        else if (!change.note) problems.push('un cambio necesita `note`');
        else if (!target.encounter && (change.difficulty || change.initiative || change.skipEncounter || change.withoutLeader)) problems.push(`un cambio toca el combate de la escena ${change.scene}, que no tiene`);
        else if (change.withoutLeader && !target.encounter?.leader) problems.push(`un cambio quita a quien manda en la escena ${change.scene}, y no hay nadie`);
        if (change.initiative && !['party', 'enemies'].includes(change.initiative)) problems.push(`\`initiative\` es "party" o "enemies", no "${change.initiative}"`);
        if (change.difficulty && !(DIFFICULTIES as readonly string[]).includes(change.difficulty)) problems.push(`no existe la dificultad "${change.difficulty}"`);
      }
      if (reward && (!reward.text || !(reward.xpReward || reward.goldReward || reward.itemRewards?.length))) problems.push('`reward` necesita `text` y algo que dar');
      if (check && (!check.label || !STATS.includes(check.stat) || !(check.difficulty >= 1 && check.difficulty <= 40))) problems.push('`check` necesita `label`, un atributo y una dificultad de 1 a 40');
      if (check?.lifeLost !== undefined && !(check.lifeLost > 0 && check.lifeLost < 1)) problems.push('`lifeLost` es una parte de la vida: entre 0 y 1');
      if (quest && (!quest.title || !quest.description || quest.description.length > MAX_DESCRIPTION)) problems.push(`\`quest\` necesita \`title\` y una \`description\` de ${MAX_DESCRIPTION} letras como mucho`);
      for (const { itemId } of [...(quest?.itemRewards ?? []), ...(reward?.itemRewards ?? [])]) if (!has(items, itemId)) problems.push(`no existe el objeto "${itemId}"`);
      if (scene.shopId && !has(shops, scene.shopId)) problems.push(`no existe la tienda "${scene.shopId}"`);
      if (duel && (!PVP_MODES.includes(duel.mode) || typeof duel.allowItems !== 'boolean' || !(duel.xpPrize >= 0 && duel.xpPrize <= MAX_XP_AWARD))) problems.push(`\`duel\` necesita \`mode\` (${PVP_MODES.join(' o ')}), \`allowItems\` y \`xpPrize\``);
      if (duel && (adventure.players?.[0] ?? 1) < 2) problems.push('un `duel` necesita que `players` empiece en 2 o más');
      if (map) {
        if (!encounter && !duel) problems.push('un `map` necesita un combate');
        if (!map.name || !map.description) problems.push('`map` necesita `name` y `description`');
        for (const [field, list] of [['zone', zones], ['place', places], ['floor', floors]] as const) if (!has(list, map[field])) problems.push(`no existe "${map[field]}" para el \`${field}\` del mapa`);
        const wrong = rowsProblems(map.rows, terrain);
        problems.push(...wrong.map((problem) => `mapa: ${problem}`));
        if (wrong.length === 0 && hasBottleneck(safeCells(new Ground(map.rows, terrain)).safe)) problems.push('mapa: hay un paso de una sola casilla, y alguien caído ahí lo cerraría');
      }
      if (encounter) {
        const all = [...(encounter.enemies ?? []), ...(encounter.leader ? [encounter.leader] : [])];
        for (const id of all) if (!((enemyById.get(id)?.xpReward ?? 0) > 0)) problems.push(`no existe el enemigo "${id}", o es una invocación`);
        if (!(DIFFICULTIES as readonly string[]).includes(encounter.difficulty)) problems.push(`no existe la dificultad "${encounter.difficulty}"`);
        // Al colocarlos se descartan los que quedan muy por encima del grupo: con el nivel mínimo tiene que quedar alguno
        if (!encounter.enemies?.some((id) => (enemyById.get(id)?.level ?? 0) <= from + MAX_LEVELS_ABOVE)) problems.push(`ningún enemigo de \`enemies\` sirve a un grupo de nivel ${from}`);
      }
      return problems.map((problem) => `adventures.json, "${adventure.id}", escena ${i + 1}: ${problem}`);
    })];
  });
}

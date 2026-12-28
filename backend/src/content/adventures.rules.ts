import { MAX_LEVELS_ABOVE, DIFFICULTIES } from '../campaigns/encounter.rules';

/** Reglas puras de content/adventures.json: historias por escenas que el máster cuenta desde su panel */

export const STATS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const MAX_QUEST_DESCRIPTION = 500;

export interface Adventure {
  id: string;
  name: string;
  description: string;
  levels: [number, number];
  scenes: AdventureScene[];
}

export interface AdventureScene {
  title: string;
  text: string;
  hint?: string;
  options?: string[];
  check?: { label: string; stat: string; difficulty: number; success: string; failure: string };
  quest?: { title: string; description: string; xpReward?: number; goldReward?: number; itemRewards?: { itemId: string; quantity: number }[] };
  shopId?: string;
  encounter?: { difficulty: string; enemies: string[]; leader?: string };
}

interface Catalogs {
  enemies: { id: string; level?: number; xpReward?: number }[];
  items: { id: string }[];
  shops: { id: string }[];
}

/** Errores típicos al editar adventures.json a mano */
export function adventureProblems(adventures: Adventure[], { enemies, items, shops }: Catalogs): string[] {
  const enemyById = new Map(enemies.map((e) => [e.id, e]));
  const has = (list: { id: string }[], id: string) => list.some((x) => x.id === id);

  return adventures.flatMap((adventure) => {
    const [from, to] = adventure.levels ?? [];
    if (!adventure.name || !adventure.scenes?.length) return [`adventures.json, "${adventure.id}": necesita \`name\` y al menos una escena`];
    if (!(from >= 1 && to >= from && to <= 20)) return [`adventures.json, "${adventure.id}": \`levels\` son dos niveles entre 1 y 20, el menor primero`];

    return adventure.scenes.flatMap((scene, i) => {
      const { options, check, quest, encounter } = scene;
      const problems: string[] = [];
      if (!scene.title || !scene.text) problems.push('necesita `title` y `text`');
      if (options && new Set(options).size < 2) problems.push('`options` necesita al menos dos opciones distintas');
      if (check && (!check.label || !STATS.includes(check.stat) || !(check.difficulty >= 1 && check.difficulty <= 40))) problems.push('`check` necesita `label`, un atributo y una dificultad de 1 a 40');
      if (quest && (!quest.title || !quest.description || quest.description.length > MAX_QUEST_DESCRIPTION)) problems.push(`\`quest\` necesita \`title\` y una \`description\` de ${MAX_QUEST_DESCRIPTION} letras como mucho`);
      for (const { itemId } of quest?.itemRewards ?? []) if (!has(items, itemId)) problems.push(`no existe el objeto "${itemId}"`);
      if (scene.shopId && !has(shops, scene.shopId)) problems.push(`no existe la tienda "${scene.shopId}"`);
      if (encounter) {
        const all = [...(encounter.enemies ?? []), ...(encounter.leader ? [encounter.leader] : [])];
        for (const id of all) if (!((enemyById.get(id)?.xpReward ?? 0) > 0)) problems.push(`no existe el enemigo "${id}", o es una invocación`);
        if (!(DIFFICULTIES as readonly string[]).includes(encounter.difficulty)) problems.push(`no existe la dificultad "${encounter.difficulty}"`);
        // Al colocarlos se descartan los que quedan muy por encima del grupo: con el nivel mínimo tiene que quedar alguno
        if (!encounter.enemies?.some((id) => (enemyById.get(id)?.level ?? 0) <= from + MAX_LEVELS_ABOVE)) problems.push(`ningún enemigo de \`enemies\` sirve a un grupo de nivel ${from}`);
      }
      return problems.map((problem) => `adventures.json, "${adventure.id}", escena ${i + 1}: ${problem}`);
    });
  });
}

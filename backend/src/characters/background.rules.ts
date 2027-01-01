import { ItemDefinition } from '../common/interfaces/item-definition.interface';
import { CoreStats } from '../combat/combat.formulas';
import { ItemAmount } from '../economy/economy.rules';

/**
 * Reglas puras de los trasfondos (sin NestJS ni Prisma). Los datos viven en
 * content/backgrounds.json; el formato está en content/README.md.
 */

export interface BackgroundDefinition {
  id: string;
  name: string;
  description?: string;
  flavor?: string;
  statModifiers?: Partial<CoreStats>;
  items?: ItemAmount[]; // se añaden a los de la clase
  replaceItems?: { itemId: string; with: string }[]; // si la clase da `itemId`, se cambia por `with`
  gold?: number; // se suma al de la clase
  advantages?: string[]; // ids de proficiencies.json
  disadvantages?: string[];
}

interface StartingClass {
  startingItems?: ItemAmount[];
  startingGold?: number;
}

/**
 * Objetos y oro con los que empieza un personaje. Lo que añade el trasfondo va
 * primero, para que ocupe su ranura antes que lo de la clase, y lo repetido se junta.
 */
export function startingKit(klass: StartingClass, background: BackgroundDefinition): { items: ItemAmount[]; gold: number } {
  const swaps = new Map((background.replaceItems ?? []).map((r) => [r.itemId, r.with]));
  const fromClass = (klass.startingItems ?? []).map((item) => ({ ...item, itemId: swaps.get(item.itemId) ?? item.itemId }));

  const quantities = new Map<string, number>();
  for (const { itemId, quantity = 1 } of [...(background.items ?? []), ...fromClass]) {
    quantities.set(itemId, (quantities.get(itemId) ?? 0) + quantity);
  }
  return {
    items: [...quantities].map(([itemId, quantity]) => ({ itemId, quantity })),
    gold: (klass.startingGold ?? 0) + (background.gold ?? 0),
  };
}

const STATS: (keyof CoreStats)[] = ['str', 'dex', 'con', 'int', 'wis', 'cha', 'spd'];

/** Errores típicos al editar backgrounds.json a mano */
export function backgroundProblems(background: BackgroundDefinition, findItem: (id: string) => ItemDefinition | undefined): string[] {
  const problems: string[] = [];
  const checkItem = (id: string) => {
    if (!findItem(id)) problems.push(`no existe el objeto "${id}"`);
  };

  for (const [stat, value] of Object.entries(background.statModifiers ?? {})) {
    if (!STATS.includes(stat as keyof CoreStats)) problems.push(`no existe el atributo "${stat}"`);
    else if (!Number.isInteger(value)) problems.push(`el modificador de "${stat}" debe ser un entero`);
  }
  for (const { itemId, quantity } of background.items ?? []) {
    checkItem(itemId);
    if (quantity !== undefined && !(Number.isInteger(quantity) && quantity >= 1)) problems.push(`la cantidad de "${itemId}" debe ser un entero positivo`);
  }
  for (const { itemId, with: replacement } of background.replaceItems ?? []) {
    checkItem(itemId);
    checkItem(replacement);
    const slot = findItem(itemId)?.equipable?.slot;
    if (slot && findItem(replacement) && findItem(replacement)!.equipable?.slot !== slot) {
      problems.push(`"${replacement}" no va en la misma ranura que "${itemId}"`);
    }
  }
  if (background.gold !== undefined && !(Number.isInteger(background.gold) && background.gold >= 0)) {
    problems.push('`gold` debe ser un entero, sin decimales ni negativos');
  }
  return problems;
}

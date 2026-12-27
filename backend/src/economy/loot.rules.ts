/**
 * Reglas puras del botín (sin NestJS ni Prisma): qué sueltan los enemigos al
 * ganar y cómo se comprueba el reparto. Las cantidades viven en
 * content/loot.json; el formato está en content/README.md.
 */

export interface LootItem {
  itemId: string;
  chance: number; // de 0 a 1
  quantity?: number; // 1 si falta
}

export interface LootDefinition {
  id: string;
  enemyId?: string; // de un enemigo concreto; gana a la de su categoría
  category?: string; // de todos los de esa categoría de enemies.json
  gold?: number; // oro medio
  goldPerXp?: number; // si no hay `gold`: oro medio por cada punto de experiencia que da
  items?: LootItem[];
}

export interface Spoils {
  gold: number;
  items: { itemId: string; quantity: number }[];
}

export interface LootShare extends Spoils {
  characterId: string;
}

interface Enemy {
  id: string;
  category?: string;
  xpReward?: number;
}

/** Lo que falta en la ficha de un enemigo se toma de su categoría */
export function lootOf(enemy: Enemy, table: LootDefinition[]): LootDefinition | null {
  const own = table.find((l) => l.enemyId === enemy.id);
  const shared = table.find((l) => l.category && l.category === enemy.category);
  return own || shared ? ({ ...shared, ...own } as LootDefinition) : null;
}

/** Tira el botín de todos los vencidos y lo junta en un solo montón */
export function rollLoot(enemies: Enemy[], table: LootDefinition[], rng: () => number = Math.random): Spoils {
  let gold = 0;
  const items = new Map<string, number>();
  for (const enemy of enemies) {
    const loot = lootOf(enemy, table);
    if (!loot) continue;
    const average = loot.gold ?? (loot.goldPerXp ?? 0) * (enemy.xpReward ?? 0);
    gold += Math.round(average * (0.75 + rng() * 0.5)); // un 25 % arriba o abajo
    for (const { itemId, chance, quantity = 1 } of loot.items ?? []) {
      if (rng() < chance) items.set(itemId, (items.get(itemId) ?? 0) + quantity);
    }
  }
  return { gold, items: [...items].map(([itemId, quantity]) => ({ itemId, quantity })) };
}

export const isEmpty = (spoils: Spoils) => spoils.gold <= 0 && spoils.items.length === 0;

/** No se puede repartir más de lo que hay; lo que sobre se queda allí. Devuelve el motivo, o null si vale */
export function shareProblem(loot: Spoils, shares: LootShare[]): string | null {
  if (new Set(shares.map((s) => s.characterId)).size < shares.length) return 'Un personaje aparece dos veces en el reparto.';
  if (shares.reduce((sum, s) => sum + s.gold, 0) > loot.gold) return `Solo hay ${loot.gold} de oro para repartir.`;
  const left = new Map(loot.items.map((i) => [i.itemId, i.quantity]));
  for (const { itemId, quantity } of shares.flatMap((s) => s.items)) {
    left.set(itemId, (left.get(itemId) ?? 0) - quantity);
    if (left.get(itemId)! < 0) return 'Has repartido más objetos de los que hay en el botín.';
  }
  return null;
}

/** "14 de oro, Daga y 2 Poción de Vida" */
export function describeSpoils({ gold, items }: Spoils, nameOf: (itemId: string) => string): string {
  const parts = [...(gold > 0 ? [`${gold} de oro`] : []), ...items.map((i) => (i.quantity > 1 ? `${i.quantity} × ${nameOf(i.itemId)}` : nameOf(i.itemId)))];
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}` : (parts[0] ?? '');
}

/** Errores típicos al editar loot.json a mano */
export function lootProblems(table: LootDefinition[], enemies: Enemy[], items: { id: string }[]): string[] {
  const problems: string[] = [];
  for (const loot of table) {
    const where = `loot.json, "${loot.id}"`;
    if (!loot.enemyId === !loot.category) problems.push(`${where}: necesita \`enemyId\` o \`category\`, y solo uno`);
    if (loot.enemyId && !enemies.some((e) => e.id === loot.enemyId)) problems.push(`${where}: no existe el enemigo "${loot.enemyId}"`);
    if (loot.category && !enemies.some((e) => e.category === loot.category)) problems.push(`${where}: no hay enemigos de la categoría "${loot.category}"`);
    for (const key of ['gold', 'goldPerXp'] as const) {
      if (loot[key] !== undefined && !(loot[key]! >= 0)) problems.push(`${where}: \`${key}\` debe ser un número, y no negativo`);
    }
    for (const { itemId, chance, quantity = 1 } of loot.items ?? []) {
      if (!items.some((i) => i.id === itemId)) problems.push(`${where}: no existe el objeto "${itemId}"`);
      if (!(chance > 0 && chance <= 1)) problems.push(`${where}: \`chance\` de "${itemId}" va de 0 a 1`);
      if (!Number.isInteger(quantity) || quantity < 1) problems.push(`${where}: la cantidad de "${itemId}" debe ser un entero positivo`);
    }
  }
  return problems;
}

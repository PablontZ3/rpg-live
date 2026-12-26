import { CoreStats } from '../combat/combat.formulas';
import { ContentService } from '../content/content.service';
import { ItemDefinition, applyStatModifiers } from '../common/interfaces/item-definition.interface';

export interface InventoryItemLike {
  id: string;
  itemId: string | null;
  definition: unknown; // JSON de Prisma
  equippedSlot: string | null;
}

/** Resuelve la definición de un objeto de inventario, venga del catálogo o sea personalizado */
export function resolveItemDefinition(item: InventoryItemLike, content: ContentService): ItemDefinition {
  if (item.itemId) return content.findById('items', item.itemId) as ItemDefinition;
  return item.definition as ItemDefinition;
}

export const EQUIPMENT_SLOTS = [
  'helmet', 'armor', 'accessory1', 'accessory2', 'ring1', 'ring2', 'necklace', 'mainHand', 'offHand',
] as const;

export interface EquippedEffects {
  stats: CoreStats;
  armorBonus: number; // suma de todos los items equipados con equipable.armorBonus
  equipmentBonus: number; // suma de todos los items equipados con equipable.equipmentBonus
  weaponDamage?: string; // notación del arma equipada, si hay una; si no, ataque desarmado
}

/**
 * Combina las estadísticas base de un personaje con los bonificadores de
 * todo lo que tenga equipado en los 9 slots disponibles: helmet, armor,
 * accessory1/2, ring1/2, necklace, mainHand, offHand.
 */
export function resolveEquippedEffects(
  baseStats: CoreStats,
  inventory: InventoryItemLike[],
  content: ContentService,
): EquippedEffects {
  const equipped = inventory
    .filter((i) => i.equippedSlot !== null)
    .map((i) => ({ slot: i.equippedSlot, definition: resolveItemDefinition(i, content) }))
    .filter((i) => i.definition);

  const stats = applyStatModifiers(baseStats, equipped.map((i) => i.definition));

  let armorBonus = 0;
  let equipmentBonus = 0;
  let weaponDamage: string | undefined;

  for (const { slot, definition } of equipped) {
    armorBonus += definition.equipable?.armorBonus ?? 0;
    equipmentBonus += definition.equipable?.equipmentBonus ?? 0;
    if (slot === 'mainHand') weaponDamage = definition.equipable?.weaponDamage;
  }

  return { stats, armorBonus, equipmentBonus, weaponDamage };
}

/**
 * Si un objeto cabe en una ranura. Las numeradas son intercambiables: un
 * anillo definido para `ring1` también va en `ring2`.
 */
export function fitsSlot(definition: ItemDefinition, slot: string): boolean {
  const own = definition.equipable?.slot;
  if (!own || !(EQUIPMENT_SLOTS as readonly string[]).includes(slot)) return false;
  const family = (name: string) => name.replace(/\d+$/, '');
  return family(own) === family(slot);
}

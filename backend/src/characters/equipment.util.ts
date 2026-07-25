import { CoreStats } from '../combat/combat.formulas';
import { ContentService } from '../content/content.service';
import { ItemDefinition, applyStatModifiers } from '../common/interfaces/item-definition.interface';

export interface InventoryItemLike {
  id: string;
  itemId: string | null;
  definition: unknown; // JSON de Prisma
  equipped: boolean;
}

/** Resuelve la definición de un objeto de inventario, venga del catálogo o sea personalizado */
export function resolveItemDefinition(item: InventoryItemLike, content: ContentService): ItemDefinition {
  if (item.itemId) return content.findById('items', item.itemId) as ItemDefinition;
  return item.definition as ItemDefinition;
}

export interface EquippedEffects {
  stats: CoreStats;
  armorBonus: number; // suma de todos los items equipados con equipable.armorBonus
  equipmentBonus: number; // suma de todos los items equipados con equipable.equipmentBonus
  weaponDamage?: string; // notación del arma equipada, si hay una; si no, ataque desarmado
}

/**
 * Combina las estadísticas base de un personaje con los bonificadores de
 * todo lo que tenga equipado (arma, armadura, accesorios). No hay límite de
 * "un solo objeto por slot" a nivel de cálculo — eso se fuerza al equipar
 * (ver CharactersService.equipItem) — así que aquí simplemente se suma todo
 * lo que esté marcado como equipado.
 */
export function resolveEquippedEffects(
  baseStats: CoreStats,
  inventory: InventoryItemLike[],
  content: ContentService,
): EquippedEffects {
  const equipped = inventory.filter((i) => i.equipped);
  const definitions = equipped.map((i) => resolveItemDefinition(i, content)).filter(Boolean);

  const stats = applyStatModifiers(baseStats, definitions);

  let armorBonus = 0;
  let equipmentBonus = 0;
  let weaponDamage: string | undefined;

  for (const def of definitions) {
    if (!def.equipable) continue;
    if (def.equipable.slot === 'armor' && def.equipable.armorBonus) armorBonus += def.equipable.armorBonus;
    if (def.equipable.slot === 'accessory' && def.equipable.equipmentBonus) equipmentBonus += def.equipable.equipmentBonus;
    if (def.equipable.slot === 'weapon' && def.equipable.weaponDamage) weaponDamage = def.equipable.weaponDamage;
  }

  return { stats, armorBonus, equipmentBonus, weaponDamage };
}

import { CoreStats } from '../../combat/combat.formulas';

/**
 * ItemDefinition
 * ---------------------------------------------------------------------------
 * Forma ÚNICA para cualquier objeto del juego, venga del catálogo estático
 * (content/items.json) o lo improvise el máster sobre la marcha (guardado
 * como JSON en InventoryItem.definition). No hay "tipos" de objeto en el
 * código — una llave, una poción, una armadura o un arma son la MISMA
 * estructura con distintas propiedades activadas:
 *
 *   - Llave: solo `description` (+ opcionalmente un `eventTag` para que la
 *     narrativa la reconozca).
 *   - Poción: `usable` con efecto de curar vida/maná.
 *   - Armadura: `equipable` con slot "armor" y `armorBonus`/`equipmentBonus`.
 *   - Arma: `equipable` con slot "weapon" y `weaponDamage` (notación de
 *     dados, ej. "1d8+2" o "2d6+FUE").
 */
export type StatKey = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha' | 'spd';

export type UsableEffect =
  | { effect: 'heal'; value: number }
  | { effect: 'restore_mana'; value: number }
  | { effect: 'cure_status'; statusId: string }
  | { effect: 'buff'; buffStat: StatKey; buffAmount: number; buffDuration: number };

export interface EquipableDefinition {
  slot: 'weapon' | 'armor' | 'accessory';
  armorBonus?: number; // solo slot "armor": suma a Defensa Física
  equipmentBonus?: number; // solo slot "accessory": suma a Defensa Mágica
  weaponDamage?: string; // solo slot "weapon": notación de dados, ej. "1d8+FUE"
}

export interface ItemDefinition {
  id?: string; // solo objetos de catálogo
  name: string;
  description?: string;
  eventTag?: string; // identificador libre para que la narrativa reconozca el objeto (ej. una llave)
  statModifiers?: Partial<Record<StatKey, number>>;
  usable?: UsableEffect;
  equipable?: EquipableDefinition;
}

/** Suma los statModifiers de una lista de definiciones sobre unas stats base */
export function applyStatModifiers(base: CoreStats, definitions: ItemDefinition[]): CoreStats {
  const result = { ...base };
  for (const def of definitions) {
    if (!def.statModifiers) continue;
    for (const [key, value] of Object.entries(def.statModifiers)) {
      result[key as StatKey] += value as number;
    }
  }
  return result;
}

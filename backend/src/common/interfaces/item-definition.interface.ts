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

/** Sobre los objetivos enemigos: `range` en casillas y `targetCategories` de content/enemies.json son opcionales */
interface EnemyTargeting {
  range?: number;
  targetCategories?: string[];
}

export type UsableEffect =
  | { effect: 'heal'; value: number; target?: 'ally' } // con "ally", a uno mismo o a un compañero en pie que esté al lado
  | { effect: 'restore_mana'; value: number; target?: 'ally' }
  | { effect: 'cure_status'; statusId: string; target?: 'ally' }
  // Estado de content/status_effects.json; sin `target`, sobre quien usa el objeto
  | ({ effect: 'apply_status'; statusId: string; duration?: number; target?: 'enemy' | 'enemies_in_range' } & EnemyTargeting)
  | { effect: 'revive'; hpPercent: number; target: 'fallen_ally' }
  | { effect: 'teleport' } // a la casilla libre más lejana de los enemigos
  | ({ effect: 'damage'; value: number; target: 'enemy' | 'enemies_in_range' } & EnemyTargeting);

export interface EquipableDefinition {
  slot: 'helmet' | 'armor' | 'accessory1' | 'accessory2' | 'ring1' | 'ring2' | 'necklace' | 'mainHand' | 'offHand';
  armorBonus?: number; // suma a Defensa Física, en cualquier ranura
  equipmentBonus?: number; // suma a Defensa Mágica, en cualquier ranura
  weaponDamage?: string; // notación de dados, ej. "1d8+FUE" (solo cuenta en mainHand)
  handedness?: 'one' | 'two'; // para armas: a una o dos manos
  range?: number; // casillas a las que llega el arma; sin él, 1 (solo cuenta en mainHand)
  onWeaponHit?: { statusId: string; duration: number }[]; // estados que deja al golpear (solo cuenta en mainHand)
  lifeSteal?: number; // fracción del daño hecho que vuelve como vida, en cualquier ranura
  regeneration?: number; // vida que recupera al empezar cada turno de combate, en cualquier ranura
  heavy?: boolean; // pesado: frena y resta puntería a quien no es de una clase con `heavyArmor`
  weaponCategory?: string; // sword, dagger, bow, staff, shield, etc.
}

export interface ItemDefinition {
  id?: string; // solo objetos de catálogo
  name: string;
  description?: string;
  eventTag?: string; // identificador libre para que la narrativa reconozca el objeto (ej. una llave)
  statModifiers?: Partial<Record<StatKey, number>>;
  price?: number; // oro que cuesta en una tienda; sin él, no se vende en ninguna
  sellPrice?: number; // oro que da al venderlo; sin él, la mitad de `price`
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

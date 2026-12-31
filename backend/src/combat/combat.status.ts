/**
 * combat.status.ts — interpretación pura de content/status_effects.json: qué
 * cambia en un combatiente mientras lleva encima uno o varios estados.
 * Todos los campos son opcionales y se combinan entre sí; ver content/README.md.
 */
import { CoreStats, movementFor } from './combat.formulas';

export interface StatusApplication {
  statusId: string;
  duration: number;
}

export interface StatusTraits {
  stats: Partial<CoreStats>;
  armor: number;
  magicArmor: number;
  /** Puntos que se suman a la tirada de d20 */
  accuracy: number;
  /** Puntos porcentuales de probabilidad de crítico */
  crit: number;
  movement: number;
  damageMultiplier: number;
  damageTakenMultiplier: number;
  /** Sustituye al arma equipada (transformaciones) */
  weaponDamage?: string;
  /** Fracción del daño recibido que vuelve al atacante */
  reflectDamage: number;
  onWeaponHit: StatusApplication[];
  blocksMagic: boolean;
  /** Un combatiente de la IA ataca a su propio bando */
  turnsAgainstAllies: boolean;
  /** Aturdido, congelado, asustado...: tampoco reacciona fuera de su turno */
  cannotReact: boolean;
  /** Estados que se gastan al esquivar un ataque o al repetir un hechizo */
  evadeStatusIds: string[];
  repeatSpellStatusIds: string[];
}

export function combineStatuses(definitions: any[]): StatusTraits {
  const traits: StatusTraits = {
    stats: {},
    armor: 0,
    magicArmor: 0,
    accuracy: 0,
    crit: 0,
    movement: 0,
    damageMultiplier: 1,
    damageTakenMultiplier: 1,
    reflectDamage: 0,
    onWeaponHit: [],
    blocksMagic: false,
    turnsAgainstAllies: false,
    cannotReact: false,
    evadeStatusIds: [],
    repeatSpellStatusIds: [],
  };

  for (const def of definitions) {
    const m = def.modifiers ?? {};
    for (const [stat, value] of Object.entries(m.stats ?? {}) as [keyof CoreStats, number][]) {
      traits.stats[stat] = (traits.stats[stat] ?? 0) + value;
    }
    traits.armor += m.armor ?? 0;
    traits.magicArmor += m.magicArmor ?? 0;
    traits.accuracy += m.accuracy ?? 0;
    traits.crit += m.crit ?? 0;
    traits.movement += m.movement ?? 0;
    traits.damageMultiplier *= m.damageMultiplier ?? 1;
    traits.damageTakenMultiplier *= m.damageTakenMultiplier ?? 1;
    traits.weaponDamage = m.weaponDamage ?? traits.weaponDamage;
    traits.reflectDamage += def.reflectDamage ?? 0;
    if (def.onWeaponHit) traits.onWeaponHit.push(def.onWeaponHit);
    if (def.blocksMagic) traits.blocksMagic = true;
    if (def.turnsAgainstAllies) traits.turnsAgainstAllies = true;
    if (['skip_turn', 'cannot_use_main_action'].includes(def.numericEffect?.type)) traits.cannotReact = true;
    if (def.evadeNextAttack) traits.evadeStatusIds.push(def.id);
    if (def.repeatNextSpell) traits.repeatSpellStatusIds.push(def.id);
  }
  return traits;
}

export function addStats(base: CoreStats, bonus: Partial<CoreStats>): CoreStats {
  const result = { ...base };
  for (const key of Object.keys(bonus) as (keyof CoreStats)[]) result[key] += bonus[key] ?? 0;
  return result;
}

/** Lo que duele un golpe con los estados de quien lo recibe: 0 si es inmune y, si no, al menos 1 */
export function damageTaken(amount: number, traits: Pick<StatusTraits, 'damageTakenMultiplier'>): number {
  if (amount <= 0 || traits.damageTakenMultiplier <= 0) return 0;
  return Math.max(1, Math.round(amount * traits.damageTakenMultiplier));
}

/**
 * Vida que quita o da un estado cada turno. `maxHpRatio` hace que siga contando
 * contra quien tiene mucha vida, y `maxValue` que no arrase a un jefe.
 */
export function perTurnAmount({ value = 0, maxHpRatio = 0, maxValue = Infinity }: { value?: number; maxHpRatio?: number; maxValue?: number }, maxHp: number): number {
  return Math.max(value, Math.min(maxValue, Math.round(maxHp * maxHpRatio)));
}

/** Casillas que puede recorrer un combatiente en su turno */
export function turnMovement(speed: number, traits: StatusTraits, extra = 0): number {
  return Math.max(0, movementFor(speed + (traits.stats.spd ?? 0), extra) + traits.movement);
}

import { CoreStats, MainStatKey, Rng, abilityModifier, rollDie } from '../combat/combat.formulas';

/** Reglas puras de una tirada de atributo contra una dificultad: d20 + modificador, y se supera al igualarla */

export const CHECK_STATS: MainStatKey[] = ['str', 'dex', 'con', 'int', 'wis', 'cha', 'spd'];
export const MAX_DIFFICULTY = 40;

export function rollCheck(stats: CoreStats, stat: MainStatKey, difficulty: number, rng?: Rng) {
  const die = rollDie(20, rng);
  const modifier = abilityModifier(stats[stat]);
  return { die, modifier, success: die + modifier >= difficulty };
}

/** Lo que ven los jugadores: si el máster esconde la dificultad, solo si se ha superado */
export function publicCheck<T extends { hidden: boolean; difficulty: number }>(check: T): Omit<T, 'difficulty'> & { difficulty: number | null } {
  return { ...check, difficulty: check.hidden ? null : check.difficulty };
}

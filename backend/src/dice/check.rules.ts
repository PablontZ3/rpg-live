import { CoreStats, MainStatKey, Rng, abilityModifier, rollDie } from '../combat/combat.formulas';
import type { Edge } from './proficiency.rules';

/** Reglas puras de una tirada de atributo contra una dificultad: d20 + modificador, y se supera al igualarla */

export const CHECK_STATS: MainStatKey[] = ['str', 'dex', 'con', 'int', 'wis', 'cha', 'spd'];
export const MAX_DIFFICULTY = 40;

export interface CheckOutcome {
  die: number; // el que cuenta
  otherDie: number | null; // el descartado
  edge: Edge | null;
  modifier: number;
  success: boolean;
}

/** Con ventaja se tiran dos dados y cuenta el mejor; con desventaja, el peor */
export function rollCheck(stats: CoreStats, stat: MainStatKey, difficulty: number, edge: Edge | null = null, rng?: Rng): CheckOutcome {
  const dice = [rollDie(20, rng), ...(edge ? [rollDie(20, rng)] : [])].sort((a, b) => a - b);
  if (edge === 'advantage') dice.reverse();
  const [die, otherDie = null] = dice;
  const modifier = abilityModifier(stats[stat]);
  return { die, otherDie, edge, modifier, success: die + modifier >= difficulty };
}

/** «17», o «17 (de 17 y 6, con ventaja)» */
export function diceText({ die, otherDie, edge }: Pick<CheckOutcome, 'die' | 'otherDie' | 'edge'>): string {
  return otherDie === null ? `${die}` : `${die} (de ${die} y ${otherDie}, con ${edge === 'advantage' ? 'ventaja' : 'desventaja'})`;
}

/** Lo que ven los jugadores: si el máster esconde la dificultad, solo si se ha superado */
export function publicCheck<T extends { hidden: boolean; difficulty: number }>(check: T): Omit<T, 'difficulty'> & { difficulty: number | null } {
  return { ...check, difficulty: check.hidden ? null : check.difficulty };
}

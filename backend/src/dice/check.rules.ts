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

/** Quien tira en contra, en una enfrentada: un NPC, un enemigo o quien diga el máster. Tira el servidor al pedirla */
export interface Opponent {
  name: string;
  proficiencyId: string | null;
  die: number;
  otherDie: number | null;
  edge: Edge | null;
  modifier: number;
}

export const MIN_OPPONENT_BONUS = -5;
export const MAX_OPPONENT_BONUS = 20;

/** Con ventaja se tiran dos dados y cuenta el mejor; con desventaja, el peor */
function rollDice(edge: Edge | null, rng?: Rng): { die: number; otherDie: number | null } {
  const dice = [rollDie(20, rng), ...(edge ? [rollDie(20, rng)] : [])].sort((a, b) => a - b);
  if (edge === 'advantage') dice.reverse();
  const [die, otherDie = null] = dice;
  return { die, otherDie };
}

export function rollCheck(stats: CoreStats, stat: MainStatKey, difficulty: number, edge: Edge | null = null, rng?: Rng): CheckOutcome {
  const { die, otherDie } = rollDice(edge, rng);
  const modifier = abilityModifier(stats[stat]);
  return { die, otherDie, edge, modifier, success: die + modifier >= difficulty };
}

/** «17», o «17 (de 17 y 6, con ventaja)» */
export function diceText({ die, otherDie, edge }: Pick<CheckOutcome, 'die' | 'otherDie' | 'edge'>): string {
  return otherDie === null ? `${die}` : `${die} (de ${die} y ${otherDie}, con ${edge === 'advantage' ? 'ventaja' : 'desventaja'})`;
}

/** Lo que saca el otro es la dificultad: si empatan, gana el personaje */
export function rollOpponent(who: Pick<Opponent, 'name' | 'proficiencyId' | 'edge' | 'modifier'>, rng?: Rng): { opponent: Opponent; difficulty: number } {
  const opponent = { ...who, ...rollDice(who.edge, rng) };
  return { opponent, difficulty: opponent.die + opponent.modifier };
}

/**
 * Lo que ven los jugadores. Si el máster esconde la dificultad, solo si se ha superado; y en una
 * enfrentada no se sabe lo que ha sacado el otro hasta que han tirado todos.
 */
export function publicCheck<T extends { hidden: boolean; difficulty: number; isOpen: boolean; opponent?: unknown }>(check: T): Omit<T, 'difficulty'> & { difficulty: number | null } {
  const against = check.opponent as Opponent | null | undefined;
  if (!check.hidden && !(against && check.isOpen)) return check;
  return { ...check, difficulty: null, ...(against ? { opponent: { name: against.name, proficiencyId: against.proficiencyId } } : {}) };
}

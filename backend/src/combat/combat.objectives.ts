/**
 * combat.objectives.ts — reglas puras de lo que hay que conseguir en mitad de un
 * combate: golpear una campana tres veces, cerrar un portal... Lo pone el máster
 * y cada intento es la acción principal de quien lo hace.
 */
import { MainStatKey, statAbbr } from './combat.formulas';
import { MapSize, isInsideMap, manhattan } from './combat.grid';
import { CHECK_STATS, CheckOutcome, MAX_DIFFICULTY, diceText } from '../dice/check.rules';

export const MAX_OBJECTIVES = 5;
export const MAX_TIMES = 10;

export interface Objective {
  id: string;
  name: string;
  /** Con qué atributo se tira; null = sale siempre */
  stat: MainStatKey | null;
  /** La pericia de esa tirada (content/proficiencies.json), si lleva */
  proficiencyId?: string | null;
  difficulty: number | null;
  /** Cuántas veces hay que lograrlo, y cuántas van */
  needed: number;
  done: number;
  /** Casilla junto a la que hay que estar; null = desde cualquier sitio */
  posX: number | null;
  posY: number | null;
}

export interface ObjectiveSetup {
  proficiencyId?: unknown;
  stat?: unknown;
  difficulty?: unknown;
  needed?: unknown;
  posX?: unknown;
  posY?: unknown;
}

const isBetween = (n: unknown, min: number, max: number): n is number => Number.isInteger(n) && (n as number) >= min && (n as number) <= max;

/** Qué está mal en lo que pide el máster, o null */
export function objectiveProblem({ stat, difficulty, needed, posX, posY }: ObjectiveSetup, map?: MapSize): string | null {
  if (!isBetween(needed, 1, MAX_TIMES)) return `Las veces van de 1 a ${MAX_TIMES}.`;
  if (stat != null && !CHECK_STATS.includes(stat as MainStatKey)) return 'Ese atributo no existe.';
  if (stat != null && !isBetween(difficulty, 1, MAX_DIFFICULTY)) return `La dificultad va de 1 a ${MAX_DIFFICULTY}.`;
  const placed = posX != null || posY != null;
  if (placed && !isInsideMap({ x: posX as number, y: posY as number }, map)) return 'Esa casilla no está en el mapa.';
  return null;
}

export const MAX_COUNTDOWN = 20;

/** Algo que va a ocurrir y cuándo: «el hielo se rompe» al empezar la ronda `round`. Solo avisa; lo que pase lo hace el máster */
export interface Countdown {
  event: string;
  round: number;
  /** Ya se ha avisado. Si el primero de la ronda se retira, la ronda empieza otra vez con el siguiente */
  told?: boolean;
}

export const countdownProblem = (rounds: unknown): string | null => (isBetween(rounds, 1, MAX_COUNTDOWN) ? null : `Las rondas van de 1 a ${MAX_COUNTDOWN}.`);

/** Lo que se cuenta al empezar una ronda, si es la de la cuenta atrás */
export const countdownNotice = (countdown: Countdown | null, round: number): string | null =>
  countdown?.round === round && !countdown.told ? `Se acaba la cuenta atrás: «${countdown.event}».` : null;

/** Hay que estar encima o al lado */
export function isWithinReach(objective: Pick<Objective, 'posX' | 'posY'>, who: { posX: number | null; posY: number | null }): boolean {
  if (objective.posX === null || objective.posY === null || who.posX === null || who.posY === null) return true;
  return manhattan({ x: objective.posX, y: objective.posY }, { x: who.posX, y: who.posY }) <= 1;
}

export function describeAttempt(actor: string, objective: Objective, roll: CheckOutcome | null): string {
  const { name, stat, difficulty, done, needed } = objective;
  const count = needed > 1 ? ` (${done} de ${needed})` : '';
  const end = done >= needed ? ' ¡Objetivo cumplido!' : '';
  if (!roll) return `${actor}: «${name}»${count}.${end}`;
  const sum = `${diceText(roll)} ${roll.modifier < 0 ? '−' : '+'} ${Math.abs(roll.modifier)} (${statAbbr(stat!)}) = ${roll.die + roll.modifier} contra ${difficulty}`;
  return `${actor} intenta «${name}»: ${sum}, ${roll.success ? 'lo consigue' : 'no lo consigue'}${count}.${end}`;
}

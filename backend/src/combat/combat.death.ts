import { Rng, rollDie } from './combat.formulas';

/**
 * Reglas puras de la tirada de salvación: un personaje a 0 de vida tira 1d20 en
 * cada turno suyo. Con tres éxitos se levanta; con tres fallos deja de tirar y
 * solo puede levantarlo otro. Nunca muere del todo por esto.
 */

export const SAVES_NEEDED = 3;
const SAVE_DIFFICULTY = 10;
/** Parte de la vida máxima con la que se levanta */
const STAND_UP_RATIO = 0.1;

export interface DeathSaves {
  deathSuccesses: number;
  deathFailures: number;
}

export const canStillSave = (s: DeathSaves) => s.deathFailures < SAVES_NEEDED;

/** Un 20 lo levanta en el acto y un 1 cuenta como dos fallos */
export function rollDeathSave(before: DeathSaves, rng?: Rng): DeathSaves & { roll: number; standsUp: boolean } {
  const roll = rollDie(20, rng);
  const success = roll >= SAVE_DIFFICULTY;
  const deathSuccesses = Math.min(SAVES_NEEDED, before.deathSuccesses + (success ? 1 : 0));
  const deathFailures = Math.min(SAVES_NEEDED, before.deathFailures + (success ? 0 : roll === 1 ? 2 : 1));
  return { roll, deathSuccesses, deathFailures, standsUp: roll === 20 || deathSuccesses >= SAVES_NEEDED };
}

export const standUpHp = (maxHp: number) => Math.max(1, Math.round(maxHp * STAND_UP_RATIO));

export function describeDeathSave(name: string, save: ReturnType<typeof rollDeathSave>, hp: number): string {
  const start = `Salvación de ${name}: saca un ${save.roll}`;
  if (save.standsUp) return `${start} y vuelve en pie con ${hp} de vida.`;
  if (!canStillSave(save)) return `${start}. Tercer fallo: ya no se levanta solo, pero un compañero puede reanimarlo.`;
  return `${start}. Lleva ${count(save.deathSuccesses, 'éxito')} y ${count(save.deathFailures, 'fallo')} de ${SAVES_NEEDED}.`;
}

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

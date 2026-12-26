import { CoreStats } from './combat.formulas';

/**
 * combat.sides.ts — reglas puras sobre quién lucha con quién (sin NestJS ni Prisma).
 *
 * El grupo son los personajes y los NPC; el resto son hostiles. Un NPC hostil
 * no existe a propósito: para eso está el catálogo de enemigos.
 */
export interface CombatSideInfo {
  character?: { currentHp: number } | null;
  enemy?: { currentHp: number } | null;
  npc?: { currentHp: number | null } | null;
  /** Criatura de enemies.json invocada por un jugador */
  isAlly?: boolean;
}

export function isPartySide(p: CombatSideInfo): boolean {
  return !!p.character || !!p.npc || !!p.isAlly;
}

export function participantHp(p: CombatSideInfo): number {
  return p.character?.currentHp ?? p.enemy?.currentHp ?? p.npc?.currentHp ?? 0;
}

/**
 * Victoria: han caído todos los hostiles. Derrota: han caído todos los
 * personajes, aunque quede un NPC en pie, porque sin jugadores no hay partida.
 */
export function combatOutcome(participants: CombatSideInfo[]): 'victory' | 'defeat' | null {
  const allDown = (group: CombatSideInfo[]) => group.length > 0 && group.every((p) => participantHp(p) <= 0);
  if (allDown(participants.filter((p) => p.character))) return 'defeat';
  if (allDown(participants.filter((p) => !isPartySide(p)))) return 'victory';
  return null;
}

/**
 * Un NPC no guarda atributos ni armadura: lucha como una persona corriente, todo
 * a 10. Su ataque (dados y puntería) lo pone el máster en su ficha.
 */
export const NPC_STATS: CoreStats = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, spd: 10 };

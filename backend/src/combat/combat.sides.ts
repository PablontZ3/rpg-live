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
  /** Equipo en un combate entre jugadores */
  team?: number | null;
}

export function isPartySide(p: CombatSideInfo): boolean {
  return !!p.character || !!p.npc || !!p.isAlly;
}

export interface Side {
  isParty: boolean;
  team?: number | null;
}

export const sideOf = (p: CombatSideInfo): Side => ({ isParty: isPartySide(p), team: p.team });

/** Luchan juntos: el grupo o los enemigos y, en un combate entre jugadores, los del mismo equipo */
export function sameSide(a: Side, b: Side): boolean {
  return a.isParty === b.isParty && (a.team ?? null) === (b.team ?? null);
}

/** Equipos con algún personaje en pie. Una criatura invocada no cuenta: sin su jugador no hay combate */
export function teamsStanding(participants: CombatSideInfo[]): number[] {
  return [...new Set(participants.filter((p) => p.character && participantHp(p) > 0 && p.team != null).map((p) => p.team!))];
}

export function participantHp(p: CombatSideInfo): number {
  return p.character?.currentHp ?? p.enemy?.currentHp ?? p.npc?.currentHp ?? 0;
}

export interface Striker extends Side {
  participantId: string;
  traits: { turnsAgainstAllies: boolean };
}

/** Quién es enemigo de quién: a los que alcanza un área y a los que apunta la IA. Un encantado confunde a los suyos con el enemigo */
export function isFoe(actor: Striker, other: Striker): boolean {
  if (actor.participantId === other.participantId) return false;
  return actor.traits.turnsAgainstAllies === sameSide(actor, other);
}

/** A quién se puede elegir como objetivo de un ataque: a cualquiera menos a uno mismo. Un encantado, solo a los suyos */
export function canStrike(actor: Striker, target: Striker): boolean {
  if (actor.participantId === target.participantId) return false;
  return !actor.traits.turnsAgainstAllies || isFoe(actor, target);
}

/**
 * Victoria: han caído todos los hostiles. Derrota: han caído todos los
 * personajes, aunque quede un NPC en pie, porque sin jugadores no hay partida.
 * Entre jugadores (`pvp`) acaba cuando queda un equipo en pie, o ninguno.
 */
export function combatOutcome(participants: CombatSideInfo[]): 'victory' | 'defeat' | 'pvp' | null {
  if (participants.some((p) => p.team != null)) return teamsStanding(participants).length <= 1 ? 'pvp' : null;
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

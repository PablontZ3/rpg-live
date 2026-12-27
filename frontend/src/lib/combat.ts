import { CombatParticipant, PvpRules } from './types';

/** Un participante es un personaje, un enemigo o un NPC: devuelve el que sea */
export function participantEntity(p?: CombatParticipant | null) {
  return p?.character ?? p?.enemy ?? p?.npc;
}

export function participantName(p?: CombatParticipant | null): string {
  return p?.character?.name ?? p?.enemy?.displayName ?? p?.npc?.name ?? '';
}

export const isStanding = (p: CombatParticipant) => (participantEntity(p)?.currentHp ?? 0) > 0;

/** Del bando de los jugadores. Réplica de backend/src/combat/combat.sides.ts:isPartySide */
export const isPartySide = (p: CombatParticipant) => !p.enemy || !!p.isAlly;

/** Luchan juntos. Réplica de backend/src/combat/combat.sides.ts:sameSide: entre jugadores, solo los del mismo equipo */
export const sameSide = (a: CombatParticipant, b: CombatParticipant) => isPartySide(a) === isPartySide(b) && (a.team ?? null) === (b.team ?? null);

/** Las reglas de un combate entre jugadores, en una línea */
export function describePvp(rules: PvpRules): string {
  return [
    rules.mode === 'teams' ? 'por equipos' : 'todos contra todos',
    rules.lethal ? 'a muerte: al acabar nadie recupera la vida' : 'al acabar todos recuperan la vida y el recurso que tenían',
    rules.allowItems ? null : 'sin objetos',
    rules.xpPrize > 0 ? `${rules.xpPrize} de experiencia para quien gane` : null,
  ].filter(Boolean).join(' · ');
}

export function distanceBetween(a: CombatParticipant, b: CombatParticipant): number {
  if (a.posX === null || a.posY === null || b.posX === null || b.posY === null) return 0;
  return Math.abs(a.posX - b.posX) + Math.abs(a.posY - b.posY);
}

/** Quien lo lleva no está conectado: su jugador o, si es un NPC del máster, el máster */
export function isOffline(p: CombatParticipant | null | undefined, presence: { id: string }[], masterId?: string): boolean {
  if (presence.length === 0) return false; // aún no ha llegado la lista: quien la mira siempre está en ella
  const playedBy = p?.npc?.controlledByMaster ? masterId : p?.character?.ownerId;
  return !!playedBy && !presence.some((user) => user.id === playedBy);
}

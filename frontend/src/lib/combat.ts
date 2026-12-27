import { CombatParticipant } from './types';

/** Un participante es un personaje, un enemigo o un NPC: devuelve el que sea */
export function participantEntity(p?: CombatParticipant | null) {
  return p?.character ?? p?.enemy ?? p?.npc;
}

export function participantName(p?: CombatParticipant | null): string {
  return p?.character?.name ?? p?.enemy?.displayName ?? p?.npc?.name ?? '';
}

/** Quien lo lleva no está conectado: su jugador o, si es un NPC del máster, el máster */
export function isOffline(p: CombatParticipant | null | undefined, presence: { id: string }[], masterId?: string): boolean {
  if (presence.length === 0) return false; // aún no ha llegado la lista: quien la mira siempre está en ella
  const playedBy = p?.npc?.controlledByMaster ? masterId : p?.character?.ownerId;
  return !!playedBy && !presence.some((user) => user.id === playedBy);
}

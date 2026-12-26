import { CombatParticipant } from './types';

/** Un participante es un personaje, un enemigo o un NPC: devuelve el que sea */
export function participantEntity(p?: CombatParticipant | null) {
  return p?.character ?? p?.enemy ?? p?.npc;
}

export function participantName(p?: CombatParticipant | null): string {
  return p?.character?.name ?? p?.enemy?.displayName ?? p?.npc?.name ?? '';
}

/** Su jugador no está conectado: su turno pasará solo si no vuelve */
export function isOffline(p: CombatParticipant | null | undefined, presence: { id: string }[]): boolean {
  if (presence.length === 0) return false; // aún no ha llegado la lista: quien la mira siempre está en ella
  return !!p?.character?.ownerId && !presence.some((user) => user.id === p.character!.ownerId);
}

import { CombatParticipant } from './types';

/** Un participante es un personaje, un enemigo o un NPC: devuelve el que sea */
export function participantEntity(p?: CombatParticipant | null) {
  return p?.character ?? p?.enemy ?? p?.npc;
}

/** Un NPC no guarda estados alterados: no le sirve una habilidad que solo le ponga uno (igual que en el servidor) */
export function canAffectNpc(skill: any): boolean {
  return !!skill.damageSource || (skill.effects ?? []).some((e: any) => e.type !== 'status' || (e.on ?? 'target') !== 'target');
}

export function participantName(p?: CombatParticipant | null): string {
  return p?.character?.name ?? p?.enemy?.displayName ?? p?.npc?.name ?? '';
}

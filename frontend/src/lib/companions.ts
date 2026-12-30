import { NpcInstance } from './types';

/** Una entrada de backend/content/companions.json */
export interface Companion {
  id: string;
  name: string;
  description: string;
  portraitId: string;
  voiceId?: string;
}

/** Las aventuras están medidas para tres o más: quien juega a solas o en pareja va acompañado hasta ser tres */
export const FULL_PARTY = 3;

/** Vida, daño y puntería de un compañero de ese nivel, medidos con `npm run balance` */
export const companionStrength = (level: number) => ({
  maxHp: 14 + 13 * level,
  weaponDamage: `${1 + Math.floor(level / 5)}d8+${Math.floor(level / 2)}`,
  accuracy: Math.min(20, 3 + Math.ceil(level * 0.6)),
});

/** Quién falta por crear para ser tres, contando a los NPC que ya luchan con el grupo */
export function missingCompanions(companions: Companion[], players: number, npcs: NpcInstance[]): Companion[] {
  if (players === 0) return [];
  const free = companions.filter((c) => !npcs.some((npc) => npc.name === c.name));
  return free.slice(0, Math.max(0, FULL_PARTY - players - npcs.filter((npc) => npc.maxHp).length));
}

/** Los que se han quedado por debajo del nivel del grupo, con lo que hay que cambiarles. Un caído sigue caído */
export function outgrownCompanions(companions: Companion[], npcs: NpcInstance[], level: number): { id: string; changes: Partial<NpcInstance> }[] {
  const strength = companionStrength(level);
  return npcs
    .filter((npc) => npc.maxHp && npc.maxHp < strength.maxHp && companions.some((c) => c.name === npc.name))
    .map((npc) => ({ id: npc.id, changes: { ...strength, currentHp: npc.currentHp ? npc.currentHp + strength.maxHp - npc.maxHp! : 0 } }));
}

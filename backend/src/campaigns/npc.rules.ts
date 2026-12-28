/** npc.rules.ts — reglas puras de los NPC del máster (sin NestJS ni Prisma) */
import { BadRequestException } from '@nestjs/common';

interface NpcVitals {
  currentHp?: number | null;
  maxHp?: number | null;
}

/**
 * Vida y vida máxima con las que queda un NPC. Sin vida no combate y no tiene
 * máximo; si el máster no pone uno, vale la mayor vida que haya tenido.
 */
export function npcVitals(dto: NpcVitals, before: NpcVitals = {}): { currentHp: number | null; maxHp: number | null } {
  const currentHp = dto.currentHp === undefined ? (before.currentHp ?? null) : dto.currentHp;
  if (currentHp === null) return { currentHp: null, maxHp: null };
  const maxHp = dto.maxHp ?? Math.max(before.maxHp ?? 0, currentHp);
  if (currentHp > maxHp) throw new BadRequestException(`La vida (${currentHp}) no puede pasar de la máxima (${maxHp}).`);
  return { currentHp, maxHp: maxHp || null };
}

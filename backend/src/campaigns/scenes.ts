/**
 * scenes.ts — reglas puras de un grupo separado en dos escenas. Quien se va a
 * la otra lleva su nombre en `CampaignMember.scene`; los demás siguen en la
 * principal (`null`). Lo que se narra o se dice guarda a quién le llegó
 * (`recipientIds`), para que al reunirse cada uno conserve su historia.
 */
import { BadRequestException } from '@nestjs/common';

export interface SceneMember {
  userId: string;
  scene: string | null;
}

/** A quién habla el máster: a todos, a la escena principal o a la otra */
export type Audience = 'all' | 'main' | 'apart';

export const isSplit = (members: SceneMember[]) => members.some((m) => m.scene !== null);

/** Vacío = a todos */
export function audienceIds(members: SceneMember[], audience: unknown): string[] {
  if (audience !== 'main' && audience !== 'apart') return [];
  if (!isSplit(members)) throw new BadRequestException('El grupo ya vuelve a estar junto: elige a todos.');
  const ids = members.filter((m) => (m.scene === null) === (audience === 'main')).map((m) => m.userId);
  if (ids.length === 0) throw new BadRequestException('No hay nadie en esa escena.');
  return ids;
}

/** Si algo que el máster ha puesto en una escena le llega a ese jugador. Con el grupo junto, a todos */
export function isInAudience(members: SceneMember[], userId: string, audience: string | null): boolean {
  if (audience !== 'main' && audience !== 'apart') return true;
  const me = members.find((m) => m.userId === userId);
  return !me || !isSplit(members) || (me.scene === null) === (audience === 'main');
}

/** Con quién habla un jugador en el canal del grupo. Vacío = con todos */
export function companionIds(members: SceneMember[], userId: string): string[] {
  const me = members.find((m) => m.userId === userId);
  return me && isSplit(members) ? members.filter((m) => m.scene === me.scene).map((m) => m.userId) : [];
}

/** Con el grupo separado, los de las escenas en las que está alguno de esos jugadores. Vacío = todos */
export function sceneIdsOf(members: SceneMember[], userIds: string[]): string[] {
  const scenes = new Set(members.filter((m) => userIds.includes(m.userId)).map((m) => m.scene));
  const ids = members.filter((m) => scenes.has(m.scene)).map((m) => m.userId);
  return ids.length === members.length ? [] : ids;
}

/** Filtro de Prisma: lo que le llegó a un jugador. El máster lo ve todo */
export const receivedBy = (userId: string | null) => ({
  OR: [{ recipientIds: { isEmpty: true } }, ...(userId ? [{ recipientIds: { has: userId } }] : [])],
});

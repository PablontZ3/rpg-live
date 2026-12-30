import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma.service';
import type { ContentService } from '../content/content.service';
import { Ground } from './combat.terrain';

/** Todo lo que hace falta saber de un combatiente para resolver una acción */
export const COMBATANT = {
  character: { include: { statusEffects: true, inventory: true } },
  npc: { include: { statusEffects: true } },
  enemy: { include: { statusEffects: true } },
} satisfies Prisma.CombatParticipantInclude;
export type Combatant = Prisma.CombatParticipantGetPayload<{ include: typeof COMBATANT }>;

const FIELD = { participants: { include: COMBATANT, orderBy: { id: 'asc' } } } satisfies Prisma.CombatInclude;
export type Field = Prisma.CombatGetPayload<{ include: typeof FIELD }>;

/**
 * El combate entero de una sola lectura. Cada acción lo lee una vez y se lo pasa
 * a los servicios que la resuelven: leer a los combatientes de uno en uno son
 * cientos de consultas por turno, y el servidor publicado tiene muy poca CPU.
 */
export async function loadField(prisma: PrismaService, combatId: string): Promise<Field> {
  const field = await prisma.combat.findUnique({ where: { id: combatId }, include: FIELD });
  if (!field) throw new NotFoundException('Combate no encontrado.');
  return field;
}

export function findCombatant(field: Field, participantId: string): Combatant {
  const found = field.participants.find((p) => p.id === participantId);
  if (!found) throw new NotFoundException('Participante no encontrado en este combate.');
  return found;
}

const FLAT = new Ground(null, []);

/** El terreno del mapa. Con `mover`, como le afecta a él: hay enemigos a los que la lava o el agua no les hacen nada */
export function groundOf(content: ContentService, { terrain }: { terrain?: Prisma.JsonValue }, mover?: Pick<Combatant, 'enemy'>): Ground {
  if (!terrain) return FLAT;
  const ignores = mover?.enemy ? content.findById('enemies', mover.enemy.enemyId).ignoresTerrain : undefined;
  return new Ground(terrain as string[], content.findAll('terrain'), ignores);
}

/** Siempre en el mismo orden, el de lectura: de él salen los desempates de la IA y a quién alcanza antes un área */
export function inReadingOrder(field: Field): Combatant[] {
  return [...field.participants].sort((a, b) => (a.id < b.id ? -1 : 1));
}

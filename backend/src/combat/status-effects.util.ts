import type { Prisma } from '@prisma/client';
import { StatusApplication } from './combat.status';

/** A quién pertenece un estado: a un personaje, a un enemigo o a un NPC */
export type StatusOwner = { characterId: string } | { enemyInstanceId: string } | { npcInstanceId: string };

/**
 * Aplica un estado de content/status_effects.json. Si ya lo tenía, se renueva
 * (se queda la mayor duración y el mayor escudo) en vez de acumularse.
 *
 * Es una función suelta para poder usarla desde CharactersModule sin crear un
 * ciclo con CombatModule.
 */
export async function applyStatusEffect(
  prisma: Pick<Prisma.TransactionClient, 'statusEffectInstance'>,
  owner: StatusOwner,
  status: StatusApplication & { absorb?: number },
) {
  const absorb = status.absorb ?? 0;
  const existing = await prisma.statusEffectInstance.findFirst({ where: { ...owner, statusId: status.statusId } });
  if (!existing) {
    return prisma.statusEffectInstance.create({
      data: { ...owner, statusId: status.statusId, remainingTurns: status.duration, magnitude: absorb },
    });
  }
  return prisma.statusEffectInstance.update({
    where: { id: existing.id },
    data: {
      remainingTurns: Math.max(existing.remainingTurns, status.duration),
      magnitude: Math.max(existing.magnitude, absorb),
    },
  });
}

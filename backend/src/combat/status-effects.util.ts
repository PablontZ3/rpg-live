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

/** Los escudos (`absorb` en status_effects.json) se gastan antes que la vida; devuelve el daño que pasa */
export async function absorbWithShields(prisma: Pick<Prisma.TransactionClient, 'statusEffectInstance'>, owner: StatusOwner, damage: number): Promise<number> {
  if (damage <= 0) return 0;
  const shields = await prisma.statusEffectInstance.findMany({ where: { ...owner, magnitude: { gt: 0 } } });
  let remaining = damage;
  for (const shield of shields) {
    const absorbed = Math.min(shield.magnitude, remaining);
    if (absorbed <= 0) break;
    await prisma.statusEffectInstance.update({ where: { id: shield.id }, data: { magnitude: { decrement: absorbed } } });
    remaining -= absorbed;
  }
  return remaining;
}

/** Quien cae pierde sus estados: si lo reaniman, no vuelve con el veneno de antes */
export function clearStatusEffects(prisma: Pick<Prisma.TransactionClient, 'statusEffectInstance'>, owner: StatusOwner) {
  return prisma.statusEffectInstance.deleteMany({ where: owner });
}

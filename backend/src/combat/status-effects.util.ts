import type { Prisma } from '@prisma/client';
import { StatusApplication } from './combat.status';

/** A quién pertenece un estado: a un personaje, a un enemigo o a un NPC */
export type StatusOwner = { characterId: string } | { enemyInstanceId: string } | { npcInstanceId: string };

/** Lo que hace falta de la definición de un estado para aplicarlo */
export interface StatusRules {
  absorb?: number;
  /** Estado que protege de repetir este: se pone a la vez y dura `turns` turnos más */
  thenImmune?: { statusId: string; turns: number };
}

/**
 * Aplica un estado de content/status_effects.json. Si ya lo tenía, se renueva
 * (se queda la mayor duración y el mayor escudo) en vez de acumularse. Devuelve
 * false si no le afecta: los que quitan el turno (`thenImmune`) no se encadenan.
 *
 * Es una función suelta para poder usarla desde CharactersModule sin crear un
 * ciclo con CombatModule.
 */
export async function applyStatusEffect(
  prisma: Pick<Prisma.TransactionClient, 'statusEffectInstance'>,
  owner: StatusOwner,
  { statusId, duration }: StatusApplication,
  { absorb = 0, thenImmune }: StatusRules = {},
): Promise<boolean> {
  if (thenImmune) {
    const immune = await prisma.statusEffectInstance.findFirst({ where: { ...owner, statusId: thenImmune.statusId } });
    if (immune) return false;
    await prisma.statusEffectInstance.create({ data: { ...owner, statusId: thenImmune.statusId, remainingTurns: duration + thenImmune.turns } });
  }
  const existing = await prisma.statusEffectInstance.findFirst({ where: { ...owner, statusId } });
  if (!existing) {
    await prisma.statusEffectInstance.create({ data: { ...owner, statusId, remainingTurns: duration, magnitude: absorb } });
    return true;
  }
  await prisma.statusEffectInstance.update({
    where: { id: existing.id },
    data: {
      remainingTurns: Math.max(existing.remainingTurns, duration),
      magnitude: Math.max(existing.magnitude, absorb),
    },
  });
  return true;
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

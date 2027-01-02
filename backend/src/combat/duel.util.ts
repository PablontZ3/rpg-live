import type { Prisma } from '@prisma/client';
import type { PvpRules } from './combat.pvp';

/**
 * Un combate entre jugadores que no es a muerte no deja huella: cada uno vuelve a
 * la vida y el recurso con que entró. Devuelve a quién hay que pasarle luego
 * `clampVitals`: avisa a las pantallas y recorta si se ha quitado equipo.
 *
 * Es una función suelta para poder usarla también al borrar una campaña, sin
 * crear un ciclo con CombatModule.
 */
export async function restoreDuelists(tx: Pick<Prisma.TransactionClient, 'combat' | 'character'>, combat: Prisma.CombatWhereInput): Promise<string[]> {
  const duels = await tx.combat.findMany({
    where: combat,
    select: { pvp: true, participants: { where: { characterId: { not: null }, startHp: { not: null } }, select: { characterId: true, startHp: true, startMp: true } } },
  });
  const fighters = duels.filter(({ pvp }) => pvp && !(pvp as unknown as PvpRules).lethal).flatMap((duel) => duel.participants);
  for (const { characterId, startHp, startMp } of fighters) {
    await tx.character.update({ where: { id: characterId! }, data: { currentHp: startHp!, isAlive: true, currentMp: startMp ?? undefined } });
  }
  return fighters.map((f) => f.characterId!);
}

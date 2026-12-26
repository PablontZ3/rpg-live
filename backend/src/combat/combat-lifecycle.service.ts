import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { placeCombatants } from './combat.grid';
import { isPartySide } from './combat.sides';
import { rollInitiative, sortByInitiative, cumulativeXpForLevel } from './combat.formulas';

export interface StartCombatDto {
  campaignId: string;
  characterIds: string[];
  enemyInstanceIds: string[];
  initiativeModifiers?: Record<string, number>;
  initialPositions?: Record<string, { x: number; y: number }>; // id → posición
}

export type CombatOutcome = 'victory' | 'defeat' | null;

@Injectable()
export class CombatLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
  ) {}

  async startCombat(dto: StartCombatDto) {
    const characters = await this.prisma.character.findMany({ where: { id: { in: dto.characterIds } } });
    const enemies = await this.prisma.enemyInstance.findMany({ where: { id: { in: dto.enemyInstanceIds } } });
    const modifiers = dto.initiativeModifiers ?? {};
    const positions = dto.initialPositions ?? {};

    if (characters.length === 0 || enemies.length === 0) {
      throw new BadRequestException('Hace falta al menos un personaje y un enemigo.');
    }

    const combat = await this.prisma.combat.create({
      data: { campaignId: dto.campaignId, status: 'ACTIVE' },
    });

    // Si no hay posiciones manuales, asignar automáticamente
    const autoPositions = placeCombatants(characters.map((c) => c.id), enemies.map((e) => e.id), positions);

    const participantsData = [
      ...characters.map((c, idx) => {
        const pos = autoPositions[c.id];
        return {
          combatId: combat.id,
          characterId: c.id,
          initiative: rollInitiative(c.spd) + (modifiers[c.id] ?? 0),
          movementLeft: c.spd,
          posX: pos.x,
          posY: pos.y,
        };
      }),
      ...await Promise.all(
        enemies.map(async (e, idx) => {
          const template = this.content.findById('enemies', e.enemyId);
          const pos = autoPositions[e.id];
          return {
            combatId: combat.id,
            enemyId: e.id,
            initiative: rollInitiative(template.speed) + (modifiers[e.id] ?? 0),
            movementLeft: template.speed,
            posX: pos.x,
            posY: pos.y,
          };
        }),
      ),
    ];

    await this.prisma.combatParticipant.createMany({ data: participantsData });
    await this.prisma.campaign.update({ where: { id: dto.campaignId }, data: { status: 'COMBAT' } });

    return this.getCombatState(combat.id);
  }

  async getCombatState(combatId: string) {
    const combat = await this.prisma.combat.findUnique({
      where: { id: combatId },
      include: {
        participants: {
          include: {
            character: { include: { statusEffects: true } },
            enemy: { include: { statusEffects: true } },
            npc: true,
          },
          orderBy: { id: 'asc' }, // los empates de iniciativa deben ordenarse igual en cada lectura
        },
      },
    });
    if (!combat) throw new NotFoundException('Combate no encontrado.');

    const ordered = sortByInitiative(combat.participants);
    const participants = ordered.map((p) => ({
      ...p,
      /** Estados activos con su nombre, listos para mostrar */
      statuses: (p.character?.statusEffects ?? p.enemy?.statusEffects ?? []).map((s) => ({
        id: s.statusId,
        name: this.content.findById('status_effects', s.statusId).name as string,
        remainingTurns: s.remainingTurns,
      })),
    }));
    return { ...combat, participants };
  }

  async findActiveByCampaign(campaignId: string) {
    const combat = await this.prisma.combat.findFirst({
      where: { campaignId, status: 'ACTIVE' },
      orderBy: { createdAt: 'desc' },
    });
    if (!combat) return null;
    return this.getCombatState(combat.id);
  }

  async finishCombat(combatId: string) {
    const combat = await this.prisma.combat.update({
      where: { id: combatId },
      data: { status: 'FINISHED', finishedAt: new Date() },
    });
    await this.prisma.campaign.update({ where: { id: combat.campaignId }, data: { status: 'EXPLORATION' } });
    await this.cleanUp(this.prisma, combatId);
    return combat;
  }

  /** Al terminar un combate se van los estados alterados y las criaturas invocadas */
  private async cleanUp(db: Prisma.TransactionClient, combatId: string) {
    const participants = await db.combatParticipant.findMany({ where: { combatId } });
    const characterIds = participants.flatMap((p) => p.characterId ?? []);
    const enemyIds = participants.flatMap((p) => p.enemyId ?? []);
    await db.statusEffectInstance.deleteMany({
      where: { OR: [{ characterId: { in: characterIds } }, { enemyInstanceId: { in: enemyIds } }] },
    });

    const summoned = participants.filter((p) => p.isSummon);
    await db.combatParticipant.deleteMany({ where: { id: { in: summoned.map((p) => p.id) } } });
    await db.enemyInstance.deleteMany({ where: { id: { in: summoned.flatMap((p) => p.enemyId ?? []) } } });
  }

  /**
   * Comprueba si el combate ha terminado (victoria o derrota) y lo cierra
   * automáticamente, repartiendo XP en caso de victoria.
   *
   * Usa transaction para prevenir race conditions cuando múltiples enemigos
   * actúan simultáneamente.
   */
  async checkAndFinishCombat(combatId: string): Promise<CombatOutcome> {
    // Usar transaction para garantizar atomicidad
    return await this.prisma.$transaction(async (tx) => {
      // Leer estado del combate con lock
      const combat = await tx.combat.findUnique({
        where: { id: combatId },
        include: { participants: { include: { character: true, enemy: true, npc: true } } },
      });

      if (!combat || combat.status !== 'ACTIVE') return null;

      const characterParticipants = combat.participants.filter((p) => p.character);
      const nonPlayerParticipants = combat.participants.filter((p) => !isPartySide(p));

      const allCharactersDown = characterParticipants.length > 0 && characterParticipants.every((p) => (p.character?.currentHp ?? 0) <= 0);
      const allEnemiesDown = nonPlayerParticipants.length > 0 && nonPlayerParticipants.every((p) => (p.enemy?.currentHp ?? 0) <= 0);

      if (allCharactersDown) {
        // Marcar combate como terminado dentro de la transaction
        await tx.combat.update({
          where: { id: combatId },
          data: { status: 'FINISHED' },
        });
        await tx.campaign.update({
          where: { id: combat.campaignId },
          data: { status: 'EXPLORATION' },
        });
        await this.cleanUp(tx, combatId);
        return 'defeat';
      }

      if (allEnemiesDown) {
        // Marcar combate como terminado dentro de la transaction
        await tx.combat.update({
          where: { id: combatId },
          data: { status: 'FINISHED' },
        });
        await tx.campaign.update({
          where: { id: combat.campaignId },
          data: { status: 'EXPLORATION' },
        });

        // Otorgar XP dentro de la transaction
        const characterIds = combat.participants.filter((p) => p.character).map((p) => p.character!.id);
        if (characterIds.length > 0) {
          const totalXp = combat.participants
            .filter((p) => p.enemy && !p.isSummon)
            .reduce((sum, p) => sum + (this.content.findById('enemies', p.enemy!.enemyId).xpReward ?? 0), 0);

          if (totalXp > 0) {
            const share = Math.max(1, Math.round(totalXp / characterIds.length));
            for (const characterId of characterIds) {
              const character = await tx.character.findUnique({ where: { id: characterId } });
              if (character) {
                const newXp = character.experience + share;
                const classData = this.content.findById('classes', character.classId);
                let newLevel = character.level;

                // Calcular nivel mientras haya XP suficiente
                while (newXp >= cumulativeXpForLevel(newLevel + 1) && newLevel < 20) {
                  newLevel++;
                }

                // Calcular puntos de habilidad ganados (1 cada 2 niveles)
                const newSkillPoints = character.skillPoints + Math.floor(newLevel / 2) - Math.floor(character.level / 2);

                await tx.character.update({
                  where: { id: characterId },
                  data: { experience: newXp, level: newLevel, skillPoints: newSkillPoints },
                });
              }
            }
          }
        }

        await this.cleanUp(tx, combatId);
        return 'victory';
      }

      return null;
    });
  }

}

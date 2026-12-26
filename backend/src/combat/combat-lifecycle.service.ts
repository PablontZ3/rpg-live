import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { placeCombatants } from './combat.grid';
import { NPC_STATS, combatOutcome } from './combat.sides';
import { rollInitiative, sortByInitiative, cumulativeXpForLevel } from './combat.formulas';

export interface StartCombatDto {
  campaignId: string;
  characterIds: string[];
  enemyInstanceIds: string[];
  npcIds?: string[];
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
    const npcs = await this.prisma.npcInstance.findMany({
      where: { id: { in: dto.npcIds ?? [] }, campaignId: dto.campaignId, currentHp: { gt: 0 } },
    });
    const modifiers = dto.initiativeModifiers ?? {};
    const positions = dto.initialPositions ?? {};

    if (characters.length === 0 || enemies.length === 0) {
      throw new BadRequestException('Hace falta al menos un personaje y un enemigo.');
    }

    const combat = await this.prisma.combat.create({
      data: { campaignId: dto.campaignId, status: 'ACTIVE' },
    });

    // Si no hay posiciones manuales, asignar automáticamente
    const autoPositions = placeCombatants([...characters, ...npcs].map((ally) => ally.id), enemies.map((e) => e.id), positions);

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
      ...npcs.map((npc) => ({
        combatId: combat.id,
        npcId: npc.id,
        initiative: rollInitiative(NPC_STATS.spd) + (modifiers[npc.id] ?? 0),
        movementLeft: NPC_STATS.spd,
        posX: autoPositions[npc.id].x,
        posY: autoPositions[npc.id].y,
        maxHp: npc.currentHp, // un NPC no tiene vida máxima propia: su tope es la vida con la que entra
      })),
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
          include: { character: true, enemy: true, npc: true },
          orderBy: { id: 'asc' }, // los empates de iniciativa deben ordenarse igual en cada lectura
        },
      },
    });
    if (!combat) throw new NotFoundException('Combate no encontrado.');

    const ordered = sortByInitiative(combat.participants);
    return { ...combat, participants: ordered };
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
    return combat;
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

      const outcome = combatOutcome(combat.participants);

      if (outcome === 'defeat') {
        // Marcar combate como terminado dentro de la transaction
        await tx.combat.update({
          where: { id: combatId },
          data: { status: 'FINISHED' },
        });
        await tx.campaign.update({
          where: { id: combat.campaignId },
          data: { status: 'EXPLORATION' },
        });
        return 'defeat';
      }

      if (outcome === 'victory') {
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
            .filter((p) => p.enemy)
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

        return 'victory';
      }

      return null;
    });
  }

}

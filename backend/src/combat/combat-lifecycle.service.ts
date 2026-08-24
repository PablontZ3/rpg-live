import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { CharactersService } from '../characters/characters.service';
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
    private readonly characters: CharactersService,
  ) {}

  async startCombat(dto: StartCombatDto) {
    const characters = await this.prisma.character.findMany({ where: { id: { in: dto.characterIds } } });
    const enemies = await this.prisma.enemyInstance.findMany({ where: { id: { in: dto.enemyInstanceIds } } });
    const modifiers = dto.initiativeModifiers ?? {};
    const positions = dto.initialPositions ?? {};

    const combat = await this.prisma.combat.create({
      data: { campaignId: dto.campaignId, status: 'ACTIVE' },
    });

    // Si no hay posiciones manuales, asignar automáticamente
    const autoPositions = this.generateAutoPositions(
      characters.map(c => c.id),
      enemies.map(e => e.id),
      positions
    );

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

  /**
   * Genera posiciones iniciales para todos los participantes.
   * Usa posiciones manuales si están disponibles, caso contrario asigna automáticamente:
   * - Jugadores: columna izquierda (x=0-2)
   * - Enemigos: columna derecha (x=7-9)
   */
  private generateAutoPositions(
    characterIds: string[],
    enemyIds: string[],
    manualPositions: Record<string, { x: number; y: number }>
  ): Record<string, { x: number; y: number }> {
    const result: Record<string, { x: number; y: number }> = {};
    const mapWidth = 10;
    const mapHeight = 10;

    // Aplicar posiciones manuales primero
    Object.entries(manualPositions).forEach(([id, pos]) => {
      result[id] = pos;
    });

    // Auto-asignar jugadores faltantes (columna izquierda)
    let charY = 0;
    characterIds.forEach((id) => {
      if (!result[id]) {
        result[id] = { x: Math.floor(Math.random() * 3), y: charY % mapHeight };
        charY++;
      }
    });

    // Auto-asignar enemigos faltantes (columna derecha)
    let enemyY = 0;
    enemyIds.forEach((id) => {
      if (!result[id]) {
        result[id] = { x: 7 + Math.floor(Math.random() * 3), y: enemyY % mapHeight };
        enemyY++;
      }
    });

    return result;
  }

  async getCombatState(combatId: string) {
    const combat = await this.prisma.combat.findUnique({
      where: { id: combatId },
      include: {
        participants: {
          include: { character: true, enemy: true, npc: true },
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

      const characterParticipants = combat.participants.filter((p) => p.character);
      const nonPlayerParticipants = combat.participants.filter((p) => p.enemy || p.npc);

      const allCharactersDown = characterParticipants.length > 0 && characterParticipants.every((p) => (p.character?.currentHp ?? 0) <= 0);
      const allEnemiesDown = nonPlayerParticipants.length > 0 && nonPlayerParticipants.every((p) => (p.enemy?.currentHp ?? p.npc?.currentHp ?? 0) <= 0);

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

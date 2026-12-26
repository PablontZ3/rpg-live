import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { CharactersService } from '../characters/characters.service';
import { placeCombatants } from './combat.grid';
import { rollInitiative, sortByInitiative } from './combat.formulas';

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
    const { outcome, rewards } = await this.closeIfDecided(combatId);
    // Mismo camino que la XP del máster: da puntos de atributo y de habilidad
    for (const { characterId, xp } of rewards) await this.characters.dmAdjustXp(characterId, xp);
    return outcome;
  }

  /** Cierra el combate si un bando ha caído y calcula la XP de cada personaje */
  private closeIfDecided(combatId: string): Promise<{ outcome: CombatOutcome; rewards: { characterId: string; xp: number }[] }> {
    const undecided = { outcome: null, rewards: [] };
    // Usar transaction para garantizar atomicidad
    return this.prisma.$transaction(async (tx) => {
      const combat = await tx.combat.findUnique({
        where: { id: combatId },
        include: { participants: { include: { character: true, enemy: true, npc: true } } },
      });

      if (!combat || combat.status !== 'ACTIVE') return undecided;

      const characterParticipants = combat.participants.filter((p) => p.character);
      const nonPlayerParticipants = combat.participants.filter((p) => p.enemy || p.npc);

      const allCharactersDown = characterParticipants.length > 0 && characterParticipants.every((p) => (p.character?.currentHp ?? 0) <= 0);
      const allEnemiesDown = nonPlayerParticipants.length > 0 && nonPlayerParticipants.every((p) => (p.enemy?.currentHp ?? p.npc?.currentHp ?? 0) <= 0);
      if (!allCharactersDown && !allEnemiesDown) return undecided;

      // Condicional en la propia escritura: si dos acciones acaban el combate a la vez, solo una reparte XP
      const { count } = await tx.combat.updateMany({
        where: { id: combatId, status: 'ACTIVE' },
        data: { status: 'FINISHED', finishedAt: new Date() },
      });
      if (count === 0) return undecided;
      await tx.campaign.update({
        where: { id: combat.campaignId },
        data: { status: 'EXPLORATION' },
      });
      if (allCharactersDown) return { outcome: 'defeat' as const, rewards: [] };

      const totalXp = combat.participants
        .filter((p) => p.enemy)
        .reduce((sum, p) => sum + (this.content.findById('enemies', p.enemy!.enemyId).xpReward ?? 0), 0);
      const share = totalXp > 0 ? Math.max(1, Math.round(totalXp / characterParticipants.length)) : 0;
      const rewards = share > 0 ? characterParticipants.map((p) => ({ characterId: p.character!.id, xp: share })) : [];
      return { outcome: 'victory' as const, rewards };
    });
  }
}

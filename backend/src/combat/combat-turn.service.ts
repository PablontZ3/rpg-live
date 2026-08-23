import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CombatLifecycleService } from './combat-lifecycle.service';
import { StatusEffectsService, StatusEffectTick } from './status-effects.service';
import { EnemyAiService, EnemyTurnSummary } from './enemy-ai.service';

@Injectable()
export class CombatTurnService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycle: CombatLifecycleService,
    private readonly statusEffects: StatusEffectsService,
    private readonly enemyAi: EnemyAiService,
  ) {}

  /**
   * Avanza el turno y procesa turnos de enemigo en cadena hasta que le toque a un jugador.
   * Devuelve el estado de combate actualizado con logs de acciones de enemigos y estados alterados.
   */
  async endTurn(combatId: string) {
    let combat = await this.advanceTurnPointer(combatId);

    const turnLog: EnemyTurnSummary[] = [];
    const statusLog: StatusEffectTick[] = [];

    let safety = combat.participants.length * 2;
    while (safety-- > 0) {
      const current = combat.participants[combat.turnIndex];
      const stillActive = await this.prisma.combat.findUnique({ where: { id: combatId }, select: { status: true } });
      if (!current?.enemy || stillActive?.status !== 'ACTIVE') break;

      const statusResult = await this.statusEffects.processTurnStart(undefined, current.enemy.id);
      statusLog.push(...statusResult.ticks);

      if (!statusResult.skipTurn && current.enemy.currentHp > 0) {
        const summary = await this.enemyAi.resolveEnemyTurn(combatId, current.id);
        if (summary) turnLog.push(summary);
      }

      combat = await this.advanceTurnPointer(combatId);
    }

    const currentParticipant = combat.participants[combat.turnIndex];
    if (currentParticipant?.character) {
      const charStatusResult = await this.statusEffects.processTurnStart(currentParticipant.character.id, undefined);
      statusLog.push(...charStatusResult.ticks);

      if (charStatusResult.skipTurn) {
        await this.prisma.combatParticipant.update({
          where: { id: currentParticipant.id },
          data: { usedMainAction: true },
        });
      }
    }

    return { ...combat, turnLog, statusLog };
  }

  private async advanceTurnPointer(combatId: string) {
    const combat = await this.lifecycle.getCombatState(combatId);
    const nextIndex = (combat.turnIndex + 1) % combat.participants.length;
    const nextRound = nextIndex === 0 ? combat.round + 1 : combat.round;

    await this.prisma.combat.update({
      where: { id: combatId },
      data: { turnIndex: nextIndex, round: nextRound },
    });

    if (nextIndex === 0) {
      await this.prisma.combatParticipant.updateMany({
        where: { combatId },
        data: { usedMainAction: false, usedSecondaryAction: false },
      });

      const participants = await this.prisma.combatParticipant.findMany({
        where: { combatId },
        include: { character: true, enemy: true },
      });
      for (const p of participants) {
        if (p.character) {
          await this.prisma.combatParticipant.update({
            where: { id: p.id },
            data: { movementLeft: p.character.spd },
          });
        } else if (p.enemy) {
          const template = await this.prisma.enemyInstance.findUnique({ where: { id: p.enemyId! } });
          if (template) {
            const enemyData = await this.prisma.enemyInstance.findUnique({ where: { id: template.id } });
            const speed = enemyData?.enemyId ? (await this.prisma.enemyInstance.findUnique({ where: { id: enemyData.id } }))?.enemyId : undefined;
            if (speed) {
              await this.prisma.combatParticipant.update({
                where: { id: p.id },
                data: { movementLeft: 5 },
              });
            }
          }
        }
      }
    }

    return this.lifecycle.getCombatState(combatId);
  }
}

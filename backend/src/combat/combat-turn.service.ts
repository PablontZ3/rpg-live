import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CombatLifecycleService, CombatOutcome } from './combat-lifecycle.service';
import { StatusEffectsService, StatusEffectTick } from './status-effects.service';
import { EnemyAiService, EnemyTurnSummary } from './enemy-ai.service';
import { NPC_STATS } from './combat.sides';
import { ContentService } from '../content/content.service';

@Injectable()
export class CombatTurnService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycle: CombatLifecycleService,
    private readonly statusEffects: StatusEffectsService,
    private readonly enemyAi: EnemyAiService,
    private readonly content: ContentService,
  ) {}

  /** Termina el turno actual y juega los de los enemigos hasta que le toque a un jugador */
  async endTurn(combatId: string) {
    const combat = await this.lifecycle.getCombatState(combatId);
    if (combat.status === 'ACTIVE') await this.advanceTurnPointer(combatId);
    return this.playUntilCharacterTurn(combatId);
  }

  /**
   * Resuelve turnos desde el actual (incluido) hasta que le toque a un
   * personaje en pie, o a un NPC que lleva el máster, o termine el combate. Se usa al terminar un turno y al
   * empezar el combate, porque puede ganar la iniciativa un enemigo.
   */
  async playUntilCharacterTurn(combatId: string) {
    const turnLog: EnemyTurnSummary[] = [];
    const statusLog: StatusEffectTick[] = [];
    let combatEnded: CombatOutcome = null;

    let combat = await this.lifecycle.getCombatState(combatId);
    let safety = combat.participants.length * 2;
    while (combat.status === 'ACTIVE' && safety-- > 0) {
      const current = combat.participants[combat.turnIndex];

      if (current?.character && current.character.currentHp > 0) {
        const status = await this.statusEffects.processTurnStart(current.character.id, undefined);
        statusLog.push(...status.ticks);
        if (status.skipTurn) {
          await this.prisma.combatParticipant.update({ where: { id: current.id }, data: { usedMainAction: true } });
        }
        if (status.hpAfter > 0) break;
      } else if (current?.enemy && current.enemy.currentHp > 0) {
        const status = await this.statusEffects.processTurnStart(undefined, current.enemy.id);
        statusLog.push(...status.ticks);
        if (!status.skipTurn && status.hpAfter > 0) {
          const summary = await this.enemyAi.resolveEnemyTurn(combatId, current.id);
          if (summary) {
            turnLog.push(summary);
            combatEnded = summary.combatEnded ?? combatEnded;
          }
        }
      }

      if (current?.npc && (current.npc.currentHp ?? 0) > 0) {
        if (current.npc.controlledByMaster) break;
        const summary = await this.enemyAi.resolveNpcTurn(combatId, current.id);
        if (summary) {
          turnLog.push(summary);
          combatEnded = summary.combatEnded ?? combatEnded;
        }
      }

      // Un estado alterado también puede derribar al último de un bando
      combatEnded = combatEnded ?? (await this.lifecycle.checkAndFinishCombat(combatId));
      if (combatEnded) break;
      combat = await this.advanceTurnPointer(combatId);
    }

    return { ...(await this.lifecycle.getCombatState(combatId)), turnLog, statusLog, combatEnded };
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
      for (const p of combat.participants) {
        const speed = p.character?.spd ?? (p.enemy ? this.content.findById('enemies', p.enemy.enemyId).speed : NPC_STATS.spd);
        await this.prisma.combatParticipant.update({
          where: { id: p.id },
          data: { usedMainAction: false, usedSecondaryAction: false, movementLeft: speed },
        });
      }
    }

    return this.lifecycle.getCombatState(combatId);
  }
}

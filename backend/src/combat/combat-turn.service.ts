import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CombatLifecycleService, CombatOutcome } from './combat-lifecycle.service';
import { StatusEffectsService, StatusEffectTick } from './status-effects.service';
import { EnemyAiService, EnemyTurnSummary } from './enemy-ai.service';
import { NPC_STATS } from './combat.sides';
import { ContentService } from '../content/content.service';
import { combineStatuses, turnMovement } from './combat.status';

type CombatParticipantState = Awaited<ReturnType<CombatLifecycleService['getCombatState']>>['participants'][number];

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

      if (current) await this.startTurn(current);
      if (current?.character && current.character.currentHp > 0) {
        const status = await this.statusEffects.processTurnStart(current.character.id, undefined);
        statusLog.push(...status.ticks.map((t) => ({ ...t, targetName: current.character!.name })));
        if (status.skipTurn) {
          await this.prisma.combatParticipant.update({ where: { id: current.id }, data: { usedMainAction: true } });
        }
        if (status.hpAfter > 0) break;
      } else if (current?.enemy && current.enemy.currentHp > 0) {
        const status = await this.statusEffects.processTurnStart(undefined, current.enemy.id);
        statusLog.push(...status.ticks.map((t) => ({ ...t, targetName: current.enemy!.displayName ?? undefined })));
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
    const ending = combat.participants[combat.turnIndex];
    if (ending) await this.finishTurn(ending);

    const nextIndex = (combat.turnIndex + 1) % combat.participants.length;
    const nextRound = nextIndex === 0 ? combat.round + 1 : combat.round;

    await this.prisma.combat.update({
      where: { id: combatId },
      data: { turnIndex: nextIndex, round: nextRound },
    });

    return this.lifecycle.getCombatState(combatId);
  }

  /** Repone las acciones y el movimiento, contando los estados que aceleran o frenan */
  private async startTurn(p: CombatParticipantState) {
    const statuses = p.character?.statusEffects ?? p.enemy?.statusEffects ?? [];
    const traits = combineStatuses(statuses.map((s) => this.content.findById('status_effects', s.statusId)));
    const speed = p.character?.spd ?? (p.enemy ? this.content.findById('enemies', p.enemy.enemyId).speed : NPC_STATS.spd);
    await this.prisma.combatParticipant.update({
      where: { id: p.id },
      data: { usedMainAction: false, usedSecondaryAction: false, movementLeft: turnMovement(speed, traits) },
    });
  }

  /** Caducan los estados agotados y se va la criatura invocada que ha cumplido su tiempo */
  private async finishTurn(p: CombatParticipantState) {
    if (p.characterId) await this.statusEffects.expire({ characterId: p.characterId });
    if (p.enemyId) await this.statusEffects.expire({ enemyInstanceId: p.enemyId });

    if (p.summonTurnsLeft === null || !p.enemyId) return;
    const left = p.summonTurnsLeft - 1;
    await this.prisma.combatParticipant.update({
      where: { id: p.id },
      data: left > 0 ? { summonTurnsLeft: left } : { summonTurnsLeft: 0, posX: null, posY: null },
    });
    if (left <= 0) await this.prisma.enemyInstance.update({ where: { id: p.enemyId }, data: { currentHp: 0, isAlive: false } });
  }
}

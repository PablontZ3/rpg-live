import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CombatLifecycleService, CombatOutcome } from './combat-lifecycle.service';
import { StatusEffectsService, StatusEffectTick } from './status-effects.service';
import { EnemyAiService, EnemyTurnSummary } from './enemy-ai.service';
import { NPC_STATS, participantHp } from './combat.sides';
import { StatusOwner } from './status-effects.util';
import { CharactersService } from '../characters/characters.service';
import { ContentService } from '../content/content.service';
import { RoomService } from '../realtime/room.service';
import { combineStatuses, turnMovement } from './combat.status';

type CombatState = Awaited<ReturnType<CombatLifecycleService['getCombatState']>>;
type CombatParticipantState = CombatState['participants'][number];

@Injectable()
export class CombatTurnService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycle: CombatLifecycleService,
    private readonly statusEffects: StatusEffectsService,
    private readonly enemyAi: EnemyAiService,
    private readonly content: ContentService,
    private readonly characters: CharactersService,
    private readonly rooms: RoomService,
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
    const nextOrder = () => turnLog.length + statusLog.length;
    let combatEnded: CombatOutcome = null;

    let combat = await this.lifecycle.getCombatState(combatId);
    // Sobra para varias rondas de aturdidos y ausentes; solo evita un bucle infinito
    let safety = combat.participants.length * 20;
    while (combat.status === 'ACTIVE' && safety-- > 0) {
      const current = combat.participants[combat.turnIndex];

      if (current) await this.startTurn(current);
      if (current && participantHp(current) > 0) {
        const playedByAi = !!current.enemy || current.npc?.controlledByMaster === false;
        const status = await this.statusEffects.processTurnStart(this.ownerOf(current), await this.vitalsOf(current), playedByAi);
        const targetName = current.character?.name ?? current.enemy?.displayName ?? current.npc?.name;
        for (const tick of status.ticks) statusLog.push({ ...tick, targetName, order: nextOrder() });

        if (!playedByAi) {
          if (status.blocksMainAction) {
            await this.prisma.combatParticipant.update({ where: { id: current.id }, data: { usedMainAction: true } });
          }
          if (status.hpAfter > 0 && !status.skipTurn) {
            if (!(await this.shouldSkipAbsent(combat, current))) break;
            statusLog.push({ ...this.absentNotice(targetName!), order: nextOrder() });
          }
        } else if (!status.skipTurn && status.hpAfter > 0) {
          const summary = current.enemy
            ? await this.enemyAi.resolveEnemyTurn(combatId, current.id)
            : await this.enemyAi.resolveNpcTurn(combatId, current.id);
          if (summary) {
            turnLog.push({ ...summary, order: nextOrder() });
            combatEnded = summary.combatEnded ?? combatEnded;
          }
        }
      }

      // Un estado alterado también puede derribar al último de un bando
      combatEnded = combatEnded ?? (await this.lifecycle.checkAndFinishCombat(combatId));
      if (combatEnded) break;
      combat = await this.advanceTurnPointer(combatId);
    }

    return { ...(await this.lifecycle.getCombatState(combatId)), turnLog, statusLog, combatEnded };
  }

  /**
   * Pasa el turno de quien ya no puede jugarlo: ha caído en su propio turno, o
   * se ha ido y hay otro jugador esperando. Devuelve null si no hacía falta.
   */
  async passBlockedTurn(combatId: string) {
    const combat = await this.lifecycle.getCombatState(combatId);
    const current = combat.participants[combat.turnIndex];
    if (combat.status !== 'ACTIVE' || !current) return null;
    if (participantHp(current) <= 0) return this.endTurn(combatId);
    if (!(await this.shouldSkipAbsent(combat, current))) return null;

    const state = await this.endTurn(combatId);
    return { ...state, statusLog: [{ ...this.absentNotice(current.character!.name), order: -1 }, ...state.statusLog] };
  }

  /** Un ausente no bloquea a los demás; pero si no queda nadie más en pie y conectado, se le espera */
  private async shouldSkipAbsent(combat: CombatState, current: CombatParticipantState): Promise<boolean> {
    if (!current.character) return false;
    const { code } = await this.prisma.campaign.findUniqueOrThrow({ where: { id: combat.campaignId }, select: { code: true } });
    const isHere = (p: CombatParticipantState) => !!p.character && this.rooms.isPresent(code, p.character.ownerId);
    return !isHere(current) && combat.participants.some((p) => p.id !== current.id && participantHp(p) > 0 && isHere(p));
  }

  private absentNotice(name: string): StatusEffectTick {
    return { type: 'notice', text: `${name} no está conectado: pasa su turno.`, effectName: '', hpBefore: 0, hpAfter: 0 };
  }

  private ownerOf(p: CombatParticipantState): StatusOwner {
    if (p.characterId) return { characterId: p.characterId };
    return p.npcId ? { npcInstanceId: p.npcId } : { enemyInstanceId: p.enemyId! };
  }

  private async vitalsOf(p: CombatParticipantState): Promise<{ hp: number; maxHp: number; regeneration?: number }> {
    const hp = participantHp(p);
    if (p.characterId) {
      const { regeneration } = await this.characters.getEquippedEffects(p.characterId);
      return { hp, maxHp: await this.characters.getMaxHp(p.characterId), regeneration };
    }
    return { hp, maxHp: p.enemy ? this.content.findById('enemies', p.enemy.enemyId).hp : (p.maxHp ?? hp) };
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
    const statuses = p.character?.statusEffects ?? p.enemy?.statusEffects ?? p.npc?.statusEffects ?? [];
    const traits = combineStatuses(statuses.map((s) => this.content.findById('status_effects', s.statusId)));
    const speed = p.character
      ? (await this.characters.getEffectiveStats(p.character.id)).spd // con el equipo puesto
      : p.enemy
        ? this.content.findById('enemies', p.enemy.enemyId).speed
        : NPC_STATS.spd;
    await this.prisma.combatParticipant.update({
      where: { id: p.id },
      data: { usedMainAction: false, usedSecondaryAction: false, movementLeft: turnMovement(speed, traits) },
    });
  }

  /** Caducan los estados agotados y se va la criatura invocada que ha cumplido su tiempo */
  private async finishTurn(p: CombatParticipantState) {
    await this.statusEffects.expire(this.ownerOf(p));

    if (p.summonTurnsLeft === null || !p.enemyId) return;
    const left = p.summonTurnsLeft - 1;
    await this.prisma.combatParticipant.update({
      where: { id: p.id },
      data: left > 0 ? { summonTurnsLeft: left } : { summonTurnsLeft: 0, posX: null, posY: null },
    });
    if (left <= 0) await this.prisma.enemyInstance.update({ where: { id: p.enemyId }, data: { currentHp: 0, isAlive: false } });
  }
}

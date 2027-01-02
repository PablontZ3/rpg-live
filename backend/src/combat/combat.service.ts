import { HttpException, Injectable, Logger } from '@nestjs/common';
import { CombatLifecycleService, CombatState, Reinforcements, WayOut } from './combat-lifecycle.service';
import { CombatAttackService } from './combat-attack.service';
import { CombatMovementService } from './combat-movement.service';
import { CombatLogService } from './combat-log.service';
import { CombatLogEvent } from './combat.log';
import { CombatTurnService } from './combat-turn.service';
import { CombatObjectivesService } from './combat-objectives.service';
import { ObjectiveSetup } from './combat.objectives';
import { StartCombatDto, UseSkillDto, MoveDto, BasicAttackDto, GuardDto } from './dto/combat-events.dto';

/**
 * CombatService (fachada)
 * ---------------------------------------------------------------------------
 * Mantiene exactamente los mismos métodos públicos que usaban combat.gateway.ts
 * y combat.controller.ts, delegando a los servicios especializados. No cambia
 * la interfaz pública — solo reorganiza la implementación internamente.
 */
@Injectable()
export class CombatService {
  private readonly logger = new Logger(CombatService.name);

  constructor(
    private readonly lifecycle: CombatLifecycleService,
    private readonly attack: CombatAttackService,
    private readonly movement: CombatMovementService,
    private readonly turn: CombatTurnService,
    private readonly log: CombatLogService,
    private readonly objectives: CombatObjectivesService,
  ) {}

  /** Lo que las reglas no permiten («No llegas junto a…») ya se le dice al jugador: en el registro taparía los fallos de verdad */
  private logFailure(what: string, error: any) {
    if (error instanceof HttpException && error.getStatus() < 500) this.logger.debug(`${what}: ${error.message}`);
    else this.logger.error(`${what}: ${error.message}`, error.stack);
  }

  async startCombat(dto: StartCombatDto) {
    try {
      this.logger.log(`Iniciando combate para campaña ${dto.campaignId} con ${dto.characterIds.length} personajes y ${dto.enemyInstanceIds.length} enemigos`);
      const { id } = await this.lifecycle.startCombat(dto);
      const result = await this.turn.playUntilCharacterTurn(id);
      this.logger.log(`Combate ${result.id} iniciado exitosamente`);
      return result;
    } catch (error) {
      this.logFailure(`Error al iniciar combate para campaña ${dto.campaignId}`, error);
      throw error;
    }
  }

  async getCombatState(combatId: string) {
    try {
      return await this.lifecycle.getCombatState(combatId);
    } catch (error) {
      this.logFailure(`Error al obtener estado de combate ${combatId}`, error);
      throw error;
    }
  }

  currentTurn(combatId: string) {
    return this.lifecycle.currentTurn(combatId);
  }

  async findActiveByCampaign(campaignId: string) {
    try {
      return await this.lifecycle.findActiveByCampaign(campaignId);
    } catch (error) {
      this.logFailure(`Error al buscar combate activo para campaña ${campaignId}`, error);
      throw error;
    }
  }

  reinforce(combatId: string, arrivals: Reinforcements) {
    return this.lifecycle.reinforce(combatId, arrivals);
  }

  relocate(combatId: string, participantId: string, toX: number, toY: number) {
    return this.movement.relocate(combatId, participantId, toX, toY);
  }

  setTerrain(combatId: string, rows: unknown, event: unknown) {
    return this.movement.setTerrain(combatId, rows, event);
  }

  enemyLeaves(participantId: string, how: WayOut) {
    return this.lifecycle.enemyLeaves(participantId, how);
  }

  retreat(participantId: string) {
    return this.lifecycle.retreat(participantId);
  }

  assertCanRetreat(combatId: string, participantId: string) {
    return this.objectives.assertCanRetreat(combatId, participantId);
  }

  setCountdown(combatId: string, event: unknown, rounds: unknown) {
    return this.objectives.setCountdown(combatId, event, rounds);
  }

  clearCountdown(combatId: string) {
    return this.objectives.clearCountdown(combatId);
  }

  addObjective(combatId: string, setup: ObjectiveSetup & { name?: unknown }) {
    return this.objectives.add(combatId, setup);
  }

  removeObjective(combatId: string, objectiveId: unknown) {
    return this.objectives.remove(combatId, objectiveId);
  }

  attemptObjective(combatId: string, actorParticipantId: string, objectiveId: unknown) {
    return this.objectives.attempt(combatId, actorParticipantId, objectiveId);
  }

  cheer(combatId: string, actorParticipantId: string, targetParticipantId: string) {
    return this.objectives.cheer(combatId, actorParticipantId, targetParticipantId);
  }

  passBlockedTurn(combatId: string, state?: CombatState) {
    return this.turn.passBlockedTurn(combatId, state);
  }

  recordLog(combatId: string, event: CombatLogEvent) {
    return this.log.record(combatId, event);
  }

  latestLog(campaignId: string) {
    return this.log.latest(campaignId);
  }

  combatResult(combatId: string) {
    return this.log.result(combatId);
  }

  checkAndFinishCombat(combatId: string) {
    return this.lifecycle.checkAndFinishCombat(combatId);
  }

  async finishCombat(combatId: string, reason?: string) {
    try {
      this.logger.log(`Finalizando combate ${combatId}`);
      const result = await this.lifecycle.finishCombat(combatId, reason);
      this.logger.log(`Combate ${combatId} finalizado`);
      return result;
    } catch (error) {
      this.logFailure(`Error al finalizar combate ${combatId}`, error);
      throw error;
    }
  }

  async useSkill(dto: UseSkillDto) {
    try {
      this.logger.debug(`Usando habilidad ${dto.skillId} en combate ${dto.combatId}`);
      return await this.attack.useSkill(dto);
    } catch (error) {
      this.logFailure(`Error al usar habilidad ${dto.skillId}`, error);
      throw error;
    }
  }

  async basicAttack(dto: BasicAttackDto) {
    try {
      this.logger.debug(`Ataque básico en combate ${dto.combatId}`);
      return await this.attack.basicAttack(dto);
    } catch (error) {
      this.logFailure(`Error en ataque básico`, error);
      throw error;
    }
  }

  async dmAdjustHp(participantId: string, delta: number) {
    try {
      this.logger.debug(`DM ajustando HP del participante ${participantId} en ${delta}`);
      return await this.attack.dmAdjustHp(participantId, delta);
    } catch (error) {
      this.logFailure(`Error al ajustar HP`, error);
      throw error;
    }
  }

  guard(dto: GuardDto) {
    return this.attack.guard(dto);
  }

  dmSetStatus(participantId: string, statusId: string, duration: number) {
    return this.attack.dmSetStatus(participantId, statusId, duration);
  }

  async move(dto: MoveDto) {
    try {
      this.logger.debug(`Movimiento manual en combate ${dto.combatId} a (${dto.toX}, ${dto.toY})`);
      return await this.movement.manualMove(dto.combatId, dto.participantId, dto.toX, dto.toY);
    } catch (error) {
      this.logFailure(`Error en movimiento`, error);
      throw error;
    }
  }

  async endTurn(combatId: string) {
    try {
      this.logger.debug(`Finalizando turno en combate ${combatId}`);
      const result = await this.turn.endTurn(combatId);
      this.logger.debug(`Turno finalizado en combate ${combatId}. Nuevo turno: ${result.turnIndex}, round: ${result.round}`);
      return result;
    } catch (error) {
      this.logFailure(`Error al finalizar turno en combate ${combatId}`, error);
      throw error;
    }
  }
}

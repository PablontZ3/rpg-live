import { Injectable } from '@nestjs/common';
import { CombatLifecycleService } from './combat-lifecycle.service';
import { CombatAttackService } from './combat-attack.service';
import { CombatMovementService } from './combat-movement.service';
import { CombatTurnService } from './combat-turn.service';
import { StartCombatDto, UseSkillDto, MoveDto, BasicAttackDto } from './dto/combat-events.dto';

/**
 * CombatService (fachada)
 * ---------------------------------------------------------------------------
 * Mantiene exactamente los mismos métodos públicos que usaban combat.gateway.ts
 * y combat.controller.ts, delegando a los servicios especializados. No cambia
 * la interfaz pública — solo reorganiza la implementación internamente.
 */
@Injectable()
export class CombatService {
  constructor(
    private readonly lifecycle: CombatLifecycleService,
    private readonly attack: CombatAttackService,
    private readonly movement: CombatMovementService,
    private readonly turn: CombatTurnService,
  ) {}

  async startCombat(dto: StartCombatDto) {
    return this.lifecycle.startCombat(dto);
  }

  async getCombatState(combatId: string) {
    return this.lifecycle.getCombatState(combatId);
  }

  async findActiveByCampaign(campaignId: string) {
    return this.lifecycle.findActiveByCampaign(campaignId);
  }

  async finishCombat(combatId: string) {
    return this.lifecycle.finishCombat(combatId);
  }

  async useSkill(dto: UseSkillDto) {
    return this.attack.useSkill(dto);
  }

  async basicAttack(dto: BasicAttackDto) {
    return this.attack.basicAttack(dto);
  }

  async dmAdjustHp(participantId: string, delta: number) {
    return this.attack.dmAdjustHp(participantId, delta);
  }

  async move(dto: MoveDto) {
    return this.movement.manualMove(dto.participantId, dto.toX, dto.toY);
  }

  async endTurn(combatId: string) {
    return this.turn.endTurn(combatId);
  }
}

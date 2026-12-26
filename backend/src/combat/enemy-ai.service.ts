import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { CombatAttackService } from './combat-attack.service';
import { CombatMovementService } from './combat-movement.service';
import { CombatOutcome } from './combat-lifecycle.service';
import { isPartySide, participantHp } from './combat.sides';
import { dealsDamage } from './combat.skills';
import { EnemyTargetCandidate, resolveEnemyBehavior } from './enemy-ai';

export interface EnemyTurnSummary {
  actorName: string;
  targetName: string;
  hit: boolean;
  damage: number;
  isCritical?: boolean;
  skillName?: string;
  combatEnded?: CombatOutcome;
}

/** Probabilidad de que un enemigo use una de sus habilidades en vez del ataque básico */
const ENEMY_SKILL_CHANCE = 0.35;

@Injectable()
export class EnemyAiService {
  private readonly logger = new Logger(EnemyAiService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly attack: CombatAttackService,
    private readonly movement: CombatMovementService,
  ) {}

  /**
   * Resuelve el turno de un enemigo controlado por IA.
   * Devuelve un resumen ligero sin tiradas de dado completas.
   */
  async resolveEnemyTurn(combatId: string, enemyParticipantId: string): Promise<EnemyTurnSummary | null> {
    const enemySnap = await this.attack.snapshot(enemyParticipantId);
    const participant = await this.prisma.combatParticipant.findUnique({ where: { id: enemyParticipantId } });
    if (!participant || enemySnap.kind !== 'enemy') return null;

    const enemyInstance = await this.prisma.enemyInstance.findUnique({ where: { id: enemySnap.refId } });
    if (!enemyInstance) return null;

    const template = this.content.findById('enemies', enemyInstance.enemyId);
    const behavior = resolveEnemyBehavior(template.behavior);
    const selfHpRatio = enemySnap.hp / template.hp;

    const combat = await this.prisma.combat.findUnique({
      where: { id: combatId },
      include: {
        participants: {
          include: { character: true, enemy: true, npc: true },
        },
      },
    });
    if (!combat) return null;

    const partyParticipants = combat.participants.filter((p) => isPartySide(p) && participantHp(p) > 0);

    const candidates: EnemyTargetCandidate[] = [];
    let closest: { participantId: string; distance: number } | null = null;
    for (const p of partyParticipants) {
      const targetSnap = await this.attack.snapshot(p.id);
      const distance = this.movement.distanceBetween(enemySnap, targetSnap);
      if (!closest || distance < closest.distance) closest = { participantId: p.id, distance };
      const reachable = distance <= (participant.movementLeft ?? 0) + 1;
      if (reachable) candidates.push({ participantId: p.id, currentHp: targetSnap.hp, distance });
    }

    if (candidates.length === 0) {
      // Nadie a tiro este turno: se acerca al más próximo en vez de quedarse quieto
      if (closest) await this.movement.moveIntoRange(enemyParticipantId, closest.participantId, 1);
      return null;
    }

    const chosenId = behavior(candidates, { selfHpRatio });
    if (!chosenId) return null;

    try {
      const action = { combatId, actorParticipantId: enemyParticipantId, targetParticipantId: chosenId };
      const skill = this.pickSkill(template);
      const result: any = skill
        ? await this.attack.useSkill({ ...action, skillId: skill.id })
        : await this.attack.basicAttack(action);
      if (result.outOfRange) return null; // el objetivo está rodeado: no ha llegado a atacar

      const targetParticipant = combat.participants.find((p) => p.id === chosenId);
      const targetName = targetParticipant?.character?.name ?? targetParticipant?.npc?.name ?? 'Objetivo';

      return {
        actorName: template.name,
        targetName,
        hit: result.hit,
        damage: result.damage,
        isCritical: result.isCritical,
        skillName: skill?.name,
        combatEnded: result.combatEnded,
      };
    } catch (error: any) {
      this.logger.error(`Falló el turno de ${template.name}: ${error.message}`, error.stack);
      return null;
    }
  }

  /** Turno de un NPC que no lleva el máster: se acerca al hostil más próximo y lo ataca si llega */
  async resolveNpcTurn(combatId: string, npcParticipantId: string): Promise<EnemyTurnSummary | null> {
    const participants = await this.prisma.combatParticipant.findMany({
      where: { combatId },
      include: { character: true, enemy: true, npc: true },
      orderBy: { id: 'asc' },
    });
    const self = participants.find((p) => p.id === npcParticipantId);
    const [target] = participants
      .filter((p) => !isPartySide(p) && participantHp(p) > 0)
      .sort((a, b) => this.movement.distanceBetween(self!, a) - this.movement.distanceBetween(self!, b));
    if (!self?.npc || !target) return null;

    try {
      const result: any = await this.attack.basicAttack({
        combatId,
        actorParticipantId: npcParticipantId,
        targetParticipantId: target.id,
      });
      if (result.outOfRange) return null;
      return {
        actorName: self.npc.name,
        targetName: target.enemy?.displayName ?? 'Enemigo',
        hit: result.hit,
        damage: result.damage,
        isCritical: result.isCritical,
        combatEnded: result.combatEnded,
      };
    } catch (error: any) {
      this.logger.error(`Falló el turno de ${self.npc.name}: ${error.message}`, error.stack);
      return null;
    }
  }

  /** Una habilidad de daño de la ficha del enemigo, o null para el ataque básico */
  private pickSkill(template: any): any | null {
    // enemies.json nombra habilidades que aún no existen en skills.json: esas se ignoran
    const usable = this.content
      .findAll('skills')
      .filter((s: any) => (template.skills ?? []).includes(s.id) && dealsDamage(s));
    if (usable.length === 0 || Math.random() >= ENEMY_SKILL_CHANCE) return null;
    return usable[Math.floor(Math.random() * usable.length)];
  }
}

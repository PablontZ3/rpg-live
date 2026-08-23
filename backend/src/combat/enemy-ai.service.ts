import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { CombatAttackService } from './combat-attack.service';
import { CombatMovementService } from './combat-movement.service';
import { EnemyTargetCandidate, resolveEnemyBehavior } from './enemy-ai';

export interface EnemyTurnSummary {
  actorName: string;
  targetName: string;
  hit: boolean;
  damage: number;
  isCritical?: boolean;
}

@Injectable()
export class EnemyAiService {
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
          include: { character: true, enemy: true },
        },
      },
    });
    if (!combat) return null;

    const characterParticipants = combat.participants.filter((p: any) => p.character && p.character.currentHp > 0);

    const candidates: EnemyTargetCandidate[] = [];
    for (const p of characterParticipants) {
      const targetSnap = await this.attack.snapshot(p.id);
      const distance = this.movement.distanceBetween(enemySnap, targetSnap);
      const reachable = distance <= (participant.movementLeft ?? 0) + 1;
      if (reachable) candidates.push({ participantId: p.id, currentHp: targetSnap.hp, distance });
    }

    const chosenId = behavior(candidates, { selfHpRatio });
    if (!chosenId) return null;

    try {
      const result = await this.attack.basicAttack({ combatId, actorParticipantId: enemyParticipantId, targetParticipantId: chosenId });

      const targetParticipant = combat.participants.find((p) => p.id === chosenId);
      const targetName = targetParticipant?.character?.name ?? 'Objetivo';

      return {
        actorName: template.name,
        targetName,
        hit: result.hit,
        damage: result.damage,
        isCritical: result.isCritical,
      };
    } catch {
      return null;
    }
  }
}

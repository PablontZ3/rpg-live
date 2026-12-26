import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../prisma.service';
import { Cell, bestCellToward, isInsideMap, isOccupied, manhattan } from './combat.grid';
import { isPartySide } from './combat.sides';
import { sortByInitiative } from './combat.formulas';
import { OpportunityAttackEvent } from './events/opportunity-attack.event';

interface ParticipantPosition {
  posX: number | null;
  posY: number | null;
}

/**
 * La posición en combate vive SOLO en CombatParticipant (es lo que pinta el
 * mapa). Las de Character/EnemyInstance no intervienen en las reglas.
 */
@Injectable()
export class CombatMovementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  private cellOf(p: ParticipantPosition): Cell | null {
    return p.posX === null || p.posY === null ? null : { x: p.posX, y: p.posY };
  }

  /** Distancia Manhattan entre dos participantes */
  distanceBetween(a: ParticipantPosition, b: ParticipantPosition): number {
    const from = this.cellOf(a);
    const to = this.cellOf(b);
    return from && to ? manhattan(from, to) : 0; // Sin posiciones (combate sin mapa) — alcance directo
  }

  /**
   * Movimiento automático: acerca al atacante hasta quedar a `range` casillas
   * del objetivo, o todo lo que le permita su movimiento, sin acabar nunca en
   * una casilla ocupada. Descuenta `movementLeft`.
   */
  async moveIntoRange(
    actorParticipantId: string,
    targetParticipantId: string,
    range: number,
  ): Promise<{ inRange: boolean; moved: number; distanceRemaining: number }> {
    const actor = await this.prisma.combatParticipant.findUnique({
      where: { id: actorParticipantId },
      include: { combat: { include: { participants: true } } },
    });
    const target = actor?.combat.participants.find((p) => p.id === targetParticipantId);
    if (!actor || !target) throw new NotFoundException('Participante no encontrado en este combate.');

    const from = this.cellOf(actor);
    const to = this.cellOf(target);
    if (!from || !to) return { inRange: true, moved: 0, distanceRemaining: 0 };

    const occupied = this.occupiedCells(actor.combat.participants, actorParticipantId);
    const cell = bestCellToward(from, to, range, actor.movementLeft, occupied);
    const moved = manhattan(from, cell);
    if (moved > 0) await this.place(actorParticipantId, cell, moved);

    const distance = manhattan(cell, to);
    return { inRange: distance <= range, moved, distanceRemaining: distance };
  }

  private occupiedCells(participants: ({ id: string } & ParticipantPosition)[], exceptId: string): Cell[] {
    return participants
      .filter((p) => p.id !== exceptId)
      .map((p) => this.cellOf(p))
      .filter((c): c is Cell => c !== null);
  }

  private async place(participantId: string, cell: Cell, moved: number) {
    await this.prisma.combatParticipant.update({
      where: { id: participantId },
      data: { posX: cell.x, posY: cell.y, movementLeft: { decrement: moved } },
    });
  }

  /**
   * Movimiento manual de un personaje (o de un NPC, por el máster), solo en su turno y dentro de su movimiento.
   * Si se aleja de enemigos adyacentes, estos atacan ANTES de que se mueva; si
   * lo derriban, se queda donde estaba.
   */
  async manualMove(combatId: string, participantId: string, toX: number, toY: number) {
    const to: Cell = { x: toX, y: toY };
    if (!isInsideMap(to)) {
      throw new BadRequestException('Posición fuera del mapa (0-9, 0-9).');
    }

    const participant = await this.prisma.combatParticipant.findUnique({
      where: { id: participantId },
      include: {
        character: true,
        npc: true,
        combat: {
          include: {
            participants: {
              include: { character: true, enemy: true },
              orderBy: { id: 'asc' },
            },
          },
        },
      },
    });
    if (!participant || participant.combatId !== combatId) throw new NotFoundException('Participante no encontrado.');
    const mover = participant.character ?? participant.npc;
    if (!mover) throw new NotFoundException('Los enemigos no usan movimiento manual.');
    let currentHp = mover.currentHp ?? 0;
    if (currentHp <= 0) {
      throw new BadRequestException('No puedes moverte mientras estás inconsciente (HP ≤ 0).');
    }

    const current = sortByInitiative(participant.combat.participants)[participant.combat.turnIndex];
    if (participant.combat.status !== 'ACTIVE' || current?.id !== participantId) {
      throw new BadRequestException('No es tu turno todavía.');
    }

    const from = this.cellOf(participant) ?? to;
    const distance = manhattan(from, to);
    if (distance > participant.movementLeft) {
      throw new BadRequestException(`No tienes suficiente movimiento: necesitas ${distance} y te quedan ${participant.movementLeft}.`);
    }
    if (isOccupied(to, this.occupiedCells(participant.combat.participants, participantId))) {
      throw new BadRequestException('La celda de destino está ocupada.');
    }

    const opportunityAttacks: any[] = [];
    for (const enemy of participant.combat.participants) {
      const cell = this.cellOf(enemy);
      if (!enemy.enemy || isPartySide(enemy) || enemy.enemy.currentHp <= 0 || !cell) continue;
      if (manhattan(cell, from) > 1 || manhattan(cell, to) <= 1) continue;

      // CombatAttackService escucha el evento y devuelve el ataque ya resuelto
      const [attack] = await this.eventEmitter.emitAsync(
        'combat.opportunityAttack',
        new OpportunityAttackEvent(combatId, enemy.id, participantId),
      );
      if (!attack) continue;
      opportunityAttacks.push({ ...attack, enemyName: enemy.enemy.displayName, targetName: mover.name });
      currentHp = attack.targetHpAfter ?? currentHp;
      if (currentHp <= 0) break;
    }

    const moved = currentHp > 0;
    if (moved) await this.place(participantId, to, distance);
    const final = moved ? to : from;

    return {
      participantId,
      posX: final.x,
      posY: final.y,
      opportunityAttacks: opportunityAttacks.length > 0 ? opportunityAttacks : undefined,
      combatEnded: opportunityAttacks.map((a) => a.combatEnded).find(Boolean) ?? null,
    };
  }
}

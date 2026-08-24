import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../prisma.service';
import { OpportunityAttackEvent } from './events/opportunity-attack.event';

interface ParticipantPosition {
  posX: number | null;
  posY: number | null;
}

@Injectable()
export class CombatMovementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /** Distancia Manhattan entre dos puntos */
  distanceBetween(a: ParticipantPosition, b: ParticipantPosition): number {
    if (a.posX === null || a.posY === null || b.posX === null || b.posY === null) {
      return 0; // Sin posiciones asignadas (combate sin mapa) — alcance directo
    }
    return Math.abs(b.posX - a.posX) + Math.abs(b.posY - a.posY);
  }

  /**
   * Movimiento automático: acerca al atacante hacia el objetivo hasta quedar
   * a `range` casillas o hasta gastar el movimiento disponible. Actualiza
   * posición en BD y descuenta `movementLeft`.
   */
  async moveIntoRange(
    actorParticipantId: string,
    actorRefId: string,
    actorKind: 'character' | 'enemy' | 'npc',
    actor: ParticipantPosition,
    target: ParticipantPosition,
    range: number,
  ): Promise<{ inRange: boolean; moved: number; distanceRemaining: number }> {
    if (actor.posX === null || actor.posY === null || target.posX === null || target.posY === null) {
      return { inRange: true, moved: 0, distanceRemaining: 0 };
    }

    const participant = await this.prisma.combatParticipant.findUnique({ where: { id: actorParticipantId } });
    const movementLeft = participant?.movementLeft ?? 0;

    let x = actor.posX;
    let y = actor.posY;
    let distance = this.distanceBetween({ posX: x, posY: y }, target);
    let moved = 0;

    while (distance > range && moved < movementLeft) {
      if (Math.abs(target.posX - x) >= Math.abs(target.posY - y) && target.posX !== x) {
        x += target.posX > x ? 1 : -1;
      } else if (target.posY !== y) {
        y += target.posY > y ? 1 : -1;
      } else {
        break;
      }
      moved++;
      distance = this.distanceBetween({ posX: x, posY: y }, target);
    }

    if (moved > 0) {
      if (actorKind === 'character') {
        await this.prisma.character.update({ where: { id: actorRefId }, data: { posX: x, posY: y } });
      } else if (actorKind === 'enemy') {
        await this.prisma.enemyInstance.update({ where: { id: actorRefId }, data: { posX: x, posY: y } });
      }
      await this.prisma.combatParticipant.update({
        where: { id: actorParticipantId },
        data: { movementLeft: { decrement: moved } },
      });
    }

    return { inRange: distance <= range, moved, distanceRemaining: distance };
  }

  /**
   * Movimiento manual del jugador. Detecta enemigos adyacentes y ejecuta
   * ataques de oportunidad si el movimiento aleja al personaje.
   */
  async manualMove(participantId: string, toX: number, toY: number) {
    // Validar rango del mapa (ya validado por DTO, pero por seguridad)
    if (toX < 0 || toX > 9 || toY < 0 || toY > 9) {
      throw new BadRequestException('Posición fuera del mapa (0-9, 0-9).');
    }

    const participant = await this.prisma.combatParticipant.findUnique({
      where: { id: participantId },
      include: {
        character: true,
        combat: {
          include: {
            participants: {
              include: { character: true, enemy: true }
            }
          }
        }
      },
    });
    if (!participant) throw new NotFoundException('Participante no encontrado.');
    if (!participant.character) throw new NotFoundException('Solo personajes pueden usar movimiento manual.');

    const from = { x: participant.character.posX ?? 0, y: participant.character.posY ?? 0 };
    const distance = Math.abs(toX - from.x) + Math.abs(toY - from.y);

    // Verificar que la celda de destino no esté ocupada
    const occupied = participant.combat.participants.some(p => {
      const pos = p.character ? { x: p.character.posX, y: p.character.posY } :
                  p.enemy ? { x: p.enemy.posX, y: p.enemy.posY } : null;
      return pos && pos.x === toX && pos.y === toY && p.id !== participantId;
    });

    if (occupied) {
      throw new BadRequestException('La celda de destino está ocupada.');
    }

    // Buscar enemigos vivos adyacentes a la posición actual
    const enemyParticipants = participant.combat.participants.filter(p =>
      p.enemy && p.enemy.currentHp > 0
    );

    const opportunityAttacks: any[] = [];

    for (const enemyP of enemyParticipants) {
      const enemyPos = { x: enemyP.enemy!.posX ?? 0, y: enemyP.enemy!.posY ?? 0 };
      const currentDist = Math.abs(enemyPos.x - from.x) + Math.abs(enemyPos.y - from.y);
      const newDist = Math.abs(enemyPos.x - toX) + Math.abs(enemyPos.y - toY);

      // Si estaba adyacente (distancia <= 1) y ahora se aleja (distancia > 1)
      if (currentDist <= 1 && newDist > 1) {
        // Emitir evento de ataque de oportunidad
        // El CombatAttackService escuchará este evento y ejecutará el ataque
        this.eventEmitter.emit(
          'combat.opportunityAttack',
          new OpportunityAttackEvent(
            participant.combatId,
            enemyP.id,
            participantId
          )
        );

        // Registrar el ataque pendiente en el log
        opportunityAttacks.push({
          enemyName: enemyP.enemy!.displayName,
          pending: true, // Se ejecutará de forma asíncrona por el event listener
        });
      }
    }

    // Aplicar el movimiento
    await this.prisma.character.update({
      where: { id: participant.characterId! },
      data: { posX: toX, posY: toY },
    });
    await this.prisma.combatParticipant.update({
      where: { id: participantId },
      data: {
        movementLeft: { decrement: distance },
        posX: toX,
        posY: toY
      },
    });

    return {
      participantId,
      posX: toX,
      posY: toY,
      opportunityAttacks: opportunityAttacks.length > 0 ? opportunityAttacks : undefined
    };
  }
}

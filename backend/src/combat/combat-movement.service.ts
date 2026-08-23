import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

interface ParticipantPosition {
  posX: number | null;
  posY: number | null;
}

@Injectable()
export class CombatMovementService {
  constructor(private readonly prisma: PrismaService) {}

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

  /** Movimiento manual (legado — ya no se usa en el flujo normal, pero se conserva por si el gateway lo llama) */
  async manualMove(participantId: string, toX: number, toY: number) {
    const participant = await this.prisma.combatParticipant.findUnique({
      where: { id: participantId },
      include: { character: true },
    });
    if (!participant) throw new NotFoundException('Participante no encontrado.');

    const from = { x: participant.character?.posX ?? 0, y: participant.character?.posY ?? 0 };
    const distance = Math.abs(toX - from.x) + Math.abs(toY - from.y);

    await this.prisma.character.update({
      where: { id: participant.characterId! },
      data: { posX: toX, posY: toY },
    });
    await this.prisma.combatParticipant.update({
      where: { id: participantId },
      data: { movementLeft: { decrement: distance } },
    });

    return { participantId, posX: toX, posY: toY };
  }
}

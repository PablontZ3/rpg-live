import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { Cell, Obstacles, cellInRange, cellToFlee, cellToShoot, cellToward, isInsideMap, isOccupied, manhattan, stepsBetween } from './combat.grid';
import { participantHp, sameSide, sideOf } from './combat.sides';
import { combineStatuses } from './combat.status';
import { sortByInitiative } from './combat.formulas';
import { Combatant, Field, findCombatant, loadField } from './combat.field';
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
    private readonly content: ContentService,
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
   * Los demás combatientes: a los que están en pie no se les atraviesa, y sobre un personaje o NPC
   * caído no se acaba, porque puede levantarse. Un enemigo caído no estorba: si no, uno rodeado de
   * los suyos caídos sería inalcanzable.
   */
  private obstaclesFor(participants: Combatant[], exceptId: string): Obstacles {
    const others = participants.filter((p) => p.id !== exceptId && this.cellOf(p) && !(p.enemy && participantHp(p) <= 0));
    const cells = (standing: boolean) => others.filter((p) => participantHp(p) > 0 === standing).map((p) => this.cellOf(p)!);
    return { standing: cells(true), fallen: cells(false) };
  }

  private nameOf(p: Combatant): string {
    return p.character?.name ?? p.npc?.name ?? p.enemy!.displayName ?? 'Enemigo';
  }

  /** Rivales al lado que golpearían a quien se aleje de ellos. Un aturdido o un encantado no puede */
  private guards(participants: Combatant[], mover: Parameters<typeof sideOf>[0], from: Cell): Combatant[] {
    return participants.filter((p) => {
      const cell = this.cellOf(p);
      if (sameSide(sideOf(p), sideOf(mover)) || participantHp(p) <= 0 || !cell || manhattan(cell, from) > 1) return false;
      const statuses = (p.character ?? p.npc ?? p.enemy)!.statusEffects;
      return !combineStatuses(statuses.map((s) => this.content.findById('status_effects', s.statusId))).cannotReact;
    });
  }

  /**
   * Movimiento automático antes de atacar: acerca al atacante lo justo para
   * tener al objetivo a `range` casillas. Si no llega no se mueve, para que una
   * persona conserve su movimiento; `approach` (la IA) se acerca todo lo que puede.
   *
   * A quien lleva una persona nunca lo aleja de un enemigo que le golpearía al
   * irse: eso solo pasa si se mueve a mano, donde se le avisa antes.
   */
  async moveIntoRange(
    field: Field,
    actorParticipantId: string,
    targetParticipantId: string,
    range: number,
    { approach = false } = {},
  ): Promise<{ inRange: boolean; moved: number; distanceRemaining: number }> {
    const { participants } = field;
    const actor = findCombatant(field, actorParticipantId);
    const target = findCombatant(field, targetParticipantId);

    const from = this.cellOf(actor);
    const to = this.cellOf(target);
    if (!from || !to || manhattan(from, to) <= range) return { inRange: true, moved: 0, distanceRemaining: 0 };

    const obstacles = this.obstaclesFor(participants, actorParticipantId);
    const guards = actor.character || actor.npc?.controlledByMaster ? this.guards(participants, actor, from) : [];
    const staysClose = (cell: Cell) => guards.every((g) => manhattan(this.cellOf(g)!, cell) <= 1);

    const safe = cellInRange(from, to, range, obstacles, staysClose);
    if (safe && safe.steps <= actor.movementLeft) {
      await this.place(actor, safe.cell, safe.steps);
      return { inRange: true, moved: safe.steps, distanceRemaining: 0 };
    }

    const goal = cellInRange(from, to, range, obstacles);
    if (goal && goal.steps <= actor.movementLeft) {
      const left = guards.filter((g) => manhattan(this.cellOf(g)!, goal.cell) > 1).map((g) => this.nameOf(g));
      const names = [left.slice(0, -1).join(', '), left[left.length - 1]].filter(Boolean).join(' y ');
      throw new BadRequestException(`Para llegar tendrías que alejarte de ${names}, que te ${left.length > 1 ? 'golpearían' : 'golpearía'} al irte. Si quieres arriesgarte, muévete antes en el mapa.`);
    }

    if (approach) {
      const step = cellToward(from, to, range, actor.movementLeft, obstacles);
      if (step.steps > 0) await this.place(actor, step.cell, step.steps);
      return { inRange: false, moved: step.steps, distanceRemaining: manhattan(step.cell, to) };
    }
    return { inRange: false, moved: 0, distanceRemaining: goal ? goal.steps - actor.movementLeft : 0 };
  }

  /** La IA huye: se va adonde le quede más lejos el enemigo más próximo. Devuelve cuánto se ha movido */
  async flee(field: Field, actorParticipantId: string, threats: ParticipantPosition[]): Promise<number> {
    const actor = findCombatant(field, actorParticipantId);
    const from = this.cellOf(actor);
    const cells = threats.map((t) => this.cellOf(t)).filter((c): c is Cell => c !== null);
    if (!from || cells.length === 0) return 0;
    const { cell, steps } = cellToFlee(from, cells, actor.movementLeft, this.obstaclesFor(field.participants, actorParticipantId));
    if (steps > 0) await this.place(actor, cell, steps);
    return steps;
  }

  /**
   * La IA que pelea de lejos se coloca donde tenga a `target` a tiro y a los demás
   * lejos. Con un enemigo pegado no se va: así acercarse a ella sirve de algo.
   */
  async keepDistance(field: Field, actorParticipantId: string, target: ParticipantPosition, range: number, threats: ParticipantPosition[]): Promise<void> {
    const actor = findCombatant(field, actorParticipantId);
    const from = this.cellOf(actor);
    const to = this.cellOf(target);
    const cells = threats.map((t) => this.cellOf(t)).filter((c): c is Cell => c !== null);
    if (!from || !to || range <= 1 || cells.some((c) => manhattan(c, from) <= 1)) return;
    const spot = cellToShoot(from, to, range, cells, actor.movementLeft, this.obstaclesFor(field.participants, actorParticipantId));
    if (spot && spot.steps > 0) await this.place(actor, spot.cell, spot.steps);
  }

  /** También cambia al combatiente ya leído: lo que quede de la acción cuenta con su sitio nuevo */
  private async place(mover: Combatant, cell: Cell, moved: number) {
    await this.prisma.combatParticipant.update({
      where: { id: mover.id },
      data: { posX: cell.x, posY: cell.y, movementLeft: { decrement: moved } },
    });
    Object.assign(mover, { posX: cell.x, posY: cell.y, movementLeft: mover.movementLeft - moved });
  }

  /**
   * El máster coloca a cualquiera en otra casilla, sea de quien sea el turno: un
   * empujón, una caída, una puerta. No gasta movimiento ni provoca ataques.
   */
  async relocate(combatId: string, participantId: string, toX: number, toY: number): Promise<string> {
    const to: Cell = { x: toX, y: toY };
    if (!isInsideMap(to)) throw new BadRequestException('Posición fuera del mapa (0-9, 0-9).');
    const field = await loadField(this.prisma, combatId);
    if (field.status !== 'ACTIVE') throw new BadRequestException('Este combate ya ha terminado.');
    const moved = findCombatant(field, participantId);
    if (!this.cellOf(moved)) throw new BadRequestException(`${this.nameOf(moved)} ya no está en el mapa.`);
    const { standing, fallen } = this.obstaclesFor(field.participants, participantId);
    if (isOccupied(to, [...standing, ...fallen])) throw new BadRequestException('Esa casilla está ocupada.');
    await this.place(moved, to, 0);
    return `${this.nameOf(moved)} pasa a la casilla (${to.x}, ${to.y}).`;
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

    const field = await loadField(this.prisma, combatId);
    const participant = findCombatant(field, participantId);
    const mover = participant.character ?? participant.npc;
    if (!mover) throw new NotFoundException('Los enemigos no usan movimiento manual.');
    let currentHp = mover.currentHp ?? 0;
    if (currentHp <= 0) {
      throw new BadRequestException('No puedes moverte mientras estás inconsciente (HP ≤ 0).');
    }

    const current = sortByInitiative(field.participants)[field.turnIndex];
    if (field.status !== 'ACTIVE' || current?.id !== participantId) {
      throw new BadRequestException('No es tu turno todavía.');
    }

    const from = this.cellOf(participant) ?? to;
    const { standing, fallen } = this.obstaclesFor(field.participants, participantId);
    if (isOccupied(to, [...standing, ...fallen])) {
      throw new BadRequestException('La celda de destino está ocupada.');
    }
    const steps = stepsBetween(from, to, standing);
    if (steps === null) throw new BadRequestException('No hay camino: no se puede pasar por encima de nadie.');
    if (steps > participant.movementLeft) {
      const detour = steps > manhattan(from, to) ? ' rodeando a los demás' : '';
      throw new BadRequestException(`No tienes suficiente movimiento: necesitas ${steps}${detour} y te quedan ${participant.movementLeft}.`);
    }

    const opportunityAttacks: any[] = [];
    for (const enemy of this.guards(field.participants, participant, from)) {
      if (manhattan(this.cellOf(enemy)!, to) <= 1) continue;

      // CombatAttackService escucha el evento y devuelve el ataque ya resuelto
      const [attack] = await this.eventEmitter.emitAsync(
        'combat.opportunityAttack',
        new OpportunityAttackEvent(combatId, enemy.id, participantId),
      );
      if (!attack) continue;
      opportunityAttacks.push({ ...attack, enemyName: this.nameOf(enemy), targetName: mover.name });
      currentHp = attack.targetHpAfter ?? currentHp;
      if (currentHp <= 0) break;
    }

    const moved = currentHp > 0;
    if (moved) await this.place(participant, to, steps);
    const final = moved ? to : from;

    return {
      participantId,
      actorName: mover.name,
      moved: moved ? steps : 0,
      posX: final.x,
      posY: final.y,
      opportunityAttacks: opportunityAttacks.length > 0 ? opportunityAttacks : undefined,
      combatEnded: opportunityAttacks.map((a) => a.combatEnded).find(Boolean) ?? null,
    };
  }
}

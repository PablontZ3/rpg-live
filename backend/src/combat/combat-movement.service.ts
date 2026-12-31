import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { Cell, Obstacles, Path, cellInRange, cellToFlee, cellToShoot, cellToward, isInsideMap, isOccupied, manhattan, nearestFreeCell, pathTo } from './combat.grid';
import { requireText } from '../common/validators/text';
import { FLOOR, storedTerrain, terrainProblem } from './combat.terrain';
import type { CombatOutcome } from './combat-lifecycle.service';
import { holdsCell, participantHp, sameSide, sideOf } from './combat.sides';
import { combineStatuses } from './combat.status';
import { sortByInitiative } from './combat.formulas';
import { Combatant, Field, findCombatant, groundOf, loadField } from './combat.field';
import { OpportunityAttackEvent } from './events/opportunity-attack.event';
import { TerrainHarm, TerrainHarmEvent } from './events/terrain-harm.event';

const MAX_TERRAIN_EVENT = 200;

interface ParticipantPosition {
  posX: number | null;
  posY: number | null;
}

export interface AutoMove {
  inRange: boolean;
  moved: number;
  distanceRemaining: number;
  /** Lo que le ha costado pisar lava por el camino; null si no la ha pisado */
  harm: TerrainHarm | null;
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
   * Los demás combatientes: a los que están en pie no se les atraviesa, y sobre un personaje que
   * aún puede levantarse solo no se acaba. Los demás caídos no estorban (`holdsCell`). Y el
   * terreno, tal como le afecta a quien se mueve.
   */
  private obstaclesFor(field: Field, mover: Combatant): Obstacles {
    const others = field.participants.filter((p) => p.id !== mover.id && this.cellOf(p) && holdsCell(p));
    const cells = (standing: boolean) => others.filter((p) => participantHp(p) > 0 === standing).map((p) => this.cellOf(p)!);
    return { standing: cells(true), fallen: cells(false), ground: groundOf(this.content, field, mover) };
  }

  /** Alguien vuelve en pie: si otro ha ocupado su casilla mientras estaba caído, se levanta en la libre más cercana */
  async makeRoom(participantId: string): Promise<void> {
    const { combatId } = await this.prisma.combatParticipant.findUniqueOrThrow({ where: { id: participantId }, select: { combatId: true } });
    const field = await loadField(this.prisma, combatId);
    const risen = findCombatant(field, participantId);
    const cell = this.cellOf(risen);
    if (!cell) return;
    const { standing, fallen, ground } = this.obstaclesFor(field, risen);
    const taken = [...standing, ...fallen];
    const free = isOccupied(cell, taken) ? nearestFreeCell(cell, taken, ground) : null;
    if (free) await this.place(risen, free, 0);
  }

  /** Con una poción, o porque el máster le sube la vida en su ficha */
  @OnEvent('character.vitalsChanged')
  async handleVitalsChanged({ characterId, currentHp }: { characterId: string; currentHp: number }) {
    if (currentHp <= 0) return;
    const fighting = await this.prisma.combatParticipant.findFirst({ where: { characterId, combat: { status: 'ACTIVE' } }, select: { id: true } });
    if (fighting) await this.makeRoom(fighting.id);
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
   * irse, ni lo mete en la lava: eso solo pasa si se mueve a mano, donde se le
   * avisa antes. La IA cruza la lava solo si no hay otro camino, y se sale de ella
   * (y del agua) para atacar si puede.
   */
  async moveIntoRange(
    field: Field,
    actorParticipantId: string,
    targetParticipantId: string,
    range: number,
    { approach = false } = {},
  ): Promise<AutoMove> {
    const { participants } = field;
    const actor = findCombatant(field, actorParticipantId);
    const target = findCombatant(field, targetParticipantId);

    const from = this.cellOf(actor);
    const to = this.cellOf(target);
    if (!from || !to) return { inRange: true, moved: 0, distanceRemaining: 0, harm: null };
    const obstacles = this.obstaclesFor(field, actor);
    const ground = obstacles.ground!;
    const isPerson = !!actor.character || !!actor.npc?.controlledByMaster;
    const comfortable = isPerson || !(ground.harm(from) || ground.hampers(from));
    if (comfortable && manhattan(from, to) <= range && ground.sees(from, to)) return { inRange: true, moved: 0, distanceRemaining: 0, harm: null };

    const guards = isPerson ? this.guards(participants, actor, from) : [];
    const staysClose = (cell: Cell) => guards.every((g) => manhattan(this.cellOf(g)!, cell) <= 1);

    const movement = actor.movementLeft;
    const safe = cellInRange(from, to, range, obstacles, { allowed: staysClose, movement });
    if (safe && safe.steps <= movement && !(isPerson && safe.harms > 0)) {
      const { moved, harm } = await this.walk(actor, safe, obstacles);
      return { inRange: true, moved, distanceRemaining: 0, harm };
    }

    const goal = cellInRange(from, to, range, obstacles, { movement });
    if (goal && goal.steps <= movement) {
      if (goal.harms > 0) throw new BadRequestException('Para llegar tendrías que pisar una casilla que te haría daño. Si quieres arriesgarte, muévete antes en el mapa.');
      const left = guards.filter((g) => manhattan(this.cellOf(g)!, goal.cell) > 1).map((g) => this.nameOf(g));
      const names = [left.slice(0, -1).join(', '), left[left.length - 1]].filter(Boolean).join(' y ');
      throw new BadRequestException(`Para llegar tendrías que alejarte de ${names}, que te ${left.length > 1 ? 'golpearían' : 'golpearía'} al irte. Si quieres arriesgarte, muévete antes en el mapa.`);
    }

    if (approach) {
      const step = cellToward(from, to, range, movement, obstacles);
      const { moved, harm } = await this.walk(actor, step, obstacles);
      return { inRange: false, moved, distanceRemaining: manhattan(step.cell, to), harm };
    }
    return { inRange: false, moved: 0, distanceRemaining: goal ? goal.steps - movement : 0, harm: null };
  }

  /** Si desde donde está un combatiente se ve al otro: un muro en medio corta los disparos y las explosiones */
  sees(field: Field, a: ParticipantPosition, b: ParticipantPosition): boolean {
    const from = this.cellOf(a);
    const to = this.cellOf(b);
    return !from || !to || groundOf(this.content, field).sees(from, to);
  }

  /** Lo que le cuesta a la IA tener a tiro a alguien por el mejor camino, o null si no hay ninguno */
  wayTo(field: Field, actorParticipantId: string, target: ParticipantPosition, range: number): Path | null {
    const actor = findCombatant(field, actorParticipantId);
    const from = this.cellOf(actor);
    const to = this.cellOf(target);
    return from && to ? cellInRange(from, to, range, this.obstaclesFor(field, actor), { movement: actor.movementLeft }) : null;
  }

  /**
   * Anda por un camino ya elegido, casilla a casilla si pisa algo que hace daño:
   * quien cae se queda donde ha caído. `moved`: el movimiento gastado.
   */
  private async walk(mover: Combatant, path: Path, { ground }: Obstacles): Promise<{ moved: number; harm: TerrainHarm | null }> {
    let moved = 0;
    let harm = null as TerrainHarm | null;
    const burnt = new Set<string>();
    const told = () => harm && { ...harm, notes: [...harm.notes, ...this.harmNote(mover, harm, [...burnt])] };
    const goTo = async ({ cell, steps }: Path['cells'][number]) => {
      await this.place(mover, cell, steps - moved);
      moved = steps;
    };
    for (const step of path.cells) {
      const terrain = ground?.harm(step.cell);
      if (!terrain) continue;
      await goTo(step);
      const suffered = await this.suffer(mover, terrain.id);
      if (!suffered) continue;
      burnt.add(terrain.name.toLowerCase());
      harm = { ...suffered, lost: (harm?.lost ?? 0) + suffered.lost, notes: [...(harm?.notes ?? []), ...suffered.notes] };
      if (harm.hpAfter <= 0 || harm.combatEnded) return { moved, harm: told() };
    }
    if (path.steps > moved) await goTo(path);
    return { moved, harm: told() };
  }

  private harmNote(p: Combatant, { lost, hpAfter }: TerrainHarm, terrains: string[]): string[] {
    return lost > 0 ? [`${this.nameOf(p)} pierde ${lost} de vida al pisar ${terrains.join(' y ')}${hpAfter <= 0 ? ' y cae' : ''}`] : [];
  }

  /** El daño lo resuelve CombatAttackService, que escucha el evento */
  private async suffer(mover: Combatant, terrainId: string): Promise<TerrainHarm | undefined> {
    const [harm] = await this.eventEmitter.emitAsync('combat.terrainHarm', new TerrainHarmEvent(mover.combatId, mover.id, terrainId));
    return harm;
  }

  /** La IA huye: se va adonde le quede más lejos el enemigo más próximo. Devuelve cuánto se ha movido */
  async flee(field: Field, actorParticipantId: string, threats: ParticipantPosition[]): Promise<number> {
    const actor = findCombatant(field, actorParticipantId);
    const from = this.cellOf(actor);
    const cells = threats.map((t) => this.cellOf(t)).filter((c): c is Cell => c !== null);
    if (!from || cells.length === 0) return 0;
    const { cell, steps } = cellToFlee(from, cells, actor.movementLeft, this.obstaclesFor(field, actor));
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
    const spot = cellToShoot(from, to, range, cells, actor.movementLeft, this.obstaclesFor(field, actor));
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
   * empujón, una caída, una puerta. No gasta movimiento ni provoca ataques, pero
   * la lava quema igual.
   */
  async relocate(combatId: string, participantId: string, toX: number, toY: number): Promise<{ message: string; combatEnded: CombatOutcome }> {
    const to: Cell = { x: toX, y: toY };
    const field = await loadField(this.prisma, combatId);
    if (field.status !== 'ACTIVE') throw new BadRequestException('Este combate ya ha terminado.');
    this.assertInside(field, to);
    const moved = findCombatant(field, participantId);
    if (!this.cellOf(moved)) throw new BadRequestException(`${this.nameOf(moved)} ya no está en el mapa.`);
    const { standing, fallen, ground } = this.obstaclesFor(field, moved);
    if (isOccupied(to, [...standing, ...fallen])) throw new BadRequestException('Esa casilla está ocupada.');
    if (ground!.blocks(to)) throw new BadRequestException('Ahí hay un obstáculo: elige otra casilla.');
    await this.place(moved, to, 0);
    const burning = participantHp(moved) > 0 ? ground!.harm(to) : undefined;
    const harm = burning && (await this.suffer(moved, burning.id));
    return { message: [`${this.nameOf(moved)} pasa a la casilla (${to.x}, ${to.y})`, ...(harm ? [...harm.notes, ...this.harmNote(moved, harm, [burning.name.toLowerCase()])] : [])].map((note) => `${note}.`).join(' '), combatEnded: harm?.combatEnded ?? null };
  }

  private assertInside(field: Field, to: Cell) {
    const ground = groundOf(this.content, field);
    if (!isInsideMap(to, ground)) throw new BadRequestException(`Esa casilla está fuera del mapa, que mide ${ground.width}×${ground.height}.`);
  }

  /** El máster cambia el terreno en mitad del combate: se abre una puerta, se inunda la sala... `null` lo quita todo */
  async setTerrain(combatId: string, rows: unknown, event: unknown): Promise<string> {
    const what = requireText(event, 'Lo que ocurre', MAX_TERRAIN_EVENT);
    const problem = rows === null ? null : terrainProblem(rows, this.content.findAll('terrain'));
    if (problem) throw new BadRequestException(problem);
    const field = await loadField(this.prisma, combatId);
    if (field.status !== 'ACTIVE') throw new BadRequestException('Este combate ya ha terminado.');
    const { width, height } = groundOf(this.content, field);
    const next = (rows as string[] | null) ?? Array<string>(height).fill(FLOOR.repeat(width));
    if (next.length !== height || next[0].length !== width) throw new BadRequestException('En mitad del combate el mapa no puede cambiar de tamaño.');
    const terrain = storedTerrain(next);
    if (JSON.stringify(terrain) === JSON.stringify(field.terrain ?? null)) throw new BadRequestException('El terreno es el mismo que había.');
    const ground = groundOf(this.content, { terrain });
    const buried = field.participants.find((p) => this.cellOf(p) && !(p.enemy && participantHp(p) <= 0) && ground.blocks(this.cellOf(p)!));
    if (buried) throw new BadRequestException(`No se puede poner un obstáculo encima de ${this.nameOf(buried)}.`);
    await this.prisma.combat.update({ where: { id: combatId }, data: { terrain: terrain ?? Prisma.DbNull } });
    return `${/[.!?…]$/.test(what) ? what : `${what}.`} El terreno cambia.`;
  }

  /**
   * Movimiento manual de un personaje (o de un NPC, por el máster), solo en su turno y dentro de su movimiento.
   * Si se aleja de enemigos adyacentes, estos atacan ANTES de que se mueva; si
   * lo derriban, se queda donde estaba.
   */
  async manualMove(combatId: string, participantId: string, toX: number, toY: number) {
    const to: Cell = { x: toX, y: toY };
    const field = await loadField(this.prisma, combatId);
    this.assertInside(field, to);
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
    const obstacles = this.obstaclesFor(field, participant);
    const { standing, fallen, ground } = obstacles;
    if (isOccupied(to, [...standing, ...fallen])) {
      throw new BadRequestException('La celda de destino está ocupada.');
    }
    if (ground!.blocks(to)) throw new BadRequestException('Ahí hay un obstáculo: elige otra casilla.');
    const path = pathTo(from, to, obstacles, participant.movementLeft);
    if (!path) throw new BadRequestException(`No hay camino: no se puede pasar por encima de nadie${ground!.isRough ? ' ni atravesar obstáculos' : ''}.`);
    const { steps } = path;
    if (steps > participant.movementLeft) {
      const detour = steps > manhattan(from, to) ? (ground!.isRough ? ' por este terreno' : ' rodeando a los demás') : '';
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

    const { moved, harm } = currentHp > 0 ? await this.walk(participant, path, obstacles) : { moved: 0, harm: null };

    return {
      participantId,
      actorName: mover.name,
      moved,
      posX: participant.posX,
      posY: participant.posY,
      /** Lo que ha pasado por el camino, como quemarse */
      effects: harm?.notes ?? [],
      opportunityAttacks: opportunityAttacks.length > 0 ? opportunityAttacks : undefined,
      combatEnded: (opportunityAttacks.map((a) => a.combatEnded).find(Boolean) ?? harm?.combatEnded ?? null) as CombatOutcome,
    };
  }
}

import { restoreDuelists } from './duel.util';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { groundOf } from './combat.field';
import { storedTerrain, terrainProblem } from './combat.terrain';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { CharactersService, XpGrant } from '../characters/characters.service';
import { RoomService } from '../realtime/room.service';
import { PvpRules, PvpSetup, assignTeams, endsAtFirstBlood, pvpProblem, pvpRules, pvpSummary, recoverySummary } from './combat.pvp';
import { cellToEnter, nearestFreeCell, placeCombatants, placeTeams, roomFor } from './combat.grid';
import { describeSpoils, isEmpty, rollLoot } from '../economy/loot.rules';
import { rewardSummary, xpReceivers } from './combat.log';
import { NPC_STATS, combatOutcome, isPartySide, teamsAhead } from './combat.sides';
import { movementFor, rollInitiative, sortByInitiative, turnAfterLeaving } from './combat.formulas';

export interface StartCombatDto {
  campaignId: string;
  characterIds: string[];
  enemyInstanceIds: string[];
  npcIds?: string[];
  initiativeModifiers?: Record<string, number>;
  initialPositions?: Record<string, { x: number; y: number }>; // id → posición
  pvp?: PvpSetup;
  terrain?: string[]; // filas de un mapa, como en content/maps.json
  floor?: string; // id de content/floors.json: solo cambia el dibujo
  site?: { zone: string; place: string }; // con qué zona y sitio se preparó el mapa
}

/** Quién llega con el combate ya empezado */
export interface Reinforcements {
  characterIds?: string[];
  npcIds?: string[];
  enemyInstanceIds?: string[];
}

/** Sin la descripción: son notas del máster y este estado lo reciben todos */
export const NPC_IN_COMBAT = { id: true, name: true, portraitId: true, controlledByMaster: true, currentHp: true, statusEffects: true } as const;

export type CombatState = Awaited<ReturnType<CombatLifecycleService['getCombatState']>>;
/** Cómo deja el combate un enemigo sin que lo derriben */
export const WAYS_OUT = { surrendered: 'se rinde', fled: 'huye del combate' } as const;
export type WayOut = keyof typeof WAYS_OUT;
export type CombatOutcome = 'victory' | 'defeat' | 'pvp' | null;

@Injectable()
export class CombatLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly characters: CharactersService,
    private readonly rooms: RoomService,
  ) {}

  async startCombat(dto: StartCombatDto) {
    const characters = await this.prisma.character.findMany({ where: { id: { in: dto.characterIds } } });
    const enemies = await this.prisma.enemyInstance.findMany({ where: { id: { in: dto.enemyInstanceIds } } });
    const npcs = await this.prisma.npcInstance.findMany({
      where: { id: { in: dto.npcIds ?? [] }, campaignId: dto.campaignId, currentHp: { gt: 0 } },
    });
    const { status, ...position } = await this.prisma.campaign.findUniqueOrThrow({ where: { id: dto.campaignId }, select: { status: true, worldX: true, worldY: true, worldZ: true } });
    if (status === 'LOBBY') throw new BadRequestException('Empieza la partida antes de luchar: los jugadores siguen en la sala de espera.');
    if (status === 'PAUSED' || status === 'FINISHED') {
      throw new BadRequestException(status === 'PAUSED' ? 'La partida está en pausa: reanúdala antes de empezar un combate.' : 'La campaña ha terminado: reábrela antes de empezar un combate.');
    }

    if ((await this.prisma.combat.count({ where: { campaignId: dto.campaignId, status: 'ACTIVE' } })) > 0) {
      throw new BadRequestException('Ya hay un combate en curso en esta partida.');
    }
    // El mismo personaje puede jugar en varias campañas, pero su vida es una sola
    const busy = await this.prisma.combatParticipant.findFirst({
      where: { characterId: { in: dto.characterIds }, combat: { status: 'ACTIVE' } },
      select: { character: { select: { name: true } } },
    });
    if (busy) throw new BadRequestException(`${busy.character?.name} está en combate en otra partida.`);

    const modifiers = dto.initiativeModifiers ?? {};
    const positions = dto.initialPositions ?? {};

    const { pvp } = dto;
    const wrongTerrain = dto.terrain && terrainProblem(dto.terrain, this.content.findAll('terrain'));
    if (wrongTerrain) throw new BadRequestException(wrongTerrain);
    if (dto.floor) this.content.findById('floors', dto.floor); // que exista
    if (dto.site) [this.content.findById('zones', dto.site.zone), this.content.findById('places', dto.site.place)];
    const terrain = dto.terrain ? storedTerrain(dto.terrain) : null;
    const ground = groundOf(this.content, { terrain });
    if (pvp) {
      const problem = enemies.length + npcs.length > 0 ? 'En un combate entre jugadores no entran enemigos ni NPC.' : pvpProblem(pvp, characters.map((c) => c.id));
      if (problem) throw new BadRequestException(problem);
    } else if (characters.length === 0 || enemies.length === 0) {
      throw new BadRequestException('Hace falta al menos un personaje y un enemigo.');
    }
    const fallen = [...characters.filter((c) => c.currentHp <= 0).map((c) => c.name), ...enemies.filter((e) => e.currentHp <= 0).map((e) => e.displayName)];
    if (fallen.length > 0) {
      throw new BadRequestException(`No pueden entrar en combate estando sin vida: ${fallen.join(', ')}. Cúralos antes o quítalos del encuentro.`);
    }

    const fighters = characters.length + npcs.length + enemies.length;
    const room = roomFor(ground);
    if (fighters > room) throw new BadRequestException(`No caben todos: son ${fighters} y en este mapa solo hay ${room} casillas libres. Elige uno más grande o quita a alguien.`);

    // Si no hay posiciones manuales, asignar automáticamente
    const teamOf = pvp ? assignTeams(pvp, characters.map((c) => c.id)) : null;
    const autoPositions = teamOf
      ? placeTeams([...new Set(Object.values(teamOf))].sort((a, b) => a - b).map((team) => Object.keys(teamOf).filter((id) => teamOf[id] === team)), positions, ground)
      : placeCombatants([...characters, ...npcs].map((ally) => ally.id), enemies.map((e) => e.id), positions, Math.random, ground);

    const participantsData = [
      ...await Promise.all(characters.map(async (c) => {
        const pos = autoPositions[c.id];
        const { stats: { spd }, movement } = this.characters.equippedEffects(await this.characters.findById(c.id)); // con el equipo puesto
        return {
          characterId: c.id,
          ...(teamOf ? { team: teamOf[c.id], startHp: c.currentHp, startMp: c.currentMp } : {}),
          initiative: rollInitiative(spd) + (modifiers[c.id] ?? 0),
          movementLeft: movement,
          posX: pos.x,
          posY: pos.y,
        };
      })),
      ...npcs.map((npc) => ({
        npcId: npc.id,
        initiative: rollInitiative(NPC_STATS.spd) + (modifiers[npc.id] ?? 0),
        movementLeft: movementFor(NPC_STATS.spd),
        posX: autoPositions[npc.id].x,
        posY: autoPositions[npc.id].y,
        maxHp: npc.maxHp ?? npc.currentHp,
      })),
      ...await Promise.all(
        enemies.map(async (e, idx) => {
          const template = this.content.findById('enemies', e.enemyId);
          const pos = autoPositions[e.id];
          return {
            enemyId: e.id,
            initiative: rollInitiative(template.speed) + (modifiers[e.id] ?? 0),
            movementLeft: movementFor(template.speed),
            posX: pos.x,
            posY: pos.y,
          };
        }),
      ),
    ];

    // Todo de una vez: un combate a medias dejaría la partida bloqueada
    const combat = await this.prisma.combat.create({
      data: { campaignId: dto.campaignId, status: 'ACTIVE', ...(pvp ? { pvp: { ...pvpRules(pvp) } } : {}), ...(terrain ? { terrain } : {}), floor: dto.floor || null, ...position, mapZone: dto.site?.zone, mapPlace: dto.site?.place, participants: { createMany: { data: participantsData } } },
    });
    await this.prisma.campaign.update({ where: { id: dto.campaignId }, data: { status: 'COMBAT', defeat: Prisma.DbNull } });

    return this.getCombatState(combat.id);
  }

  /**
   * Refuerzos: personajes, NPC o enemigos que llegan con el combate empezado. Actúan los últimos
   * de la ronda. Los aliados salen junto a los suyos y los enemigos, por el borde. Devuelve sus nombres.
   */
  async reinforce(combatId: string, { characterIds = [], npcIds = [], enemyInstanceIds = [] }: Reinforcements): Promise<string[]> {
    const combat = await this.getCombatState(combatId);
    if (combat.status !== 'ACTIVE') throw new BadRequestException('Este combate ya ha terminado.');
    if (combat.pvp) throw new BadRequestException('No se puede entrar en un combate entre jugadores ya empezado.');
    const [characters, npcs, enemies] = await Promise.all([
      this.prisma.character.findMany({ where: { id: { in: characterIds } } }),
      this.prisma.npcInstance.findMany({ where: { id: { in: npcIds } } }),
      this.prisma.enemyInstance.findMany({ where: { id: { in: enemyInstanceIds } } }),
    ]);
    const arrivals = [
      ...await Promise.all(characters.map(async (c) => ({ ref: { characterId: c.id }, name: c.name, hp: c.currentHp, movement: this.characters.equippedEffects(await this.characters.findById(c.id)).movement, extra: {} }))),
      ...npcs.map((n) => ({ ref: { npcId: n.id }, name: n.name, hp: n.currentHp, movement: movementFor(NPC_STATS.spd), extra: { maxHp: n.maxHp ?? n.currentHp } })),
      ...enemies.map((e) => {
        const template = this.content.findById('enemies', e.enemyId);
        return { ref: { enemyId: e.id }, name: e.displayName ?? (template.name as string), hp: e.currentHp, movement: movementFor(template.speed), extra: {} };
      }),
    ];
    if (arrivals.length === 0) throw new BadRequestException('Elige quién entra en el combate.');
    for (const { name, hp } of arrivals) {
      if (hp === null) throw new BadRequestException(`${name} no combate: ponle vida antes de meterlo.`);
      if (hp <= 0) throw new BadRequestException(`${name} está sin vida: cúralo antes de meterlo en el combate.`);
    }
    const busy = await this.prisma.combatParticipant.findMany({ where: { OR: arrivals.map((a) => a.ref), combat: { status: 'ACTIVE' } } });
    const already = arrivals.find(({ ref }) => busy.some((p) => Object.entries(ref).every(([key, id]) => p[key as 'npcId'] === id)));
    if (already) throw new BadRequestException(`${already.name} ya está en un combate.`);

    const ground = groundOf(this.content, combat);
    const placed = combat.participants.filter((p) => p.posX !== null && p.posY !== null);
    const at = (p: { posX: number | null; posY: number | null }) => ({ x: p.posX!, y: p.posY! });
    const occupied = placed.map(at);
    const party = placed.filter((p) => isPartySide(p));
    const standing = party.filter((p) => (p.character ?? p.npc ?? p.enemy)!.currentHp! > 0);
    const near = placed.find((p) => p.character) ?? placed[0];
    // Por debajo de toda iniciativa: así no se desplaza `turnIndex`
    let initiative = Math.min(...combat.participants.map((p) => p.initiative));
    const data = arrivals.map(({ ref, name, movement, extra }) => {
      const cell = !near ? null : 'enemyId' in ref ? cellToEnter((standing.length > 0 ? standing : [near]).map(at), occupied, ground) : nearestFreeCell(at(near), occupied, ground);
      if (near && !cell) throw new BadRequestException(`No queda ninguna casilla libre para ${name}.`);
      if (cell) occupied.push(cell);
      initiative -= 1;
      return { combatId, ...ref, ...extra, initiative, movementLeft: movement, posX: cell?.x, posY: cell?.y };
    });
    await this.prisma.combatParticipant.createMany({ data });
    return arrivals.map((a) => a.name);
  }

  /**
   * El máster decide que un enemigo se rinde o huye. Cuenta como vencido: da su
   * experiencia, y su botín si se rinde. Deja el mapa con la vida que tenía, que
   * recupera al acabar (`cleanUp`), para que pueda volver a salir en la historia.
   */
  async enemyLeaves(participantId: string, how: WayOut): Promise<{ message: string; combatEnded: CombatOutcome }> {
    if (!Object.keys(WAYS_OUT).includes(how)) throw new BadRequestException('Un enemigo solo puede rendirse o huir.');
    const { combat, enemy, isAlly, combatId } = await this.prisma.combatParticipant.findUniqueOrThrow({
      where: { id: participantId },
      include: { enemy: true, combat: { select: { status: true } } },
    });
    if (combat.status !== 'ACTIVE') throw new BadRequestException('Este combate ya ha terminado.');
    if (!enemy || isAlly) throw new BadRequestException('Solo pueden rendirse o huir los enemigos.');
    if (enemy.currentHp <= 0) throw new BadRequestException('Ese enemigo ya está fuera de combate.');
    await this.prisma.$transaction([
      this.prisma.combatParticipant.update({ where: { id: participantId }, data: { leftAs: how, startHp: enemy.currentHp, posX: null, posY: null } }),
      this.prisma.enemyInstance.update({ where: { id: enemy.id }, data: { currentHp: 0, isAlive: false } }),
      this.prisma.statusEffectInstance.deleteMany({ where: { enemyInstanceId: enemy.id } }),
    ]);
    const name = enemy.displayName ?? this.content.findById('enemies', enemy.enemyId).name;
    return { message: `${name} ${WAYS_OUT[how]}.`, combatEnded: await this.checkAndFinishCombat(combatId) };
  }

  /**
   * Un personaje o un NPC se retira: sale del combate con la vida que tiene, sin
   * experiencia ni parte en lo que pase después. Si no queda ningún personaje, el
   * combate se cierra sin vencedor (`abandoned`); si los que quedan han caído, es una derrota.
   */
  async retreat(participantId: string): Promise<{ message: string; combatEnded: CombatOutcome; abandoned: boolean }> {
    const participant = await this.prisma.combatParticipant.findUnique({ where: { id: participantId }, select: { combatId: true } });
    if (!participant) throw new BadRequestException('Ya no está en el combate.'); // un doble toque
    const { combatId } = participant;
    const combat = await this.getCombatState(combatId);
    if (combat.status !== 'ACTIVE') throw new BadRequestException('Este combate ya ha terminado.');
    if (combat.pvp) throw new BadRequestException('De un combate entre jugadores no se sale a medias: que lo cierre el máster.');
    const at = combat.participants.findIndex((p) => p.id === participantId);
    const { character, npc, characterId, npcId } = combat.participants[at];
    const who = character ?? npc;
    if (!who) throw new BadRequestException('Solo pueden retirarse los personajes y los NPC.');

    const turn = turnAfterLeaving(combat, at, combat.participants.length);
    await this.prisma.$transaction([
      this.prisma.combatParticipant.updateMany({ where: { combatId, guardedById: participantId }, data: { guardedById: null } }),
      this.prisma.combatParticipant.delete({ where: { id: participantId } }),
      this.prisma.statusEffectInstance.deleteMany({ where: characterId ? { characterId } : { npcInstanceId: npcId! } }),
      // Si era su turno, le toca al siguiente, que aún no lo ha empezado
      this.prisma.combat.update({ where: { id: combatId }, data: { ...turn, ...(at === combat.turnIndex ? { turnStarted: false } : {}) } }),
    ]);
    const abandoned = !combat.participants.some((p) => p.character && p.id !== participantId);
    const message = `${who.name} ${(who.currentHp ?? 0) > 0 ? 'se retira del combate' : 'sale del combate inconsciente'}.`;
    return { message, abandoned, combatEnded: abandoned ? null : await this.checkAndFinishCombat(combatId) };
  }

  async getCombatState(combatId: string) {
    const combat = await this.prisma.combat.findUnique({
      where: { id: combatId },
      include: {
        participants: {
          include: {
            character: { include: { statusEffects: true } },
            enemy: { include: { statusEffects: true } },
            npc: { select: NPC_IN_COMBAT },
          },
          orderBy: { id: 'asc' }, // los empates de iniciativa deben ordenarse igual en cada lectura
        },
      },
    });
    if (!combat) throw new NotFoundException('Combate no encontrado.');

    const ordered = sortByInitiative(combat.participants);
    const participants = ordered.map((p) => ({
      ...p,
      /** Estados activos con su nombre, listos para mostrar */
      statuses: (p.character?.statusEffects ?? p.enemy?.statusEffects ?? p.npc?.statusEffects ?? []).map((s) => ({
        id: s.statusId,
        name: this.content.findById('status_effects', s.statusId).name as string,
        remainingTurns: s.remainingTurns,
      })),
    }));
    return { ...combat, participants };
  }

  /** De quién es el turno, sin leer las fichas */
  async currentTurn(combatId: string) {
    const combat = await this.prisma.combat.findUnique({
      where: { id: combatId },
      select: { status: true, round: true, turnIndex: true, participants: { select: { id: true, initiative: true }, orderBy: { id: 'asc' } } },
    });
    if (!combat) throw new NotFoundException('Combate no encontrado.');
    return { status: combat.status, round: combat.round, participantId: sortByInitiative(combat.participants)[combat.turnIndex]?.id };
  }

  async findActiveByCampaign(campaignId: string) {
    const combat = await this.prisma.combat.findFirst({
      where: { campaignId, status: 'ACTIVE' },
      orderBy: { createdAt: 'desc' },
    });
    if (!combat) return null;
    return this.getCombatState(combat.id);
  }

  /** El máster lo cierra a mano. Devuelve null si ya había terminado: puede haber otro combate empezado después */
  async finishCombat(combatId: string, reason?: string) {
    const closed = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.combat.updateMany({
        where: { id: combatId, status: 'ACTIVE' },
        data: { status: 'FINISHED', finishedAt: new Date() },
      });
      if (count === 0) return null;
      const found = await tx.combat.findUniqueOrThrow({ where: { id: combatId } });
      const rules = found.pvp as unknown as PvpRules | null;
      const summary = rules ? recoverySummary(rules) : reason;
      const combat = summary ? await tx.combat.update({ where: { id: combatId }, data: { summary } }) : found;
      await tx.campaign.update({ where: { id: combat.campaignId }, data: { status: 'EXPLORATION' } });
      await this.cleanUp(tx, combatId);
      return { combat, restored: await restoreDuelists(tx, { id: combatId }) };
    });
    if (!closed) return null;
    for (const id of closed.restored) await this.characters.clampVitals(id);
    return closed.combat;
  }

  /** Al terminar un combate se van los estados alterados y las criaturas invocadas */
  private async cleanUp(db: Prisma.TransactionClient, combatId: string) {
    const participants = await db.combatParticipant.findMany({ where: { combatId } });
    const characterIds = participants.flatMap((p) => p.characterId ?? []);
    const enemyIds = participants.flatMap((p) => p.enemyId ?? []);
    const npcIds = participants.flatMap((p) => p.npcId ?? []);
    await db.statusEffectInstance.deleteMany({
      where: { OR: [{ characterId: { in: characterIds } }, { enemyInstanceId: { in: enemyIds } }, { npcInstanceId: { in: npcIds } }] },
    });

    // Quien se rindió o huyó sigue vivo en la campaña
    for (const { enemyId, startHp } of participants.filter((p) => p.leftAs && !p.isSummon)) {
      await db.enemyInstance.update({ where: { id: enemyId! }, data: { currentHp: startHp!, isAlive: true } });
    }

    const summoned = participants.filter((p) => p.isSummon);
    await db.combatParticipant.deleteMany({ where: { id: { in: summoned.map((p) => p.id) } } });
    await db.enemyInstance.deleteMany({ where: { id: { in: summoned.flatMap((p) => p.enemyId ?? []) } } });
  }

  /**
   * Comprueba si el combate ha terminado (victoria o derrota) y lo cierra
   * automáticamente, repartiendo XP en caso de victoria.
   *
   * Se mira después de cada golpe y casi siempre sigue: por eso primero se lee
   * solo la vida, y la transacción que lo cierra se abre si de verdad acaba.
   */
  async checkAndFinishCombat(combatId: string): Promise<CombatOutcome> {
    if (!(await this.isDecided(combatId))) return null;
    const { outcome, rewards, restored } = await this.closeIfDecided(combatId);
    for (const id of restored) await this.characters.clampVitals(id);
    for (const reward of rewards) await this.characters.announceXp(reward);
    return outcome;
  }

  private async isDecided(combatId: string): Promise<boolean> {
    const hp = { select: { currentHp: true } } as const;
    const { pvp, participants } = await this.prisma.combat.findUniqueOrThrow({
      where: { id: combatId },
      select: { pvp: true, participants: { select: { team: true, isAlly: true, startHp: true, damageSinceTurn: true, character: hp, enemy: hp, npc: hp } } },
    });
    return combatOutcome(participants, endsAtFirstBlood(pvp)) !== null;
  }

  /** Cierra el combate si un bando ha caído y entrega la XP, todo o nada: si el servidor se para en medio, se repite entero al volver */
  private closeIfDecided(combatId: string): Promise<{ outcome: CombatOutcome; rewards: XpGrant[]; restored: string[] }> {
    const undecided = { outcome: null, rewards: [], restored: [] };
    // Usar transaction para garantizar atomicidad
    return this.prisma.$transaction(async (tx) => {
      const combat = await tx.combat.findUnique({
        where: { id: combatId },
        include: { campaign: { select: { code: true } }, participants: { include: { character: true, enemy: true, npc: true } } },
      });

      if (!combat || combat.status !== 'ACTIVE') return undecided;

      const characterParticipants = combat.participants.filter((p) => p.character);

      const outcome = combatOutcome(combat.participants, endsAtFirstBlood(combat.pvp));
      if (!outcome) return undecided;

      // Condicional en la propia escritura: si dos acciones acaban el combate a la vez, solo una reparte XP
      const { count } = await tx.combat.updateMany({
        where: { id: combatId, status: 'ACTIVE' },
        data: { status: 'FINISHED', finishedAt: new Date(), outcome },
      });
      if (count === 0) return undecided;
      await tx.campaign.update({
        where: { id: combat.campaignId },
        data: { status: 'EXPLORATION' },
      });
      await this.cleanUp(tx, combatId);
      if (outcome === 'defeat') {
        // El máster elige cómo sigue la historia (campaigns/defeat.service.ts)
        const foes = [...new Set(combat.participants.filter((p) => p.enemy && !p.isSummon && !p.isAlly).map((p) => this.content.findById('enemies', p.enemy!.enemyId).category as string))];
        await tx.campaign.update({ where: { id: combat.campaignId }, data: { defeat: { combatId, foes, zone: combat.mapZone, place: combat.mapPlace, defeatId: null, since: new Date().toISOString() } } });
        return { outcome, rewards: [], restored: [] };
      }
      if (outcome === 'pvp') return this.settlePvp(tx, combat);

      const rivals = combat.participants.filter((p) => p.enemy && !p.isSummon).map((p) => ({ fled: p.leftAs === 'fled', enemy: this.content.findById('enemies', p.enemy!.enemyId) }));
      const beaten = rivals.map((r) => r.enemy);
      const totalXp = beaten.reduce((sum, enemy) => sum + (enemy.xpReward ?? 0), 0);
      // Solo entre quienes están: un desconectado no recibe experiencia, y un caído sí. Si no queda nadie, entre todos
      const members = characterParticipants.map((p) => p.character!);
      const { rewarded, absent, kept } = xpReceivers(members, (c) => this.rooms.isPresent(combat.campaign.code, c.ownerId));
      const share = totalXp > 0 && rewarded.length > 0 ? Math.max(1, Math.round(totalXp / rewarded.length)) : 0;
      const rewards: XpGrant[] = [];
      // Mismo camino que la XP del máster: da puntos de atributo y de habilidad
      if (share > 0) for (const c of rewarded) rewards.push(await this.characters.grantXp(tx, c.id, share));
      // Quien huye se lleva lo suyo. El botín queda pendiente: lo reparte el máster (economy/loot.service.ts)
      const loot = rollLoot(rivals.filter((r) => !r.fled).map((r) => r.enemy), this.content.findAll('loot'));
      const found = isEmpty(loot) ? '' : ` Botín: ${describeSpoils(loot, (id) => this.content.findById('items', id).name)}. Lo reparte el máster.`;
      const summary = (rewardSummary(share, rewarded.map((c) => c.name), absent.map((c) => c.name), kept) + found).trim();
      await tx.combat.update({ where: { id: combatId }, data: { summary, ...(found ? { loot: { ...loot } } : {}) } });
      return { outcome, rewards, restored: [] };
    });
  }

  /** Final de un combate entre jugadores: devuelve la vida, si toca, y premia a los ganadores (`teamsAhead`), caídos incluidos */
  private async settlePvp(
    tx: Prisma.TransactionClient,
    combat: Prisma.CombatGetPayload<{ include: { campaign: { select: { code: true } }; participants: { include: { character: true; enemy: true; npc: true } } } }>,
  ) {
    const rules = combat.pvp as unknown as PvpRules;
    const teams = teamsAhead(combat.participants, endsAtFirstBlood(rules)).sort((a, b) => a - b);
    const winners = combat.participants.filter((p) => teams.includes(p.team!) && p.character).map((p) => p.character!);
    const isHere = (c: (typeof winners)[number]) => this.rooms.isPresent(combat.campaign.code, c.ownerId);
    const { rewarded, absent, kept } = xpReceivers(winners, isHere, combat.participants.some((p) => p.character && isHere(p.character)));

    // Antes que la experiencia: si con ella sube de nivel, la vida que gana se suma a la recuperada
    const restored = await restoreDuelists(tx, { id: combat.id });
    const rewards: XpGrant[] = [];
    if (rules.xpPrize > 0) for (const c of rewarded) rewards.push(await this.characters.grantXp(tx, c.id, rules.xpPrize));

    const names = (list: { name: string }[]) => list.map((c) => c.name);
    const summary = pvpSummary(rules, winners.length > 0 ? { teams, names: names(winners) } : null, names(rewarded), names(absent), kept);
    await tx.combat.update({ where: { id: combat.id }, data: { summary } });
    return { outcome: 'pvp' as const, rewards, restored };
  }
}

import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CombatLifecycleService, CombatOutcome, CombatState } from './combat-lifecycle.service';
import { StatusEffectsService, StatusEffectTick } from './status-effects.service';
import { EnemyAiService, EnemyTurnSummary } from './enemy-ai.service';
import { endsAtFirstBlood } from './combat.pvp';
import { NPC_STATS, combatOutcome, participantHp } from './combat.sides';
import { Combatant, Field, groundOf, loadField } from './combat.field';
import { CoreStats, sortByInitiative } from './combat.formulas';
import { StatusOwner } from './status-effects.util';
import { CharactersService } from '../characters/characters.service';
import { ContentService } from '../content/content.service';
import { RoomService } from '../realtime/room.service';
import { Countdown, countdownNotice } from './combat.objectives';
import { canStillSave, describeDeathSave, rollDeathSave, standUpHp } from './combat.death';
import { combineStatuses, perTurnAmount, turnMovement } from './combat.status';

/** Lo que hace falta para saber de quién es el turno, venga de donde venga lo leído */
type Turns = Field | CombatState;
type Fighter = Turns['participants'][number];
/** Cómo queda el mapa tras el turno de alguien: la web los enseña de uno en uno aunque lleguen juntos */
export interface TurnStep {
  participantId: string;
  round: number;
  /** Lo contado con `order` menor que esto ya ha pasado */
  upTo: number;
  board: Record<string, { hp: number; x: number | null; y: number | null }>;
}
type Campaign = { code: string; masterId: string };
/** Quién está delante: el máster, y los participantes cuyo jugador lo está. `keepsTurn`: a quién se le espera todavía en su turno */
type Table = { master: boolean; players: Set<string>; keepsTurn: (p: Fighter) => boolean };

@Injectable()
export class CombatTurnService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycle: CombatLifecycleService,
    private readonly statusEffects: StatusEffectsService,
    private readonly enemyAi: EnemyAiService,
    private readonly content: ContentService,
    private readonly characters: CharactersService,
    private readonly rooms: RoomService,
  ) {}

  /** Termina el turno actual y juega los de los enemigos hasta que le toque a un jugador */
  async endTurn(combatId: string) {
    const field = await this.readField(combatId);
    return this.playFrom(field.status === 'ACTIVE' ? await this.advanceTurnPointer(field) : field);
  }

  /** El combate entero, con los participantes en su orden de turno */
  private async readField(combatId: string): Promise<Field> {
    const field = await loadField(this.prisma, combatId);
    return { ...field, participants: sortByInitiative(field.participants) };
  }

  /**
   * Resuelve turnos desde el actual (incluido) hasta que le toque a un
   * personaje en pie, o a un NPC que lleva el máster, o termine el combate. Se usa al terminar un turno, al
   * empezar el combate (puede ganar la iniciativa un enemigo) y para retomar
   * uno que se quedó a medias: el turno que ya había empezado no se empieza otra vez.
   */
  async playUntilCharacterTurn(combatId: string) {
    return this.playFrom(await this.readField(combatId));
  }

  private async playFrom(combat: Field) {
    const combatId = combat.id;
    const turnLog: EnemyTurnSummary[] = [];
    const statusLog: StatusEffectTick[] = [];
    const steps: TurnStep[] = [];
    const nextOrder = () => turnLog.length + statusLog.length;
    let combatEnded: CombatOutcome = null;

    const campaign = await this.campaignOf(combat);
    // Sobra para varias rondas de aturdidos y ausentes; solo evita un bucle infinito
    let safety = combat.participants.length * 20;
    while (combat.status === 'ACTIVE' && safety-- > 0) {
      // Al acabar un turno se puede haber ido la última criatura invocada por los enemigos
      if (combatOutcome(combat.participants, endsAtFirstBlood(combat.pvp))) {
        combatEnded = await this.lifecycle.checkAndFinishCombat(combatId);
        break;
      }
      const current = combat.participants[combat.turnIndex];
      const ticksBefore = statusLog.length;
      const toldBefore = nextOrder();
      const { round } = combat;

      // Empieza una ronda: puede ser la de la cuenta atrás
      const countdown = combat.countdown as unknown as Countdown | null;
      const due = combat.turnIndex === 0 && !combat.turnStarted && countdownNotice(countdown, round);
      if (due) {
        statusLog.push({ ...this.notice(due), round, order: nextOrder() });
        await this.prisma.combat.update({ where: { id: combatId }, data: { countdown: { ...countdown!, told: true } } });
      }

      if (current) {
        const table = this.whoIsHere(combat, campaign);
        const playedByAi = this.isPlayedByAi(combat, current, table);
        const { hp, canPlay, ticks } = combat.turnStarted
          ? { hp: participantHp(current), canPlay: !(playedByAi && current.usedMainAction), ticks: [] }
          : await this.beginTurn(combat, current, playedByAi);
        for (const tick of ticks) statusLog.push({ ...tick, round, order: nextOrder() });

        if (hp > 0 && !playedByAi && canPlay) {
          if (!this.shouldSkipAbsent(combat, current, table)) break;
          statusLog.push({ ...this.notice(`${current.character!.name} no tiene conexión: pasa su turno.`), round, order: nextOrder() });
        }
        if (hp > 0 && playedByAi) {
          if (current.npc?.controlledByMaster) {
            statusLog.push({ ...this.notice(`El máster no tiene conexión: ${current.npc.name} ${canPlay ? 'actúa por su cuenta' : 'termina su turno'}.`), round, order: nextOrder() });
          }
          // Si sus estados han cambiado algo al empezar, lo leído ya no vale
          const field = ticks.length > 0 ? undefined : combat;
          const summary = !canPlay ? null : current.enemy
            ? await this.enemyAi.resolveEnemyTurn(combatId, current.id, field)
            : await this.enemyAi.resolveNpcTurn(combatId, current.id, field);
          if (summary) {
            turnLog.push({ ...summary, round, order: nextOrder() });
            combatEnded = summary.combatEnded ?? combatEnded;
          }
        }
      }

      // Un estado alterado también puede derribar al último de un bando; los golpes ya lo han mirado
      if (statusLog.length > ticksBefore) combatEnded = combatEnded ?? (await this.lifecycle.checkAndFinishCombat(combatId));
      if (combatEnded) break;
      combat = await this.advanceTurnPointer(combat);
      if (current && nextOrder() > toldBefore) steps.push({ participantId: current.id, round, upTo: nextOrder(), board: this.boardOf(combat) });
    }

    const state = await this.lifecycle.getCombatState(combatId);
    // Al acabar el combate se borran las criaturas invocadas, y `steps` las sigue nombrando
    const gone = combatEnded ? combat.participants.filter((p) => !state.participants.some((q) => q.id === p.id)).map((p) => ({ ...p, statuses: [] })) : [];
    return { ...state, turnLog, statusLog, steps, gone, combatEnded };
  }

  private boardOf(combat: Field): TurnStep['board'] {
    return Object.fromEntries(combat.participants.map((p) => [p.id, { hp: participantHp(p), x: p.posX, y: p.posY }]));
  }

  /** Repone sus acciones y aplica sus estados. `canPlay` es false si pierde el turno */
  private async beginTurn(field: Field, current: Combatant, playedByAi: boolean) {
    const { id: combatId, pvp, participants } = field;
    const equipped = current.character ? this.characters.equippedEffects(current.character) : undefined; // la velocidad y la regeneración, con el equipo puesto
    await this.startTurn(current, participants, equipped);
    let hp = participantHp(current);
    let canPlay = hp > 0;
    let ticks: StatusEffectTick[] = [];
    if (hp > 0) {
      const status = await this.statusEffects.processTurnStart(
        this.ownerOf(current),
        { hp, maxHp: this.maxHpOf(current), regeneration: equipped?.regeneration, terrain: this.burningUnder(field, current) },
        playedByAi,
        this.statusesOf(current),
      );
      const targetName = current.character?.name ?? current.enemy?.displayName ?? current.npc?.name;
      ticks = status.ticks.map((tick) => ({ ...tick, targetName }));
      hp = status.hpAfter;
      canPlay = hp > 0 && !status.skipTurn;
      if (status.blocksMainAction || status.skipTurn) {
        await this.prisma.combatParticipant.update({ where: { id: current.id }, data: { usedMainAction: true } });
      }
    } else if (current.character && !pvp && canStillSave(current)) {
      const save = await this.rollDeathSave(current);
      hp = save.hp; // si se levanta, actúa a partir de su próximo turno
      ticks = [save.tick];
    }
    await this.prisma.combat.update({ where: { id: combatId }, data: { turnStarted: true } });
    return { hp, canPlay, ticks };
  }

  /** El terreno que hace daño a quien empieza el turno encima, y cuánto */
  private burningUnder(field: Field, p: Combatant): { name: string; amount: number } | undefined {
    const terrain = p.posX === null || p.posY === null ? undefined : groundOf(this.content, field, p).harm({ x: p.posX, y: p.posY });
    return terrain && { name: terrain.name, amount: perTurnAmount(terrain.damage!, this.maxHpOf(p)) };
  }

  /** Un caído tira para levantarse. Entre jugadores no: su combate se decide por quién cae */
  private async rollDeathSave(p: Combatant): Promise<{ hp: number; tick: StatusEffectTick }> {
    const save = rollDeathSave(p);
    const hp = save.standsUp ? standUpHp(this.maxHpOf(p)) : 0;
    const { deathSuccesses, deathFailures } = save.standsUp ? { deathSuccesses: 0, deathFailures: 0 } : save;
    await this.prisma.combatParticipant.update({ where: { id: p.id }, data: { deathSuccesses, deathFailures } });
    if (save.standsUp) await this.prisma.character.update({ where: { id: p.characterId! }, data: { currentHp: hp, isAlive: true } });
    return { hp, tick: this.notice(describeDeathSave(p.character!.name, save, hp)) };
  }

  /**
   * Continúa el combate si el turno actual no lo va a jugar nadie: quien lo
   * tenía ha caído, o se ha ido y hay otro jugador esperando, o el servidor se
   * paró antes de resolverlo. Devuelve null si no hacía falta. `state`: el
   * combate, si quien llama lo acaba de leer.
   */
  async passBlockedTurn(combatId: string, state?: CombatState) {
    const combat = state ?? (await this.lifecycle.getCombatState(combatId));
    const current = combat.participants[combat.turnIndex];
    if (combat.status !== 'ACTIVE' || !current) return null;
    if (combatOutcome(combat.participants, endsAtFirstBlood(combat.pvp))) {
      // El último cayó, pero no se llegó a cerrar ni a repartir la experiencia
      const combatEnded = await this.lifecycle.checkAndFinishCombat(combatId);
      return { ...(await this.lifecycle.getCombatState(combatId)), turnLog: [], statusLog: [], steps: [], combatEnded };
    }
    const table = this.whoIsHere(combat, await this.campaignOf(combat));
    if (!combat.turnStarted || this.isPlayedByAi(combat, current, table)) return this.playUntilCharacterTurn(combatId);
    if (participantHp(current) <= 0) return this.endTurn(combatId);
    if (!this.shouldSkipAbsent(combat, current, table)) return null;

    const next = await this.endTurn(combatId);
    return { ...next, statusLog: [{ ...this.notice(`${current.character!.name} no tiene conexión: pasa su turno.`), order: -1 }, ...next.statusLog] };
  }

  private campaignOf(combat: Pick<Field, 'campaignId'>): Promise<Campaign> {
    return this.prisma.campaign.findUniqueOrThrow({ where: { id: combat.campaignId }, select: { code: true, masterId: true } });
  }

  /** Quién sigue en la partida, contando el margen de un corte breve */
  private whoIsHere(combat: Turns, { code, masterId }: Campaign): Table {
    return {
      master: this.rooms.keepsTurn(code, masterId),
      players: new Set(combat.participants.filter((p) => p.character && this.rooms.isPresent(code, p.character.ownerId)).map((p) => p.id)),
      keepsTurn: (p) => this.rooms.keepsTurn(code, p.character!.ownerId),
    };
  }

  /** Hay un jugador en pie y conectado, aparte del que tiene el turno, esperando el suyo */
  private isSomeoneWaiting(combat: Turns, current: Fighter, table: Table): boolean {
    return combat.participants.some((p) => p.id !== current.id && participantHp(p) > 0 && table.players.has(p.id));
  }

  /** Los enemigos y los NPC que se juegan solos; también los del máster si se ha ido y alguien espera */
  private isPlayedByAi(combat: Turns, current: Fighter, table: Table): boolean {
    if (current.enemy) return true;
    if (!current.npc) return false;
    return !current.npc.controlledByMaster || (!table.master && this.isSomeoneWaiting(combat, current, table));
  }

  /** Un ausente no bloquea a los demás; pero si no queda nadie más en pie y conectado, se le espera */
  private shouldSkipAbsent(combat: Turns, current: Fighter, table: Table): boolean {
    return !!current.character && !table.keepsTurn(current) && this.isSomeoneWaiting(combat, current, table);
  }

  private notice(text: string): StatusEffectTick {
    return { type: 'notice', text, effectName: '', hpBefore: 0, hpAfter: 0 };
  }

  private ownerOf(p: Combatant): StatusOwner {
    if (p.characterId) return { characterId: p.characterId };
    return p.npcId ? { npcInstanceId: p.npcId } : { enemyInstanceId: p.enemyId! };
  }

  private statusesOf(p: Combatant) {
    return (p.character ?? p.enemy ?? p.npc)?.statusEffects ?? [];
  }

  private maxHpOf(p: Combatant): number {
    if (p.character) return this.characters.maxVitals(p.character).hp;
    return p.enemy ? this.content.findById('enemies', p.enemy.enemyId).hp : (p.maxHp ?? participantHp(p));
  }

  /** `before`: el combate como estaba al empezar el turno que acaba. Se lee después, porque en él puede haber entrado alguien */
  private async advanceTurnPointer(before: Field): Promise<Field> {
    const ending = before.participants[before.turnIndex];
    if (ending) await this.finishTurn(ending);
    const combat = await this.readField(before.id);

    const nextIndex = (combat.turnIndex + 1) % combat.participants.length;
    const nextRound = nextIndex === 0 ? combat.round + 1 : combat.round;

    const turn = { turnIndex: nextIndex, round: nextRound, turnStarted: false };
    await this.prisma.combat.update({ where: { id: combat.id }, data: turn });
    return { ...combat, ...turn };
  }

  /** Repone las acciones y el movimiento, contando los estados que aceleran o frenan */
  private async startTurn(p: Combatant, participants: Combatant[], equipped?: { stats: CoreStats; extraMovement: number }) {
    const traits = combineStatuses(this.statusesOf(p).map((s) => this.content.findById('status_effects', s.statusId)));
    const speed = equipped?.stats.spd ?? (p.enemy ? this.content.findById('enemies', p.enemy.enemyId).speed : NPC_STATS.spd);
    const data = {
      usedMainAction: false,
      usedSecondaryAction: false,
      movementLeft: turnMovement(speed, traits, equipped?.extraMovement),
      damageSinceTurn: 0,
      // En pie otra vez: si vuelve a caer, empieza la cuenta de cero
      ...(participantHp(p) > 0 ? { deathSuccesses: 0, deathFailures: 0 } : {}),
    };
    await this.prisma.combatParticipant.update({ where: { id: p.id }, data });
    Object.assign(p, data); // la IA juega este turno con lo ya leído
    // Deja de proteger a quien protegía desde su turno anterior
    const guarded = participants.filter((other) => other.guardedById === p.id);
    if (guarded.length === 0) return;
    await this.prisma.combatParticipant.updateMany({ where: { combatId: p.combatId, guardedById: p.id }, data: { guardedById: null } });
    for (const other of guarded) other.guardedById = null;
  }

  /** Caducan los estados agotados y se va la criatura invocada que ha cumplido su tiempo */
  private async finishTurn(p: Combatant) {
    if (this.statusesOf(p).length > 0) await this.statusEffects.expire(this.ownerOf(p));

    if (p.summonTurnsLeft === null || !p.enemyId) return;
    const left = p.summonTurnsLeft - 1;
    await this.prisma.combatParticipant.update({
      where: { id: p.id },
      data: left > 0 ? { summonTurnsLeft: left } : { summonTurnsLeft: 0, posX: null, posY: null },
    });
    if (left <= 0) await this.prisma.enemyInstance.update({ where: { id: p.enemyId }, data: { currentHp: 0, isAlive: false } });
  }
}

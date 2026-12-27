import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CombatLifecycleService, CombatOutcome } from './combat-lifecycle.service';
import { StatusEffectsService, StatusEffectTick } from './status-effects.service';
import { EnemyAiService, EnemyTurnSummary } from './enemy-ai.service';
import { NPC_STATS, combatOutcome, participantHp } from './combat.sides';
import { StatusOwner } from './status-effects.util';
import { CharactersService } from '../characters/characters.service';
import { ContentService } from '../content/content.service';
import { RoomService } from '../realtime/room.service';
import { canStillSave, describeDeathSave, rollDeathSave, standUpHp } from './combat.death';
import { combineStatuses, turnMovement } from './combat.status';

type CombatState = Awaited<ReturnType<CombatLifecycleService['getCombatState']>>;
type CombatParticipantState = CombatState['participants'][number];
/** Quién está delante: el máster, y los participantes cuyo jugador lo está */
type Table = { master: boolean; players: Set<string> };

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
    const combat = await this.lifecycle.getCombatState(combatId);
    if (combat.status === 'ACTIVE') await this.advanceTurnPointer(combatId);
    return this.playUntilCharacterTurn(combatId);
  }

  /**
   * Resuelve turnos desde el actual (incluido) hasta que le toque a un
   * personaje en pie, o a un NPC que lleva el máster, o termine el combate. Se usa al terminar un turno, al
   * empezar el combate (puede ganar la iniciativa un enemigo) y para retomar
   * uno que se quedó a medias: el turno que ya había empezado no se empieza otra vez.
   */
  async playUntilCharacterTurn(combatId: string) {
    const turnLog: EnemyTurnSummary[] = [];
    const statusLog: StatusEffectTick[] = [];
    const nextOrder = () => turnLog.length + statusLog.length;
    let combatEnded: CombatOutcome = null;

    let combat = await this.lifecycle.getCombatState(combatId);
    // Sobra para varias rondas de aturdidos y ausentes; solo evita un bucle infinito
    let safety = combat.participants.length * 20;
    while (combat.status === 'ACTIVE' && safety-- > 0) {
      // Al acabar un turno se puede haber ido la última criatura invocada por los enemigos
      if (combatOutcome(combat.participants)) {
        combatEnded = await this.lifecycle.checkAndFinishCombat(combatId);
        break;
      }
      const current = combat.participants[combat.turnIndex];

      if (current) {
        const table = await this.whoIsHere(combat);
        const playedByAi = this.isPlayedByAi(combat, current, table);
        const { hp, canPlay, ticks } = combat.turnStarted
          ? { hp: participantHp(current), canPlay: !(playedByAi && current.usedMainAction), ticks: [] }
          : await this.beginTurn(combat, current, playedByAi);
        for (const tick of ticks) statusLog.push({ ...tick, order: nextOrder() });

        if (hp > 0 && !playedByAi && canPlay) {
          if (!this.shouldSkipAbsent(combat, current, table)) break;
          statusLog.push({ ...this.notice(`${current.character!.name} no está conectado: pasa su turno.`), order: nextOrder() });
        }
        if (hp > 0 && playedByAi) {
          if (current.npc?.controlledByMaster) {
            statusLog.push({ ...this.notice(`El máster no está conectado: ${current.npc.name} ${canPlay ? 'actúa por su cuenta' : 'termina su turno'}.`), order: nextOrder() });
          }
          const summary = !canPlay ? null : current.enemy
            ? await this.enemyAi.resolveEnemyTurn(combatId, current.id)
            : await this.enemyAi.resolveNpcTurn(combatId, current.id);
          if (summary) {
            turnLog.push({ ...summary, order: nextOrder() });
            combatEnded = summary.combatEnded ?? combatEnded;
          }
        }
      }

      // Un estado alterado también puede derribar al último de un bando
      combatEnded = combatEnded ?? (await this.lifecycle.checkAndFinishCombat(combatId));
      if (combatEnded) break;
      combat = await this.advanceTurnPointer(combatId);
    }

    return { ...(await this.lifecycle.getCombatState(combatId)), turnLog, statusLog, combatEnded };
  }

  /** Repone sus acciones y aplica sus estados. `canPlay` es false si pierde el turno */
  private async beginTurn({ id: combatId, pvp }: CombatState, current: CombatParticipantState, playedByAi: boolean) {
    await this.startTurn(current);
    let hp = participantHp(current);
    let canPlay = hp > 0;
    let ticks: StatusEffectTick[] = [];
    if (hp > 0) {
      const status = await this.statusEffects.processTurnStart(this.ownerOf(current), await this.vitalsOf(current), playedByAi);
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

  /** Un caído tira para levantarse. Entre jugadores no: su combate se decide por quién cae */
  private async rollDeathSave(p: CombatParticipantState): Promise<{ hp: number; tick: StatusEffectTick }> {
    const save = rollDeathSave(p);
    const hp = save.standsUp ? standUpHp(await this.characters.getMaxHp(p.characterId!)) : 0;
    const { deathSuccesses, deathFailures } = save.standsUp ? { deathSuccesses: 0, deathFailures: 0 } : save;
    await this.prisma.combatParticipant.update({ where: { id: p.id }, data: { deathSuccesses, deathFailures } });
    if (save.standsUp) await this.prisma.character.update({ where: { id: p.characterId! }, data: { currentHp: hp, isAlive: true } });
    return { hp, tick: this.notice(describeDeathSave(p.character!.name, save, hp)) };
  }

  /**
   * Continúa el combate si el turno actual no lo va a jugar nadie: quien lo
   * tenía ha caído, o se ha ido y hay otro jugador esperando, o el servidor se
   * paró antes de resolverlo. Devuelve null si no hacía falta.
   */
  async passBlockedTurn(combatId: string) {
    const combat = await this.lifecycle.getCombatState(combatId);
    const current = combat.participants[combat.turnIndex];
    if (combat.status !== 'ACTIVE' || !current) return null;
    if (combatOutcome(combat.participants)) {
      // El último cayó, pero no se llegó a cerrar ni a repartir la experiencia
      const combatEnded = await this.lifecycle.checkAndFinishCombat(combatId);
      return { ...(await this.lifecycle.getCombatState(combatId)), turnLog: [], statusLog: [], combatEnded };
    }
    const table = await this.whoIsHere(combat);
    if (!combat.turnStarted || this.isPlayedByAi(combat, current, table)) return this.playUntilCharacterTurn(combatId);
    if (participantHp(current) <= 0) return this.endTurn(combatId);
    if (!this.shouldSkipAbsent(combat, current, table)) return null;

    const state = await this.endTurn(combatId);
    return { ...state, statusLog: [{ ...this.notice(`${current.character!.name} no está conectado: pasa su turno.`), order: -1 }, ...state.statusLog] };
  }

  /** Quién sigue en la partida, contando el margen de un corte breve */
  private async whoIsHere(combat: CombatState): Promise<Table> {
    const { code, masterId } = await this.prisma.campaign.findUniqueOrThrow({ where: { id: combat.campaignId }, select: { code: true, masterId: true } });
    return {
      master: this.rooms.isPresent(code, masterId),
      players: new Set(combat.participants.filter((p) => p.character && this.rooms.isPresent(code, p.character.ownerId)).map((p) => p.id)),
    };
  }

  /** Hay un jugador en pie y conectado, aparte del que tiene el turno, esperando el suyo */
  private isSomeoneWaiting(combat: CombatState, current: CombatParticipantState, table: Table): boolean {
    return combat.participants.some((p) => p.id !== current.id && participantHp(p) > 0 && table.players.has(p.id));
  }

  /** Los enemigos y los NPC que se juegan solos; también los del máster si se ha ido y alguien espera */
  private isPlayedByAi(combat: CombatState, current: CombatParticipantState, table: Table): boolean {
    if (current.enemy) return true;
    if (!current.npc) return false;
    return !current.npc.controlledByMaster || (!table.master && this.isSomeoneWaiting(combat, current, table));
  }

  /** Un ausente no bloquea a los demás; pero si no queda nadie más en pie y conectado, se le espera */
  private shouldSkipAbsent(combat: CombatState, current: CombatParticipantState, table: Table): boolean {
    return !!current.character && !table.players.has(current.id) && this.isSomeoneWaiting(combat, current, table);
  }

  private notice(text: string): StatusEffectTick {
    return { type: 'notice', text, effectName: '', hpBefore: 0, hpAfter: 0 };
  }

  private ownerOf(p: CombatParticipantState): StatusOwner {
    if (p.characterId) return { characterId: p.characterId };
    return p.npcId ? { npcInstanceId: p.npcId } : { enemyInstanceId: p.enemyId! };
  }

  private async vitalsOf(p: CombatParticipantState): Promise<{ hp: number; maxHp: number; regeneration?: number }> {
    const hp = participantHp(p);
    if (p.characterId) {
      const { regeneration } = await this.characters.getEquippedEffects(p.characterId);
      return { hp, maxHp: await this.characters.getMaxHp(p.characterId), regeneration };
    }
    return { hp, maxHp: p.enemy ? this.content.findById('enemies', p.enemy.enemyId).hp : (p.maxHp ?? hp) };
  }

  private async advanceTurnPointer(combatId: string) {
    const combat = await this.lifecycle.getCombatState(combatId);
    const ending = combat.participants[combat.turnIndex];
    if (ending) await this.finishTurn(ending);

    const nextIndex = (combat.turnIndex + 1) % combat.participants.length;
    const nextRound = nextIndex === 0 ? combat.round + 1 : combat.round;

    await this.prisma.combat.update({
      where: { id: combatId },
      data: { turnIndex: nextIndex, round: nextRound, turnStarted: false },
    });

    return this.lifecycle.getCombatState(combatId);
  }

  /** Repone las acciones y el movimiento, contando los estados que aceleran o frenan */
  private async startTurn(p: CombatParticipantState) {
    const statuses = p.character?.statusEffects ?? p.enemy?.statusEffects ?? p.npc?.statusEffects ?? [];
    const traits = combineStatuses(statuses.map((s) => this.content.findById('status_effects', s.statusId)));
    const speed = p.character
      ? (await this.characters.getEffectiveStats(p.character.id)).spd // con el equipo puesto
      : p.enemy
        ? this.content.findById('enemies', p.enemy.enemyId).speed
        : NPC_STATS.spd;
    await this.prisma.combatParticipant.update({
      where: { id: p.id },
      data: {
        usedMainAction: false,
        usedSecondaryAction: false,
        movementLeft: turnMovement(speed, traits),
        // En pie otra vez: si vuelve a caer, empieza la cuenta de cero
        ...(participantHp(p) > 0 ? { deathSuccesses: 0, deathFailures: 0 } : {}),
      },
    });
    // Deja de proteger a quien protegía desde su turno anterior
    await this.prisma.combatParticipant.updateMany({ where: { combatId: p.combatId, guardedById: p.id }, data: { guardedById: null } });
  }

  /** Caducan los estados agotados y se va la criatura invocada que ha cumplido su tiempo */
  private async finishTurn(p: CombatParticipantState) {
    await this.statusEffects.expire(this.ownerOf(p));

    if (p.summonTurnsLeft === null || !p.enemyId) return;
    const left = p.summonTurnsLeft - 1;
    await this.prisma.combatParticipant.update({
      where: { id: p.id },
      data: left > 0 ? { summonTurnsLeft: left } : { summonTurnsLeft: 0, posX: null, posY: null },
    });
    if (left <= 0) await this.prisma.enemyInstance.update({ where: { id: p.enemyId }, data: { currentHp: 0, isAlive: false } });
  }
}

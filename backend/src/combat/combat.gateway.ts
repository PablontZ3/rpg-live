import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { OnEvent } from '@nestjs/event-emitter';
import { BadRequestException, HttpException, UseGuards } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { CombatService } from './combat.service';
import { CombatOutcome, CombatState, WayOut } from './combat-lifecycle.service';
import { ObjectiveSetup } from './combat.objectives';
import { CombatLogEvent, trimAction } from './combat.log';
import { ABSENT_AFTER_MS, RoomService } from '../realtime/room.service';
import { WsJwtGuard } from '../realtime/ws-jwt.guard';
import { badInputMessage } from '../common/bad-input';
import { AccessService } from '../access/access.service';
import { GameLockService } from '../realtime/game-lock.service';
import { authenticateAndJoinRoom } from '../realtime/socket-auth.util';
import { StartCombatDto, UseSkillDto, MoveDto, EndTurnDto, BasicAttackDto, GuardDto } from './dto/combat-events.dto';
import { PrismaService } from '../prisma.service';
import { ItemUsedEvent } from './events/item-used.event';
import { CharactersService } from '../characters/characters.service';
import { isStaleTurn } from './combat.formulas';

const RETRY_UNBLOCK_MS = 5000;

/**
 * CombatGateway
 * ---------------------------------------------------------------------------
 * Namespace dedicado (/combat) para no mezclar tráfico de combate con chat o
 * narrativa. Todos los eventos de combate se emiten a la room de campaña
 * completa (`campaign:<code>`) para que Pantalla General, Jugadores y Máster
 * reciban el mismo estado a la vez. `handleConnection` une el socket a esa
 * room automáticamente (ver realtime/socket-auth.util.ts).
 *
 * WsJwtGuard solo valida identidad: cada evento comprueba con AccessService que
 * el usuario dirige esa campaña o actúa con su propio personaje, y difunde a la
 * sala del combate real, nunca a la que diga el cliente.
 */
@WebSocketGateway({ namespace: '/combat', cors: { origin: '*' } })
export class CombatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;
  /** Partidas con una comprobación de `retryUnblock` pendiente */
  private readonly unblocking = new Set<string>();

  constructor(
    private readonly combat: CombatService,
    private readonly rooms: RoomService,
    private readonly jwt: JwtService,
    private readonly access: AccessService,
    private readonly characters: CharactersService,
    private readonly prisma: PrismaService,
    private readonly lock: GameLockService,
  ) {}

  async handleConnection(client: Socket) {
    await authenticateAndJoinRoom(this.jwt, this.access, this.rooms, client);
    // Quien recarga o recupera la red se pone al día sin esperar al siguiente evento
    if (client.data.campaignCode) {
      await this.run(client, 'combat_sync', async () => {
        const { id } = await this.access.findCampaign({ code: client.data.campaignCode });
        // En la cola de la campaña: si no, podría llegar después de una acción más reciente que esta foto
        await this.lock.campaign(id, async () => {
          client.emit('combat_sync', await this.combat.findActiveByCampaign(id));
          client.emit('combat_log', await this.combat.latestLog(id));
        });
      });
    }
  }

  handleDisconnect(client: Socket) {
    const campaignCode = client.data.campaignCode;
    if (campaignCode) {
      client.leave(this.rooms.campaignRoom(campaignCode));
      console.log(`[Combat] Socket ${client.id} left campaign ${campaignCode}`);
    }
  }

  /**
   * Ejecuta una acción de combate. Si falla, avisa solo a quien la intentó y no
   * relanza: Nest mandaría además un "Internal server error" que tapa el mensaje.
   */
  private async run<T>(client: Socket, event: string, action: () => Promise<T>): Promise<T | undefined> {
    try {
      return await action();
    } catch (error: any) {
      const isExpected = error instanceof HttpException;
      client.emit('exception', { message: isExpected ? error.message : badInputMessage(error) ?? 'No se pudo realizar esa acción.' });
      // Un fallo de verdad (la base de datos, por ejemplo) ha podido dejar un turno a medias
      if (!isExpected && client.data.campaignCode) this.retryUnblock(client.data.campaignCode);
      if (!isExpected) console.error(`[${event}] Error:`, error?.message, error?.stack);
      return undefined;
    }
  }

  /** La ficha del jugador lee la vida de este evento, no del estado de combate */
  private emitCharacterHp(code: string, state: { participants: { character: any }[] }) {
    for (const { character } of state.participants) {
      if (!character) continue;
      this.server.to(this.rooms.campaignRoom(code)).emit('character_hp_updated', {
        characterId: character.id,
        currentHp: character.currentHp,
        isAlive: character.isAlive,
      });
    }
  }

  private async emitIfFinished(code: string, combatId: string, outcome: CombatOutcome) {
    if (!outcome) return;
    const result = await this.combat.combatResult(combatId);
    this.server.to(this.rooms.campaignRoom(code)).emit('combat_finished', { outcome, combatId, summary: result?.summary });
  }

  /**
   * Difunde y guarda lo que acaba de pasar, con el estado ya actualizado. Si con
   * ello el turno se queda sin nadie que lo juegue (el atacante cae por unas
   * espinas, por ejemplo), pasa al siguiente. `latest`: ese estado, si ya se ha leído.
   */
  private async broadcast(code: string, combatId: string, event: CombatLogEvent, combatEnded: CombatOutcome, latest?: CombatState) {
    const state = latest ?? (await this.combat.getCombatState(combatId));
    event = { ...event, round: state.round };
    this.server.to(this.rooms.campaignRoom(code)).emit('combat_state_updated', { ...state, ...event, at: new Date() });
    this.emitCharacterHp(code, state);
    await this.combat.recordLog(combatId, event);
    await this.emitIfFinished(code, combatId, combatEnded);
    if (!combatEnded) await this.passBlockedTurn(code, combatId, state);
  }

  private async passBlockedTurn(code: string, combatId: string, state: CombatState) {
    const passed = await this.combat.passBlockedTurn(combatId, state);
    if (passed) await this.broadcastTurns(code, combatId, passed);
  }

  private broadcastTurns(code: string, combatId: string, state: CombatState & { turnLog: unknown[]; statusLog: unknown[]; combatEnded: CombatOutcome }) {
    return this.broadcast(code, combatId, { lastAction: { type: 'end_turn' }, turnLog: state.turnLog, statusLog: state.statusLog }, state.combatEnded, state);
  }

  /** Difunde el resultado de un ataque, una habilidad, un movimiento o un objeto */
  private broadcastAction(code: string, combatId: string, type: string, result: { combatEnded: CombatOutcome; [field: string]: unknown }) {
    return this.broadcast(code, combatId, { lastAction: { type, result: trimAction(result) } }, result.combatEnded);
  }

  /**
   * Alguien entra o se va. Quien se va conserva su turno durante el margen de
   * `RoomService.keepsTurn`, que es más corto si viene de otros cortes; después, si le toca a él, se pasa.
   */
  @OnEvent('presence.changed')
  async handlePresenceChanged({ campaignCode, left, userId }: { campaignCode: string; left?: boolean; userId?: string }) {
    await this.unblockTurn(campaignCode);
    const grace = left && userId ? Math.max(0, this.rooms.turnGrace(campaignCode, userId)) : ABSENT_AFTER_MS;
    for (const wait of new Set([grace, ABSENT_AFTER_MS])) setTimeout(() => this.unblockTurn(campaignCode), wait + 500).unref();
  }

  /** Continúa el combate si su turno no lo va a jugar nadie: un ausente, o uno que se quedó a medias al pararse el servidor */
  private async unblockTurn(code: string) {
    try {
      const campaign = await this.prisma.campaign.findUnique({ where: { code }, select: { id: true } });
      if (!campaign) return;
      await this.lock.campaign(campaign.id, async () => {
        const combat = await this.combat.findActiveByCampaign(campaign.id);
        if (combat) await this.passBlockedTurn(code, combat.id, combat);
      });
    } catch (error: any) {
      console.error('[unblock] Error:', error?.message, error?.stack);
      this.retryUnblock(code);
    }
  }

  /** Se vuelve a mirar en un rato, hasta que salga bien o no quede nadie: nada más lo comprobaría */
  private retryUnblock(code: string) {
    if (this.unblocking.has(code) || !this.rooms.isAnyoneConnected(code)) return;
    this.unblocking.add(code);
    setTimeout(() => {
      this.unblocking.delete(code);
      void this.unblockTurn(code);
    }, RETRY_UNBLOCK_MS).unref();
  }

  /** Un consumible se usa por HTTP: aquí solo se difunde cómo queda el combate */
  @OnEvent('combat.itemUsed')
  async handleItemUsed(event: ItemUsedEvent) {
    const campaign = await this.prisma.campaign.findUnique({ where: { id: event.campaignId } });
    if (!campaign) return;
    await this.broadcastAction(campaign.code, event.combatId, 'item', { message: event.message, combatEnded: event.combatEnded });
  }

  /** Cambios de vida o recurso hechos fuera de este gateway: subir de nivel, quitarse equipo, pociones, el máster... */
  @OnEvent('character.vitalsChanged')
  async handleCharacterVitalsChanged(payload: { characterId: string; currentHp: number; currentMp: number; isAlive: boolean }) {
    for (const { code } of await this.access.campaignsOfCharacter(payload.characterId)) {
      this.server.to(this.rooms.campaignRoom(code)).emit('character_hp_updated', payload);
    }
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('start_combat')
  async startCombat(@ConnectedSocket() client: Socket, @MessageBody() dto: StartCombatDto) {
    return this.run(client, 'start_combat', async () => {
      const { id, code } = await this.access.assertMaster({ id: dto.campaignId }, client.data.user.sub);
      await this.access.assertCombatants(id, dto.characterIds, dto.enemyInstanceIds, dto.npcIds);
      return this.lock.characters(dto.characterIds, async () => {
        // Otra vez, ya en la cola: puede que lo acaben de expulsar o se haya ido
        await this.access.assertCombatants(id, dto.characterIds, dto.enemyInstanceIds, dto.npcIds);
        const state = await this.combat.startCombat(dto);
        this.server.to(this.rooms.campaignRoom(code)).emit('combat_started', state);
        this.emitCharacterHp(code, state);
        await this.combat.recordLog(state.id, { turnLog: state.turnLog, statusLog: state.statusLog });
        await this.emitIfFinished(code, state.id, state.combatEnded);
        return state;
      }, id);
    });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('use_skill')
  async useSkill(@ConnectedSocket() client: Socket, @MessageBody() dto: UseSkillDto) {
    return this.run(client, 'use_skill', async () => {
      const { id, code } = await this.access.assertCanAct(dto.combatId, dto.actorParticipantId, client.data.user.sub);
      return this.lock.campaign(id, async () => {
        const result = await this.combat.useSkill(dto);
        await this.broadcastAction(code, dto.combatId, 'skill', result);
        return result;
      });
    });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('basic_attack')
  async basicAttack(@ConnectedSocket() client: Socket, @MessageBody() dto: BasicAttackDto) {
    return this.run(client, 'basic_attack', async () => {
      const { id, code } = await this.access.assertCanAct(dto.combatId, dto.actorParticipantId, client.data.user.sub);
      return this.lock.campaign(id, async () => {
        const result = await this.combat.basicAttack(dto);
        await this.broadcastAction(code, dto.combatId, 'basic_attack', result);
        return result;
      });
    });
  }

  /** Defenderse, o proteger a un aliado si llega `targetParticipantId` */
  @UseGuards(WsJwtGuard)
  @SubscribeMessage('guard')
  async guard(@ConnectedSocket() client: Socket, @MessageBody() dto: GuardDto) {
    return this.run(client, 'guard', async () => {
      const { id, code } = await this.access.assertCanAct(dto.combatId, dto.actorParticipantId, client.data.user.sub);
      await this.lock.campaign(id, async () => this.broadcastNotice(code, dto.combatId, await this.combat.guard(dto)));
    });
  }

  /** Intentar un objetivo del combate */
  @UseGuards(WsJwtGuard)
  @SubscribeMessage('attempt_objective')
  async attemptObjective(@ConnectedSocket() client: Socket, @MessageBody() body: { combatId: string; actorParticipantId: string; objectiveId: string }) {
    return this.run(client, 'attempt_objective', async () => {
      const { id, code } = await this.access.assertCanAct(body.combatId, body.actorParticipantId, client.data.user.sub);
      await this.lock.campaign(id, async () => this.broadcastNotice(code, body.combatId, await this.combat.attemptObjective(body.combatId, body.actorParticipantId, body.objectiveId)));
    });
  }

  /** Un caído que ya no tira para levantarse anima a un compañero */
  @UseGuards(WsJwtGuard)
  @SubscribeMessage('cheer')
  async cheer(@ConnectedSocket() client: Socket, @MessageBody() body: { combatId: string; actorParticipantId: string; targetParticipantId: string }) {
    return this.run(client, 'cheer', async () => {
      const { id, code } = await this.access.assertCanAct(body.combatId, body.actorParticipantId, client.data.user.sub);
      await this.lock.campaign(id, async () => this.broadcastNotice(code, body.combatId, await this.combat.cheer(body.combatId, body.actorParticipantId, body.targetParticipantId)));
    });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('move')
  async move(@ConnectedSocket() client: Socket, @MessageBody() dto: MoveDto) {
    return this.run(client, 'move', async () => {
      const { id, code } = await this.access.assertCanAct(dto.combatId, dto.participantId, client.data.user.sub);
      return this.lock.campaign(id, async () => {
        const { combatEnded, ...result } = await this.combat.move(dto);
        const attacks = (result.opportunityAttacks ?? []).map(trimAction);
        for (const attack of attacks) {
          this.server.to(this.rooms.campaignRoom(code)).emit('opportunity_attack', { ...attack, at: new Date() });
          await this.combat.recordLog(dto.combatId, { lastAction: attack });
        }
        await this.broadcastAction(code, dto.combatId, 'move', { actorName: result.actorName, moved: result.moved, effects: result.effects, combatEnded });
        return result;
      });
    });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('end_turn')
  async endTurn(@ConnectedSocket() client: Socket, @MessageBody() dto: EndTurnDto) {
    return this.run(client, 'end_turn', async () => {
      const { id, code } = await this.access.assertCombatMember(dto.combatId, client.data.user.sub);
      return this.lock.campaign(id, async () => {
        const turn = await this.combat.currentTurn(dto.combatId);
        if (turn.status !== 'ACTIVE' || isStaleTurn(dto, turn)) return;
        // Lo termina el máster o quien lleva al personaje que está jugando ahora
        await this.access.assertCanAct(dto.combatId, turn.participantId, client.data.user.sub);

        // Los turnos de los enemigos llegan todos juntos al final: mientras, que nadie crea que se ha parado
        const room = this.server.to(this.rooms.campaignRoom(code));
        room.emit('turns_resolving', true);
        try {
          const state = await this.combat.endTurn(dto.combatId);
          await this.broadcastTurns(code, dto.combatId, state);
          return state;
        } finally {
          room.emit('turns_resolving', false);
        }
      });
    });
  }

  // --- Acciones exclusivas del Máster -------------------------------------

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('dm_adjust_hp')
  async dmAdjustHp(@ConnectedSocket() client: Socket, @MessageBody() body: { participantId: string; delta: number }) {
    return this.run(client, 'dm_adjust_hp', async () => {
      const { combatId, campaign } = await this.access.assertParticipantMaster(body.participantId, client.data.user.sub);
      await this.lock.campaign(campaign.id, async () => {
        const { entity, applied, combatEnded } = await this.combat.dmAdjustHp(body.participantId, body.delta);
        this.server.to(this.rooms.campaignRoom(campaign.code)).emit('hp_updated', {
          participantId: body.participantId,
          delta: applied,
          entity,
        });
        await this.broadcastNotice(campaign.code, combatId, this.hpNotice(entity, applied), combatEnded);
      });
    });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('dm_set_status')
  async dmSetStatus(@ConnectedSocket() client: Socket, @MessageBody() body: { participantId: string; statusId: string; duration: number }) {
    return this.run(client, 'dm_set_status', async () => {
      const { combatId, campaign } = await this.access.assertParticipantMaster(body.participantId, client.data.user.sub);
      await this.lock.campaign(campaign.id, async () => {
        const message = await this.combat.dmSetStatus(body.participantId, body.statusId, body.duration);
        await this.broadcastNotice(campaign.code, combatId, message);
      });
    });
  }

  /** El máster coloca a cualquiera en otra casilla */
  @UseGuards(WsJwtGuard)
  @SubscribeMessage('dm_move')
  async dmMove(@ConnectedSocket() client: Socket, @MessageBody() body: { participantId: string; toX: number; toY: number }) {
    return this.run(client, 'dm_move', async () => {
      const { combatId, campaign } = await this.access.assertParticipantMaster(body.participantId, client.data.user.sub);
      await this.lock.campaign(campaign.id, async () => {
        const { message, combatEnded } = await this.combat.relocate(combatId, body.participantId, body.toX, body.toY);
        await this.broadcastNotice(campaign.code, combatId, message, combatEnded);
      });
    });
  }

  /** Ocurre algo que cambia el terreno en mitad del combate (se hunde un puente). `event` es lo que leen los jugadores */
  @UseGuards(WsJwtGuard)
  @SubscribeMessage('dm_set_terrain')
  async dmSetTerrain(@ConnectedSocket() client: Socket, @MessageBody() body: { combatId: string; terrain: string[] | null; event: string }) {
    return this.run(client, 'dm_set_terrain', async () => {
      const { id, code } = await this.access.assertCombatMaster(body.combatId, client.data.user.sub);
      await this.lock.campaign(id, async () => this.broadcastNotice(code, body.combatId, await this.combat.setTerrain(body.combatId, body.terrain, body.event)));
    });
  }

  /** Un enemigo se rinde o huye */
  @UseGuards(WsJwtGuard)
  @SubscribeMessage('dm_enemy_leaves')
  async dmEnemyLeaves(@ConnectedSocket() client: Socket, @MessageBody() body: { participantId: string; how: WayOut }) {
    return this.run(client, 'dm_enemy_leaves', async () => {
      const { combatId, campaign } = await this.access.assertParticipantMaster(body.participantId, client.data.user.sub);
      await this.lock.campaign(campaign.id, async () => {
        const { message, combatEnded } = await this.combat.enemyLeaves(body.participantId, body.how);
        await this.broadcastNotice(campaign.code, combatId, message, combatEnded);
      });
    });
  }

  /** Un personaje se retira en su turno, o el máster saca del combate a un personaje o a un NPC cuando quiera */
  @UseGuards(WsJwtGuard)
  @SubscribeMessage('retreat')
  async retreat(@ConnectedSocket() client: Socket, @MessageBody() body: { combatId: string; participantId: string }) {
    return this.run(client, 'retreat', async () => {
      const userId = client.data.user.sub;
      const { id, code, masterId } = await this.access.assertCanAct(body.combatId, body.participantId, userId);
      await this.lock.campaign(id, async () => {
        if (userId !== masterId) await this.combat.assertCanRetreat(body.combatId, body.participantId);
        const { message, combatEnded, abandoned } = await this.combat.retreat(body.participantId);
        if (!abandoned) return this.broadcastNotice(code, body.combatId, message, combatEnded);
        await this.combat.recordLog(body.combatId, { lastAction: { type: 'notice', message: message } });
        const combat = await this.combat.finishCombat(body.combatId, 'El grupo se ha retirado: nadie gana, y nadie recibe experiencia.');
        if (combat) this.server.to(this.rooms.campaignRoom(code)).emit('combat_finished', combat);
      });
    });
  }

  /** «El hielo se rompe en 3 rondas», a la vista de todos */
  @UseGuards(WsJwtGuard)
  @SubscribeMessage('dm_set_countdown')
  async dmSetCountdown(@ConnectedSocket() client: Socket, @MessageBody() body: { combatId: string; event: string; rounds: number }) {
    return this.run(client, 'dm_set_countdown', async () => {
      const { id, code } = await this.access.assertCombatMaster(body.combatId, client.data.user.sub);
      await this.lock.campaign(id, async () => this.broadcastNotice(code, body.combatId, await this.combat.setCountdown(body.combatId, body.event, body.rounds)));
    });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('dm_clear_countdown')
  async dmClearCountdown(@ConnectedSocket() client: Socket, @MessageBody() body: { combatId: string }) {
    return this.run(client, 'dm_clear_countdown', async () => {
      const { id, code } = await this.access.assertCombatMaster(body.combatId, client.data.user.sub);
      await this.lock.campaign(id, async () => {
        const message = await this.combat.clearCountdown(body.combatId);
        await this.broadcast(code, body.combatId, message ? { lastAction: { type: 'notice', message } } : {}, null);
      });
    });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('dm_add_objective')
  async dmAddObjective(@ConnectedSocket() client: Socket, @MessageBody() body: { combatId: string; name: string } & ObjectiveSetup) {
    return this.run(client, 'dm_add_objective', async () => {
      const { id, code } = await this.access.assertCombatMaster(body.combatId, client.data.user.sub);
      await this.lock.campaign(id, async () => this.broadcastNotice(code, body.combatId, await this.combat.addObjective(body.combatId, body)));
    });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('dm_remove_objective')
  async dmRemoveObjective(@ConnectedSocket() client: Socket, @MessageBody() body: { combatId: string; objectiveId: string }) {
    return this.run(client, 'dm_remove_objective', async () => {
      const { id, code } = await this.access.assertCombatMaster(body.combatId, client.data.user.sub);
      await this.lock.campaign(id, async () => this.broadcastNotice(code, body.combatId, await this.combat.removeObjective(body.combatId, body.objectiveId)));
    });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('force_end_combat')
  async forceEndCombat(@ConnectedSocket() client: Socket, @MessageBody() body: { combatId: string }) {
    return this.run(client, 'force_end_combat', async () => {
      const { id, code } = await this.access.assertCombatMaster(body.combatId, client.data.user.sub);
      await this.lock.campaign(id, async () => {
        const combat = await this.combat.finishCombat(body.combatId);
        if (combat) this.server.to(this.rooms.campaignRoom(code)).emit('combat_finished', combat);
      });
    });
  }

  /** El máster ha cambiado la vida de un personaje desde fuera del combate: si está en uno, puede haber caído el último */
  @OnEvent('character.hpAdjusted')
  async handleHpAdjusted({ character, delta }: { character: { id: string; name: string; currentHp: number }; delta: number }) {
    for (const { id, code } of await this.access.campaignsOfCharacter(character.id)) {
      const combat = await this.combat.findActiveByCampaign(id);
      if (!combat?.participants.some((p) => p.characterId === character.id)) continue;
      await this.broadcastNotice(code, combat.id, this.hpNotice(character, delta), await this.combat.checkAndFinishCombat(combat.id));
    }
  }

  /** `delta` es lo que ha cambiado de verdad, no lo que pidió el máster */
  private hpNotice(entity: { currentHp: number | null; name?: string; displayName?: string | null }, delta: number): string {
    const name = entity.name ?? entity.displayName;
    if (delta === 0) return `La vida de ${name} no cambia: ya estaba ${(entity.currentHp ?? 0) <= 0 ? 'a cero' : 'al máximo'}.`;
    const change = delta < 0 ? `quita ${-delta} de vida a` : `da ${delta} de vida a`;
    return `El máster ${change} ${name}${(entity.currentHp ?? 0) <= 0 ? ', que cae' : ''}.`;
  }

  private broadcastNotice(code: string, combatId: string, message: string, combatEnded: CombatOutcome = null) {
    return this.broadcast(code, combatId, { lastAction: { type: 'notice', message } }, combatEnded);
  }

  /** El máster mete a quien llega con el combate ya empezado: personajes, NPC o enemigos ya colocados en la campaña */
  @UseGuards(WsJwtGuard)
  @SubscribeMessage('add_to_combat')
  async addToCombat(@ConnectedSocket() client: Socket, @MessageBody() body: { combatId: string; characterId?: string; npcIds?: string[]; enemyInstanceIds?: string[] }) {
    return this.run(client, 'add_to_combat', async () => {
      const { id, code } = await this.access.assertCombatMaster(body.combatId, client.data.user.sub);
      const { characterId, npcIds = [], enemyInstanceIds = [] } = body;
      const characterIds = characterId ? [characterId] : [];
      await this.lock.characters(characterIds, async () => {
        await this.access.assertCombatants(id, characterIds, enemyInstanceIds, npcIds);
        const names = await this.combat.reinforce(body.combatId, { characterIds, npcIds, enemyInstanceIds });
        await this.broadcastNotice(code, body.combatId, `${new Intl.ListFormat('es').format(names)} ${names.length > 1 ? 'se unen' : 'se une'} al combate.`);
      }, id);
    });
  }

  /**
   * Ajuste de vida de un personaje FUERA de combate (daño o curación
   * narrativa, ej. una trampa, un descanso). No depende de que haya un
   * CombatParticipant — actúa directamente sobre el Character. Se difunde a
   * toda la sala para que el apartado "Jugadores" del máster, la ficha del
   * jugador y la Pantalla General se actualicen en el momento.
   */
  @UseGuards(WsJwtGuard)
  @SubscribeMessage('dm_adjust_character_hp')
  async dmAdjustCharacterHp(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { characterId: string; delta: number; campaignCode: string },
  ) {
    return this.run(client, 'dm_adjust_character_hp', async () => {
      const { id, code } = await this.access.assertMaster({ code: body.campaignCode }, client.data.user.sub);
      await this.access.assertCharacterMaster(body.characterId, client.data.user.sub);
      if (!Number.isSafeInteger(body.delta)) throw new BadRequestException('La cantidad debe ser un número entero.');
      await this.lock.characters([body.characterId], async () => {
        await this.access.assertNotFinished(id);
        const { character, applied } = await this.characters.dmAdjustHp(body.characterId, body.delta);
        this.server.to(this.rooms.campaignRoom(code)).emit('character_hp_updated', {
          characterId: character.id,
          currentHp: character.currentHp,
          isAlive: character.isAlive,
        });
        await this.handleHpAdjusted({ character, delta: applied });
      }, id);
    });
  }
}

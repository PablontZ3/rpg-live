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
import { HttpException, UseGuards } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { CombatService } from './combat.service';
import { CombatOutcome } from './combat-lifecycle.service';
import { RoomService } from '../realtime/room.service';
import { WsJwtGuard } from '../realtime/ws-jwt.guard';
import { authenticateAndJoinRoom } from '../realtime/socket-auth.util';
import { StartCombatDto, UseSkillDto, MoveDto, EndTurnDto, BasicAttackDto } from './dto/combat-events.dto';
import { ItemUsedEvent } from './events/item-used.event';
import { PrismaService } from '../prisma.service';
import { CharactersService } from '../characters/characters.service';

/**
 * CombatGateway
 * ---------------------------------------------------------------------------
 * Namespace dedicado (/combat) para no mezclar tráfico de combate con chat o
 * narrativa. Todos los eventos de combate se emiten a la room de campaña
 * completa (`campaign:<code>`) para que Pantalla General, Jugadores y Máster
 * reciban el mismo estado a la vez. `handleConnection` une el socket a esa
 * room automáticamente (ver realtime/socket-auth.util.ts).
 *
 * Eventos que mutan estado global (start_combat, dm_adjust_hp, force_end_combat)
 * están protegidos comprobando `client.data.user.role === 'MASTER'` a mano,
 * porque WsJwtGuard solo valida identidad, no autorización por rol.
 */
@WebSocketGateway({ namespace: '/combat', cors: { origin: '*' } })
export class CombatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  constructor(
    private readonly combat: CombatService,
    private readonly rooms: RoomService,
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly characters: CharactersService,
  ) {}

  handleConnection(client: Socket) {
    authenticateAndJoinRoom(this.jwt, this.rooms, client);
  }

  handleDisconnect(client: Socket) {
    const campaignCode = client.data.campaignCode;
    if (campaignCode) {
      client.leave(this.rooms.campaignRoom(campaignCode));
      console.log(`[Combat] Socket ${client.id} left campaign ${campaignCode}`);
    }
  }

  private assertMaster(client: Socket) {
    if (client.data.user?.role !== 'MASTER') {
      client.emit('error', { message: 'Esta acción requiere permisos de Máster.' });
      return false;
    }
    return true;
  }

  /**
   * Ejecuta una acción de combate. Si falla, avisa solo a quien la intentó y no
   * relanza: Nest mandaría además un "Internal server error" que tapa el mensaje.
   */
  private async run<T>(client: Socket, event: string, action: () => Promise<T>): Promise<T | undefined> {
    try {
      return await action();
    } catch (error: any) {
      const message = error instanceof HttpException ? error.message : 'No se pudo realizar esa acción.';
      client.emit('exception', { message });
      console.error(`[${event}] Error:`, error?.message, error?.stack);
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

  private emitIfFinished(code: string, combatId: string, outcome: CombatOutcome) {
    if (outcome) this.server.to(this.rooms.campaignRoom(code)).emit('combat_finished', { outcome, combatId });
  }

  /** Difunde el resultado de un ataque o habilidad con el estado ya actualizado */
  private async broadcastAction(code: string, combatId: string, type: string, result: { combatEnded: CombatOutcome; message?: string }) {
    const state = await this.combat.getCombatState(combatId);
    this.server.to(this.rooms.campaignRoom(code)).emit('combat_state_updated', { ...state, lastAction: { type, result } });
    this.emitCharacterHp(code, state);
    this.emitIfFinished(code, combatId, result.combatEnded);
  }

  /** Un consumible se usa por HTTP: aquí solo se difunde cómo queda el combate */
  @OnEvent('combat.itemUsed')
  async handleItemUsed(event: ItemUsedEvent) {
    const campaign = await this.prisma.campaign.findUnique({ where: { id: event.campaignId } });
    if (!campaign) return;
    await this.broadcastAction(campaign.code, event.combatId, 'item', { message: event.message, combatEnded: event.combatEnded });
  }

  /** Cambios de vida hechos fuera de este gateway: subir de nivel, quitarse equipo, pociones... */
  @OnEvent('character.hpChanged')
  async handleCharacterHpChanged(payload: { characterId: string; currentHp: number; isAlive: boolean }) {
    const memberships = await this.prisma.campaignMember.findMany({
      where: { characterId: payload.characterId, kicked: false },
      include: { campaign: { select: { code: true } } },
    });
    for (const { campaign } of memberships) {
      this.server.to(this.rooms.campaignRoom(campaign.code)).emit('character_hp_updated', payload);
    }
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('start_combat')
  async startCombat(@ConnectedSocket() client: Socket, @MessageBody() dto: StartCombatDto) {
    if (!this.assertMaster(client)) return;

    return this.run(client, 'start_combat', async () => {
      const state = await this.combat.startCombat(dto);
      const campaign = await this.prisma.campaign.findUnique({ where: { id: dto.campaignId } });
      this.server.to(this.rooms.campaignRoom(campaign!.code)).emit('combat_started', state);
      this.emitCharacterHp(campaign!.code, state);
      this.emitIfFinished(campaign!.code, state.id, state.combatEnded);
      return state;
    });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('use_skill')
  async useSkill(@ConnectedSocket() client: Socket, @MessageBody() dto: UseSkillDto) {
    return this.run(client, 'use_skill', async () => {
      const result = await this.combat.useSkill(dto);
      await this.broadcastAction(client.data.campaignCode, dto.combatId, 'skill', result);
      return result;
    });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('basic_attack')
  async basicAttack(@ConnectedSocket() client: Socket, @MessageBody() dto: BasicAttackDto) {
    return this.run(client, 'basic_attack', async () => {
      const result = await this.combat.basicAttack(dto);
      await this.broadcastAction(client.data.campaignCode, dto.combatId, 'basic_attack', result);
      return result;
    });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('move')
  async move(@ConnectedSocket() client: Socket, @MessageBody() dto: MoveDto) {
    return this.run(client, 'move', async () => {
      const code = client.data.campaignCode as string;
      const { combatEnded, ...result } = await this.combat.move(dto);
      await this.broadcastAction(code, dto.combatId, 'move', { ...result, combatEnded: null });
      for (const attack of result.opportunityAttacks ?? []) {
        this.server.to(this.rooms.campaignRoom(code)).emit('opportunity_attack', attack);
      }
      this.emitIfFinished(code, dto.combatId, combatEnded);
      return result;
    });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('end_turn')
  async endTurn(@ConnectedSocket() client: Socket, @MessageBody() dto: EndTurnDto) {
    return this.run(client, 'end_turn', async () => {
      const code = client.data.campaignCode as string;
      const state = await this.combat.endTurn(dto.combatId);
      this.server.to(this.rooms.campaignRoom(code)).emit('combat_state_updated', {
        ...state,
        lastAction: { type: 'end_turn', turnLog: state.turnLog },
      });
      this.emitCharacterHp(code, state);
      this.emitIfFinished(code, dto.combatId, state.combatEnded);
      return state;
    });
  }

  // --- Acciones exclusivas del Máster -------------------------------------

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('dm_adjust_hp')
  async dmAdjustHp(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { participantId: string; combatId: string; delta: number; campaignCode: string },
  ) {
    if (!this.assertMaster(client)) return;
    const { entity, combatEnded } = await this.combat.dmAdjustHp(body.participantId, body.delta);
    this.server.to(this.rooms.campaignRoom(body.campaignCode)).emit('hp_updated', {
      participantId: body.participantId,
      delta: body.delta,
      entity,
    });
    if (combatEnded) {
      this.server.to(this.rooms.campaignRoom(body.campaignCode)).emit('combat_finished', { outcome: combatEnded, combatId: body.combatId });
    }
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('force_end_combat')
  async forceEndCombat(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { combatId: string; campaignCode: string },
  ) {
    if (!this.assertMaster(client)) return;
    const combat = await this.combat.finishCombat(body.combatId);
    this.server.to(this.rooms.campaignRoom(body.campaignCode)).emit('combat_finished', combat);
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
    if (!this.assertMaster(client)) return;
    const character = await this.characters.dmAdjustHp(body.characterId, body.delta);
    this.server.to(this.rooms.campaignRoom(body.campaignCode)).emit('character_hp_updated', {
      characterId: character.id,
      currentHp: character.currentHp,
      isAlive: character.isAlive,
    });
  }
}

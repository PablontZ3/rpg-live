import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { UseGuards } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { CombatService } from './combat.service';
import { RoomService } from '../realtime/room.service';
import { WsJwtGuard } from '../realtime/ws-jwt.guard';
import { authenticateAndJoinRoom } from '../realtime/socket-auth.util';
import { StartCombatDto, UseSkillDto, MoveDto, EndTurnDto, BasicAttackDto } from './dto/combat-events.dto';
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

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('start_combat')
  async startCombat(@ConnectedSocket() client: Socket, @MessageBody() dto: StartCombatDto) {
    if (!this.assertMaster(client)) return;

    const state = await this.combat.startCombat(dto);
    const campaign = await this.prisma.campaign.findUnique({ where: { id: dto.campaignId } });
    this.server.to(this.rooms.campaignRoom(campaign!.code)).emit('combat_started', state);
    return state;
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('use_skill')
  async useSkill(@ConnectedSocket() client: Socket, @MessageBody() dto: UseSkillDto) {
    const code = client.data.campaignCode as string;

    try {
      const result = await this.combat.useSkill(dto);

      // Obtener estado actualizado del combate
      const updatedState = await this.combat.getCombatState(dto.combatId);

      // Emitir UN SOLO evento con toda la información necesaria
      this.server.to(this.rooms.campaignRoom(code)).emit('combat_state_updated', {
        ...updatedState,
        lastAction: {
          type: 'skill',
          result,
        },
      });

      if (result.combatEnded) {
        this.server.to(this.rooms.campaignRoom(code)).emit('combat_finished', { outcome: result.combatEnded, combatId: dto.combatId });
      }
      return result;
    } catch (error: any) {
      // Enviar el error solo al cliente que intentó la acción, sin bloquear el combate
      const message = error?.message || 'Error al usar la habilidad.';
      client.emit('exception', { message });
      console.error('[use_skill] Error:', message, error?.stack);
      throw error; // Re-lanzar para que NestJS lo maneje si es necesario
    }
  }

  // Reutiliza el mismo canal "skill_resolved" que use_skill (result.isBasicAttack
  // distingue uno de otro) para que el cliente no necesite un listener aparte.
  @UseGuards(WsJwtGuard)
  @SubscribeMessage('basic_attack')
  async basicAttack(@ConnectedSocket() client: Socket, @MessageBody() dto: BasicAttackDto) {
    const code = client.data.campaignCode as string;

    try {
      const result = await this.combat.basicAttack(dto);

      // Obtener estado actualizado del combate
      const updatedState = await this.combat.getCombatState(dto.combatId);

      // Emitir UN SOLO evento con toda la información necesaria
      this.server.to(this.rooms.campaignRoom(code)).emit('combat_state_updated', {
        ...updatedState,
        lastAction: {
          type: 'basic_attack',
          result,
        },
      });

      if (result.combatEnded) {
        this.server.to(this.rooms.campaignRoom(code)).emit('combat_finished', { outcome: result.combatEnded, combatId: dto.combatId });
      }
      return result;
    } catch (error: any) {
      // Enviar el error solo al cliente que intentó la acción, sin bloquear el combate
      const message = error?.message || 'Error al atacar.';
      client.emit('exception', { message });
      console.error('[basic_attack] Error:', message, error?.stack);
      throw error;
    }
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('move')
  async move(@ConnectedSocket() client: Socket, @MessageBody() dto: MoveDto) {
    const result = await this.combat.move(dto);
    const code = client.data.campaignCode as string;

    // Obtener estado actualizado del combate
    const updatedState = await this.combat.getCombatState(dto.combatId);

    // Emitir UN SOLO evento con toda la información necesaria
    this.server.to(this.rooms.campaignRoom(code)).emit('combat_state_updated', {
      ...updatedState,
      lastAction: {
        type: 'move',
        result,
      },
    });

    return result;
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('end_turn')
  async endTurn(@ConnectedSocket() client: Socket, @MessageBody() dto: EndTurnDto) {
    const state = await this.combat.endTurn(dto.combatId);
    const code = client.data.campaignCode as string;

    // Emitir UN SOLO evento con el estado actualizado y el log de turnos
    this.server.to(this.rooms.campaignRoom(code)).emit('combat_state_updated', {
      ...state,
      lastAction: {
        type: 'end_turn',
        turnLog: state.turnLog,
      },
    });

    // Emitir actualizaciones de HP procesadas por el servicio
    // El servicio ya procesó el turnLog y generó los hpUpdates
    if (state.hpUpdates && state.hpUpdates.length > 0) {
      for (const update of state.hpUpdates) {
        this.server.to(this.rooms.campaignRoom(code)).emit('character_hp_updated', update);
      }
    }

    return state;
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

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
import { OnEvent } from '@nestjs/event-emitter';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { CampaignsService } from './campaigns.service';
import { RoomService } from '../realtime/room.service';
import { WsJwtGuard } from '../realtime/ws-jwt.guard';
import { authenticateAndJoinRoom } from '../realtime/socket-auth.util';
import { CampaignMembersChangedEvent } from './events/campaign-members-changed.event';
import { CampaignListUpdatedEvent } from './events/campaign-list-updated.event';

/**
 * LobbyGateway
 * ---------------------------------------------------------------------------
 * Namespace /lobby. Cubre la SALA DE ESPERA de una campaña (después de que
 * un jugador se une con el código, antes de que el máster inicie la
 * partida): marcarse "preparado" y las acciones del máster (expulsar,
 * iniciar). Se emite siempre `lobby_updated` con la lista de miembros para
 * que tanto jugadores como máster refresquen la misma vista.
 */
@WebSocketGateway({ namespace: '/lobby', cors: { origin: '*' } })
export class LobbyGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  constructor(
    private readonly campaigns: CampaignsService,
    private readonly rooms: RoomService,
    private readonly jwt: JwtService,
  ) {}

  handleConnection(client: Socket) {
    authenticateAndJoinRoom(this.jwt, this.rooms, client);
  }

  handleDisconnect(client: Socket) {
    const campaignCode = client.data.campaignCode;
    if (campaignCode) {
      client.leave(this.rooms.campaignRoom(campaignCode));
      console.log(`[Lobby] Socket ${client.id} left campaign ${campaignCode}`);
    }
  }

  /**
   * Event listener para actualizaciones de la lista de campañas.
   * Escucha eventos emitidos por CampaignsService cuando se crea, edita o elimina una campaña.
   */
  @OnEvent('lobby.campaignListUpdated')
  handleCampaignListUpdated(event: CampaignListUpdatedEvent) {
    this.broadcastCampaignListUpdated();
  }

  /** Alguien se ha unido o se ha ido por REST: la sala de espera debe verlo sin recargar */
  @OnEvent('lobby.membersChanged')
  handleMembersChanged(event: CampaignMembersChangedEvent) {
    return this.broadcastLobby(event.campaignId, event.campaignCode);
  }

  /**
   * Event listener para actualizaciones de recursos de personajes (oro, XP).
   * Notifica a todos los usuarios conectados a la campaña.
   */
  @OnEvent('character.resourceUpdated')
  handleCharacterResourceUpdated(payload: any) {
    // Emitir a todas las rooms activas (el evento incluye characterId para que el cliente filtre)
    this.server.emit('character_resource_updated', payload);
  }

  /**
   * Event listener para items otorgados a personajes.
   * Notifica a todos los usuarios conectados a la campaña.
   */
  @OnEvent('character.itemGranted')
  handleCharacterItemGranted(payload: any) {
    // Emitir a todas las rooms activas (el evento incluye characterId para que el cliente filtre)
    this.server.emit('character_item_granted', payload);
  }

  private async broadcastLobby(campaignId: string, campaignCode: string) {
    const campaign = await this.campaigns.findByCode(campaignCode);
    this.server.to(this.rooms.campaignRoom(campaignCode)).emit('lobby_updated', {
      status: campaign.status,
      members: campaign.members,
    });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('set_ready')
  async setReady(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { campaignId: string; campaignCode: string; isReady: boolean },
  ) {
    await this.campaigns.setReady(body.campaignId, client.data.user.sub, body.isReady);
    await this.broadcastLobby(body.campaignId, body.campaignCode);
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('kick_player')
  async kickPlayer(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { campaignId: string; campaignCode: string; userId: string },
  ) {
    if (client.data.user?.role !== 'MASTER') {
      client.emit('error', { message: 'Solo el Máster puede expulsar jugadores.' });
      return;
    }
    await this.campaigns.kick(body.campaignId, client.data.user.sub, body.userId);
    this.server.to(this.rooms.campaignRoom(body.campaignCode)).emit('player_kicked', { userId: body.userId });
    await this.broadcastLobby(body.campaignId, body.campaignCode);
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('start_game')
  async startGame(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { campaignId: string; campaignCode: string },
  ) {
    console.log('[START_GAME] Evento recibido:', {
      campaignId: body.campaignId,
      campaignCode: body.campaignCode,
      userRole: client.data.user?.role,
      userId: client.data.user?.sub
    });

    if (client.data.user?.role !== 'MASTER') {
      console.log('[START_GAME] Error: usuario no es MASTER');
      client.emit('error', { message: 'Solo el Máster puede iniciar la partida.' });
      return;
    }

    try {
      const campaign = await this.campaigns.startGame(body.campaignId, client.data.user.sub);
      console.log('[START_GAME] Partida iniciada exitosamente:', campaign.status);
      this.server.to(this.rooms.campaignRoom(body.campaignCode)).emit('game_started', campaign);
    } catch (error) {
      console.error('[START_GAME] Error al iniciar partida:', error);
      client.emit('error', { message: 'Error al iniciar la partida: ' + error.message });
    }
  }

  /**
   * Notificación genérica de "algo de la campaña cambió, vuelve a pedir los
   * datos". Se usa tras mutaciones que van por REST y no tienen su propio
   * evento en tiempo real (dar un objeto, ajustar oro/XP, curar/dañar fuera
   * de combate desde el detalle de jugador del máster) — sin esto, el
   * jugador afectado no lo veía hasta recargar la página.
   */
  @UseGuards(WsJwtGuard)
  @SubscribeMessage('notify_campaign_changed')
  notifyCampaignChanged(@MessageBody() body: { campaignCode: string }) {
    this.server.to(this.rooms.campaignRoom(body.campaignCode)).emit('campaign_changed');
  }

  /**
   * Emite un evento global a todos los clientes conectados al namespace /lobby
   * para indicar que la lista de campañas ha cambiado (nueva creada, editada,
   * o eliminada). Los clientes deben refrescar su lista de campañas públicas
   * y/o mastereadas.
   */
  broadcastCampaignListUpdated() {
    this.server.emit('campaign_list_updated');
  }
}

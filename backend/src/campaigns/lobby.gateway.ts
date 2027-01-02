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
import { AccessService } from '../access/access.service';
import { authenticateAndJoinRoom, runForClient } from '../realtime/socket-auth.util';
import { CampaignMembersChangedEvent } from './events/campaign-members-changed.event';
import { CampaignDeletedEvent } from './events/campaign-deleted.event';
import { MembershipEndedEvent } from './events/membership-ended.event';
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
    private readonly access: AccessService,
  ) {}

  handleConnection(client: Socket) {
    return authenticateAndJoinRoom(this.jwt, this.access, this.rooms, client);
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
    return this.broadcastLobby(event.campaignCode);
  }

  /** Se avisa antes de sacar sus sockets, para que su propia pantalla también se entere */
  @OnEvent('lobby.membershipEnded')
  async handleMembershipEnded(event: MembershipEndedEvent) {
    await this.broadcastLobby(event.campaignCode);
    this.rooms.evictUser(event.campaignCode, event.userId);
  }

  /** Algo de la campaña ha cambiado desde el servidor (ej. el máster abre una tienda) */
  @OnEvent('lobby.campaignChanged')
  handleCampaignChanged(event: { campaignCode: string }) {
    this.server.to(this.rooms.campaignRoom(event.campaignCode)).emit('campaign_changed');
  }

  @OnEvent('lobby.groupNotesChanged')
  handleGroupNotesChanged(event: { campaignCode: string }) {
    this.server.to(this.rooms.campaignRoom(event.campaignCode)).emit('group_notes_changed');
  }

  @OnEvent('lobby.campaignDeleted')
  handleCampaignDeleted(event: CampaignDeletedEvent) {
    this.server.to(this.rooms.campaignRoom(event.campaignCode)).emit('campaign_deleted');
  }

  /**
   * Oro, XP y objetos de un personaje: se avisa solo a las campañas en las que
   * juega (el evento incluye characterId para que el cliente filtre).
   */
  @OnEvent('character.resourceUpdated')
  handleCharacterResourceUpdated(payload: any) {
    return this.emitToCampaignsOf(payload.characterId, 'character_resource_updated', payload);
  }

  @OnEvent('character.itemGranted')
  handleCharacterItemGranted(payload: any) {
    return this.emitToCampaignsOf(payload.characterId, 'character_item_granted', payload);
  }

  private async emitToCampaignsOf(characterId: string, event: string, payload: any) {
    for (const { code } of await this.access.campaignsOfCharacter(characterId)) {
      this.server.to(this.rooms.campaignRoom(code)).emit(event, payload);
    }
  }

  private async broadcastLobby(campaignCode: string) {
    const campaign = await this.campaigns.findByCode(campaignCode);
    this.server.to(this.rooms.campaignRoom(campaignCode)).emit('lobby_updated', {
      status: campaign.status,
      members: campaign.members,
    });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('set_ready')
  async setReady(@ConnectedSocket() client: Socket, @MessageBody() body: { campaignId: string; isReady: boolean }) {
    return runForClient(client, async () => {
      const { id, code } = await this.access.assertMember({ id: body.campaignId }, client.data.user.sub);
      await this.campaigns.setReady(id, client.data.user.sub, body.isReady);
      await this.broadcastLobby(code);
    });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('kick_player')
  async kickPlayer(@ConnectedSocket() client: Socket, @MessageBody() body: { campaignId: string; userId: string }) {
    return runForClient(client, async () => {
      const { id, code } = await this.access.assertMaster({ id: body.campaignId }, client.data.user.sub);
      await this.campaigns.kick(id, client.data.user.sub, body.userId);
      this.server.to(this.rooms.campaignRoom(code)).emit('player_kicked', { userId: body.userId });
      await this.broadcastLobby(code);
      // Después de avisar: así su pantalla se entera de que ya no está en la sala
      this.rooms.evictUser(code, body.userId);
    });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('start_game')
  async startGame(@ConnectedSocket() client: Socket, @MessageBody() body: { campaignId: string }) {
    return runForClient(client, async () => {
      const { id, code } = await this.access.assertMaster({ id: body.campaignId }, client.data.user.sub);
      const campaign = await this.campaigns.startGame(id, client.data.user.sub);
      this.server.to(this.rooms.campaignRoom(code)).emit('game_started', campaign);
    });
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
  async notifyCampaignChanged(@ConnectedSocket() client: Socket, @MessageBody() body: { campaignCode: string }) {
    return runForClient(client, async () => {
      const { code } = await this.access.assertMember({ code: body.campaignCode }, client.data.user.sub);
      this.server.to(this.rooms.campaignRoom(code)).emit('campaign_changed');
    });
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

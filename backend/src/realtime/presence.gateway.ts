import {
  ConnectedSocket,
  MessageBody,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { RoomService } from './room.service';
import { AccessService } from '../access/access.service';
import { joinCampaignRooms, runForClient } from './socket-auth.util';

interface JoinCampaignDto {
  token: string; // JWT de jugador/máster, o token de espectador
  campaignCode: string;
}

/**
 * PresenceGateway
 * ---------------------------------------------------------------------------
 * Namespace raíz ("/"). Gestiona la entrada/salida de las 3 interfaces a la
 * room de una campaña:
 *  - Jugador / Máster: token JWT normal (rol PLAYER o MASTER).
 *  - Pantalla General: token de "espectador" (ver AuthService.issueSpectatorToken),
 *    de solo lectura — se une a la room pero el gateway nunca acepta eventos
 *    mutadores desde un socket marcado como espectador.
 *
 * Al desconectar, se notifica a la sala para que las otras interfaces puedan
 * reflejar "jugador desconectado" sin perder su estado (reconexión automática
 * es responsabilidad del cliente: vuelve a emitir join_campaign al reconectar).
 */
@WebSocketGateway({ cors: { origin: '*' } })
export class PresenceGateway implements OnGatewayInit, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly rooms: RoomService,
    private readonly access: AccessService,
    private readonly events: EventEmitter2,
  ) {}

  afterInit(server: Server) {
    this.rooms.attach(server);
  }

  @SubscribeMessage('join_campaign')
  async joinCampaign(@ConnectedSocket() client: Socket, @MessageBody() dto: JoinCampaignDto) {
    let payload: any;
    try {
      payload = this.jwt.verify(dto.token);
    } catch {
      client.emit('session_expired');
      return;
    }

    const role = await runForClient(client, () =>
      joinCampaignRooms(this.access, this.rooms, client, payload, dto.campaignCode),
    );
    // Aún no participa en la campaña: entrará en la sala cuando se una
    if (!role) return { ok: false };

    if (role !== 'SPECTATOR') this.rooms.markReturned(dto.campaignCode, payload.sub);
    this.rooms.announcePresence(dto.campaignCode);
    this.events.emit('presence.changed', { campaignCode: dto.campaignCode });
    return { ok: true };
  }

  handleDisconnect(client: Socket) {
    const code = client.data?.campaignCode;
    if (!code) return;
    this.rooms.announcePresence(code); // el socket ya ha salido de sus salas
    const userId = client.data.user?.sub;
    if (client.data.isSpectator || this.rooms.isConnected(code, userId)) return; // le queda otra pestaña
    this.rooms.markLeft(code, userId);
    this.events.emit('presence.changed', { campaignCode: code, left: true, userId });
  }
}

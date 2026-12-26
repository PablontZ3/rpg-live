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
      client.emit('exception', { message: 'Token inválido, no se puede unir a la sala.' });
      return;
    }

    const role = await runForClient(client, () =>
      joinCampaignRooms(this.access, this.rooms, client, payload, dto.campaignCode),
    );
    // Aún no participa en la campaña: entrará en la sala cuando se una
    if (!role) return { ok: false };

    this.server.to(this.rooms.campaignRoom(dto.campaignCode)).emit('presence_update', {
      event: 'joined',
      displayName: payload.displayName ?? 'Pantalla General',
      role: role === 'SPECTATOR' ? 'SCREEN' : role,
    });

    return { ok: true };
  }

  handleDisconnect(client: Socket) {
    const code = client.data?.campaignCode;
    if (!code) return;
    this.server.to(this.rooms.campaignRoom(code)).emit('presence_update', {
      event: 'left',
      displayName: client.data.user?.displayName ?? 'Pantalla General',
      role: client.data.isSpectator ? 'SCREEN' : client.data.user?.role,
    });
  }
}

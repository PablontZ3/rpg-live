import {
  ConnectedSocket,
  MessageBody,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { RoomService } from './room.service';
import { PrismaService } from '../prisma.service';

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
export class PresenceGateway implements OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly rooms: RoomService,
    private readonly prisma: PrismaService,
  ) {}

  @SubscribeMessage('join_campaign')
  async joinCampaign(@ConnectedSocket() client: Socket, @MessageBody() dto: JoinCampaignDto) {
    let payload: any;
    try {
      payload = this.jwt.verify(dto.token);
    } catch {
      client.emit('error', { message: 'Token inválido, no se puede unir a la sala.' });
      return;
    }

    const campaign = await this.prisma.campaign.findUnique({ where: { code: dto.campaignCode } });
    if (!campaign) {
      client.emit('error', { message: `No existe la sala "${dto.campaignCode}".` });
      return;
    }

    client.data.user = payload;
    client.data.campaignCode = dto.campaignCode;
    client.data.isSpectator = !!payload.spectator;

    await client.join(this.rooms.campaignRoom(dto.campaignCode));
    if (payload.role === 'MASTER') {
      await client.join(this.rooms.masterPrivateRoom(dto.campaignCode));
    }

    this.server.to(this.rooms.campaignRoom(dto.campaignCode)).emit('presence_update', {
      event: 'joined',
      displayName: payload.displayName ?? 'Pantalla General',
      role: payload.spectator ? 'SCREEN' : payload.role,
    });

    return { ok: true, campaignId: campaign.id };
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

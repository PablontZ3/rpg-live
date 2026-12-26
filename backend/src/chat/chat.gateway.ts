import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { UseGuards } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma.service';
import { RoomService } from '../realtime/room.service';
import { WsJwtGuard } from '../realtime/ws-jwt.guard';
import { CHAT_AUTHOR } from './chat.service';
import { AccessService } from '../access/access.service';
import { authenticateAndJoinRoom, runForClient } from '../realtime/socket-auth.util';

interface SendMessageDto {
  campaignId: string;
  channel: 'GLOBAL' | 'GROUP' | 'COMBAT' | 'MASTER_PRIVATE';
  text: string;
  characterId?: string;
}

/**
 * ChatGateway
 * ---------------------------------------------------------------------------
 * Namespace /chat con 4 canales (Global, Grupo, Combate, Privado al máster).
 * "MASTER_PRIVATE" solo se difunde a la room privada del máster + de vuelta
 * al remitente, para que un jugador pueda susurrarle algo al DM sin que el
 * resto de la mesa lo vea.
 */
@WebSocketGateway({ namespace: '/chat', cors: { origin: '*' } })
export class ChatGateway implements OnGatewayConnection {
  @WebSocketServer()
  server: Server;

  constructor(
    private readonly prisma: PrismaService,
    private readonly rooms: RoomService,
    private readonly jwt: JwtService,
    private readonly access: AccessService,
  ) {}

  handleConnection(client: Socket) {
    return authenticateAndJoinRoom(this.jwt, this.access, this.rooms, client, { spectators: false });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('send_message')
  async sendMessage(@ConnectedSocket() client: Socket, @MessageBody() dto: SendMessageDto) {
    return runForClient(client, async () => {
      const userId = client.data.user.sub;
      const campaign = await this.access.assertMember({ id: dto.campaignId }, userId);
      if (dto.characterId) await this.access.assertCharacterOwner(dto.characterId, userId);

      const message = await this.prisma.chatMessage.create({
        data: {
          campaignId: campaign.id,
          channel: dto.channel,
          text: dto.text,
          authorId: userId,
          characterId: dto.characterId,
        },
        include: CHAT_AUTHOR,
      });

      if (dto.channel === 'MASTER_PRIVATE') {
        this.server.to(this.rooms.masterPrivateRoom(campaign.code)).emit('new_message', message);
        // El máster ya lo recibe por su sala privada
        if (campaign.masterId !== userId) client.emit('new_message', message);
      } else {
        // GLOBAL, GROUP y COMBAT llegan a toda la sala; el cliente filtra por canal activo
        this.server.to(this.rooms.campaignRoom(campaign.code)).emit('new_message', message);
      }

      return message;
    });
  }
}

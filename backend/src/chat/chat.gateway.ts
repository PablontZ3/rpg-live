import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { BadRequestException, UseGuards } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma.service';
import { RoomService } from '../realtime/room.service';
import { WsJwtGuard } from '../realtime/ws-jwt.guard';
import { Audience, audienceIds, companionIds } from '../campaigns/scenes';
import { MAX_NAME, requireText } from '../common/validators/text';
import { CHAT_AUTHOR } from './chat.service';
import { AccessService } from '../access/access.service';
import { authenticateAndJoinRoom, runForClient } from '../realtime/socket-auth.util';

interface SendMessageDto {
  campaignId: string;
  channel: 'GLOBAL' | 'GROUP' | 'COMBAT' | 'MASTER_PRIVATE';
  text: string;
  characterId?: string;
  speaker?: string; // el personaje como el que habla el máster
  audience?: Audience; // a qué escena habla el máster en el canal del grupo, con el grupo separado
  recipientId?: string; // a qué jugador contesta el máster en privado
}

const CHANNELS = ['GLOBAL', 'GROUP', 'COMBAT', 'MASTER_PRIVATE'];

/**
 * ChatGateway
 * ---------------------------------------------------------------------------
 * Namespace /chat con 4 canales (Global, Grupo, Combate, Privado al máster).
 * "MASTER_PRIVATE" solo se difunde a la room privada del máster + de vuelta
 * al remitente, para que un jugador pueda susurrarle algo al DM sin que el
 * resto de la mesa lo vea. El máster contesta igual, eligiendo a quién.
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

      const text = requireText(dto.text, 'El mensaje');
      if (!CHANNELS.includes(dto.channel)) throw new BadRequestException('Ese canal no existe.');
      const fromMaster = campaign.masterId === userId;
      const recipientId = dto.channel === 'MASTER_PRIVATE' && fromMaster ? dto.recipientId : undefined;
      if (dto.channel === 'MASTER_PRIVATE' && fromMaster) {
        if (!recipientId) throw new BadRequestException('Elige a qué jugador va el mensaje privado.');
        await this.access.assertMember({ id: campaign.id }, recipientId);
      }

      const speaker = fromMaster && dto.speaker ? requireText(dto.speaker, 'El nombre', MAX_NAME) : undefined;
      const recipientIds = dto.channel === 'GROUP' ? await this.listeners(campaign.id, userId, fromMaster, dto.audience) : [];

      const message = await this.prisma.chatMessage.create({
        data: {
          campaignId: campaign.id,
          channel: dto.channel,
          text,
          authorId: userId,
          recipientId,
          recipientIds,
          speaker,
          characterId: dto.characterId,
        },
        include: CHAT_AUTHOR,
      });

      if (dto.channel === 'MASTER_PRIVATE') {
        this.server.to(this.rooms.masterPrivateRoom(campaign.code)).emit('new_message', message);
        // El máster ya lo recibe por su sala privada; el jugador, en todas sus pestañas
        const player = recipientId ?? userId;
        if (player !== campaign.masterId) this.rooms.emitToUser(campaign.code, player, '/chat', 'new_message', message);
      } else {
        // GLOBAL, GROUP y COMBAT llegan a toda la sala; el cliente filtra por canal activo
        this.rooms.emitToAudience(campaign, recipientIds, '/chat', 'new_message', message);
      }

      return message;
    });
  }

  /** Con el grupo separado, su canal llega solo a quienes están en la misma escena */
  private async listeners(campaignId: string, userId: string, fromMaster: boolean, audience?: Audience): Promise<string[]> {
    const members = await this.prisma.campaignMember.findMany({ where: { campaignId, kicked: false }, select: { userId: true, scene: true } });
    return fromMaster ? audienceIds(members, audience) : companionIds(members, userId);
  }
}

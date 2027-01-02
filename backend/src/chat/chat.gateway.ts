import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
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
import { ContentService } from '../content/content.service';
import { voiceOfSpeaker } from '../content/voices.rules';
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

/** El máster está escribiendo (o ha dejado de hacerlo) para todos, para una escena o para un jugador */
interface MasterTypingDto {
  writing: boolean;
  audience?: Audience;
  recipientId?: string;
}

interface TypingAudience {
  code: string;
  masterId: string;
  userIds: string[] | null;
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
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  constructor(
    private readonly prisma: PrismaService,
    private readonly rooms: RoomService,
    private readonly jwt: JwtService,
    private readonly access: AccessService,
    private readonly content: ContentService,
  ) {}

  handleConnection(client: Socket) {
    return authenticateAndJoinRoom(this.jwt, this.access, this.rooms, client, { spectators: false });
  }

  handleDisconnect(client: Socket) {
    this.stopTyping(client);
  }

  /**
   * «El máster está escribiendo…». No se guarda: cada pantalla lo quita sola si
   * no se renueva (`frontend/src/lib/masterTyping.ts`), así que quien lo enciende
   * lo repite cada pocos segundos. Es solo un adorno: si algo no cuadra, se
   * ignora en vez de contestar con un error.
   */
  @UseGuards(WsJwtGuard)
  @SubscribeMessage('master_typing')
  async masterTyping(@ConnectedSocket() client: Socket, @MessageBody() dto: MasterTypingDto) {
    const { campaignCode: code, user } = client.data;
    if (!code || !client.rooms.has(this.rooms.masterPrivateRoom(code))) return { ok: false };
    if (!dto?.writing) {
      this.stopTyping(client);
      return { ok: true };
    }

    const turn = (client.data.typingTurn ?? 0) + 1;
    client.data.typingTurn = turn;
    const to = await this.typingAudience(code, dto);
    if (client.data.typingTurn !== turn) return { ok: true }; // mientras se miraba a quién, ha parado o ha cambiado

    const before: TypingAudience | undefined = client.data.typing;
    if (before && String(before.userIds) !== String(to)) this.stopTyping(client);
    if (to && to.length === 0) return { ok: true }; // no hay nadie en esa escena
    client.data.typing = { code, masterId: user.sub, userIds: to };
    this.announceTyping(client.data.typing, true);
    return { ok: true };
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

      const saved = await this.prisma.chatMessage.create({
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
      // No se guarda: solo hace falta para leerlo en voz alta cuando llega
      const message = speaker ? { ...saved, voiceId: await this.voiceOf(campaign.id, speaker) } : saved;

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

  private async voiceOf(campaignId: string, speaker: string) {
    const [npcs, enemies] = await Promise.all([
      this.prisma.npcInstance.findMany({ where: { campaignId, name: speaker }, select: { name: true, voiceId: true } }),
      this.prisma.enemyInstance.findMany({ where: { campaignId, OR: [{ displayName: speaker }, { displayName: { startsWith: `${speaker} ` } }] }, select: { displayName: true, enemyId: true } }),
    ]);
    const categories = new Map(this.content.findAll('enemies').map((e) => [e.id, e.category]));
    return voiceOfSpeaker(speaker, npcs, enemies.map((e) => ({ ...e, category: categories.get(e.enemyId) })), this.content.findAll('voices'));
  }

  /** `null` = a toda la sala */
  private async typingAudience(code: string, { audience, recipientId }: MasterTypingDto): Promise<string[] | null> {
    if (recipientId) return [recipientId];
    if (audience !== 'main' && audience !== 'apart') return null;
    const members = await this.prisma.campaignMember.findMany({ where: { campaign: { code }, kicked: false }, select: { userId: true, scene: true } });
    return members.filter((m) => (m.scene === null) === (audience === 'main')).map((m) => m.userId);
  }

  private stopTyping(client: Socket) {
    client.data.typingTurn = (client.data.typingTurn ?? 0) + 1;
    if (client.data.typing) this.announceTyping(client.data.typing, false);
    client.data.typing = undefined;
  }

  private announceTyping({ code, masterId, userIds }: TypingAudience, writing: boolean) {
    this.rooms.emitToAudience({ code, masterId }, userIds ?? [], '/chat', 'master_typing', { writing });
  }

  /** Con el grupo separado, su canal llega solo a quienes están en la misma escena */
  private async listeners(campaignId: string, userId: string, fromMaster: boolean, audience?: Audience): Promise<string[]> {
    const members = await this.prisma.campaignMember.findMany({ where: { campaignId, kicked: false }, select: { userId: true, scene: true } });
    return fromMaster ? audienceIds(members, audience) : companionIds(members, userId);
  }
}

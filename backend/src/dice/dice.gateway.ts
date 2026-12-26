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
import { DiceService, DiceVisibility } from './dice.service';
import { RoomService } from '../realtime/room.service';
import { WsJwtGuard } from '../realtime/ws-jwt.guard';
import { AccessService } from '../access/access.service';
import { authenticateAndJoinRoom, runForClient } from '../realtime/socket-auth.util';

interface RollCommandDto {
  campaignCode: string;
  command: string; // "/d20", "/3d8+2"...
  visibility?: DiceVisibility;
  targetUserId?: string; // con "player_only", a qué jugador se la enseña el máster
}

const VISIBILITIES: DiceVisibility[] = ['all', 'master_only', 'player_only'];

/**
 * DiceGateway
 * ---------------------------------------------------------------------------
 * Namespace /dice. La visibilidad del resultado ("all" | "master_only" |
 * "player_only") decide a qué room se emite: si es "master_only" solo llega
 * a la room privada del máster; "player_only", al jugador que tira o al que
 * elige el máster (más el máster, que siempre ve todo).
 */
@WebSocketGateway({ namespace: '/dice', cors: { origin: '*' } })
export class DiceGateway implements OnGatewayConnection {
  @WebSocketServer()
  server: Server;

  constructor(
    private readonly dice: DiceService,
    private readonly rooms: RoomService,
    private readonly jwt: JwtService,
    private readonly access: AccessService,
  ) {}

  handleConnection(client: Socket) {
    return authenticateAndJoinRoom(this.jwt, this.access, this.rooms, client, { spectators: false });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('roll')
  async handleRoll(@ConnectedSocket() client: Socket, @MessageBody() dto: RollCommandDto) {
    return runForClient(client, async () => {
      const userId = client.data.user.sub;
      const { id, code, masterId } = await this.access.assertMember({ code: dto.campaignCode }, userId);
      const visibility = dto.visibility ?? 'all';
      if (!VISIBILITIES.includes(visibility)) throw new BadRequestException('Esa visibilidad no existe.');
      // El máster elige qué jugador la ve; la de un jugador es suya y del máster
      const target = visibility === 'player_only' && userId === masterId ? await this.player(id, dto.targetUserId) : undefined;
      const payload = await this.dice.rollInCampaign({
        campaignId: id, userId, rolledBy: client.data.user.displayName ?? 'Jugador', command: String(dto.command ?? ''), visibility, target,
      });

      if (visibility === 'all') {
        this.server.to(this.rooms.campaignRoom(code)).emit('dice_result', payload);
      } else {
        this.server.to(this.rooms.masterPrivateRoom(code)).emit('dice_result', payload);
        const player = target?.userId ?? userId;
        if (visibility === 'player_only' && player !== masterId) this.rooms.emitToUser(code, player, '/dice', 'dice_result', payload);
      }

      return payload;
    });
  }

  private async player(campaignId: string, userId?: string) {
    const member = userId ? await this.access.findPlayer(campaignId, userId) : null;
    if (!member) throw new BadRequestException('Elige qué jugador verá la tirada.');
    return member;
  }
}

import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { HttpException, UseGuards } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { DiceRollResult, DiceService, DiceVisibility } from './dice.service';
import { RoomService } from '../realtime/room.service';
import { WsJwtGuard } from '../realtime/ws-jwt.guard';
import { AccessService } from '../access/access.service';
import { authenticateAndJoinRoom, runForClient } from '../realtime/socket-auth.util';

interface RollCommandDto {
  campaignCode: string;
  command: string; // "/d20", "/3d8+2"...
  visibility?: DiceVisibility;
}

/**
 * DiceGateway
 * ---------------------------------------------------------------------------
 * Namespace /dice. La visibilidad del resultado ("all" | "master_only" |
 * "player_only") decide a qué room se emite: si es "master_only" solo llega
 * a la room privada del máster; "player_only" solo vuelve al socket que
 * pidió la tirada (más el máster, que siempre ve todo).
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
      const { code } = await this.access.assertMember({ code: dto.campaignCode }, client.data.user.sub);
      const visibility = dto.visibility ?? 'all';
      const result = this.dice.roll(dto.command, visibility);
      const payload = { ...result, rolledBy: client.data.user.displayName ?? 'Jugador' };

      if (visibility === 'all') {
        this.server.to(this.rooms.campaignRoom(code)).emit('dice_result', payload);
      } else if (visibility === 'master_only') {
        this.server.to(this.rooms.masterPrivateRoom(code)).emit('dice_result', payload);
      } else {
        // player_only: solo de vuelta al que tira + al máster (que siempre ve las tiradas)
        client.emit('dice_result', payload);
        client.to(this.rooms.masterPrivateRoom(code)).emit('dice_result', payload);
      }

      return payload;
    });
  }
}

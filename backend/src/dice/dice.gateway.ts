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
import { DiceService, DiceVisibility } from './dice.service';
import { RoomService } from '../realtime/room.service';
import { WsJwtGuard } from '../realtime/ws-jwt.guard';
import { authenticateAndJoinRoom } from '../realtime/socket-auth.util';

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
  ) {}

  handleConnection(client: Socket) {
    authenticateAndJoinRoom(this.jwt, this.rooms, client);
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('roll')
  handleRoll(@ConnectedSocket() client: Socket, @MessageBody() dto: RollCommandDto) {
    const visibility = dto.visibility ?? 'all';
    const result = this.dice.roll(dto.command, visibility);
    const payload = { ...result, rolledBy: client.data.user?.displayName ?? 'Jugador' };

    if (visibility === 'all') {
      this.server.to(this.rooms.campaignRoom(dto.campaignCode)).emit('dice_result', payload);
    } else if (visibility === 'master_only') {
      this.server.to(this.rooms.masterPrivateRoom(dto.campaignCode)).emit('dice_result', payload);
    } else {
      // player_only: solo de vuelta al que tira + al máster (que siempre ve las tiradas)
      client.emit('dice_result', payload);
      this.server.to(this.rooms.masterPrivateRoom(dto.campaignCode)).emit('dice_result', payload);
    }

    return payload;
  }
}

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
import { NarrativeService } from './narrative.service';
import { RoomService } from '../realtime/room.service';
import { WsJwtGuard } from '../realtime/ws-jwt.guard';
import { authenticateAndJoinRoom } from '../realtime/socket-auth.util';

/**
 * NarrativeGateway
 * ---------------------------------------------------------------------------
 * Namespace /narrative. Solo el máster lanza eventos/decisiones/recompensas;
 * se difunden a toda la campaña. La resolución de una decisión ("qué pasó
 * al forzar la puerta") también la fija y emite el máster.
 */
@WebSocketGateway({ namespace: '/narrative', cors: { origin: '*' } })
export class NarrativeGateway implements OnGatewayConnection {
  @WebSocketServer()
  server: Server;

  constructor(
    private readonly narrative: NarrativeService,
    private readonly rooms: RoomService,
    private readonly jwt: JwtService,
  ) {}

  handleConnection(client: Socket) {
    authenticateAndJoinRoom(this.jwt, this.rooms, client);
  }

  private assertMaster(client: Socket) {
    if (client.data.user?.role !== 'MASTER') {
      client.emit('error', { message: 'Solo el Máster puede lanzar eventos narrativos.' });
      return false;
    }
    return true;
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('raise_event')
  async raiseEvent(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { campaignId: string; campaignCode: string; type: 'NARRATION' | 'DECISION' | 'REWARD' | 'SYSTEM'; text: string; options?: string[] },
  ) {
    if (!this.assertMaster(client)) return;
    const event = await this.narrative.raiseEvent(body);
    this.server.to(this.rooms.campaignRoom(body.campaignCode)).emit('narrative_event', event);
    return event;
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('resolve_event')
  async resolveEvent(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { eventId: string; campaignCode: string; resolution: string },
  ) {
    if (!this.assertMaster(client)) return;
    const event = await this.narrative.resolveEvent(body.eventId, body.resolution);
    this.server.to(this.rooms.campaignRoom(body.campaignCode)).emit('narrative_resolved', event);
    return event;
  }
}

import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { UseGuards } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { GameEvent } from '@prisma/client';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { DecisionOption, NarrativeService } from './narrative.service';
import type { Audience } from '../campaigns/scenes';
import { GameLockService } from '../realtime/game-lock.service';
import { RoomService } from '../realtime/room.service';
import { WsJwtGuard } from '../realtime/ws-jwt.guard';
import { AccessService } from '../access/access.service';
import { authenticateAndJoinRoom, runForClient } from '../realtime/socket-auth.util';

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
    private readonly access: AccessService,
    private readonly lock: GameLockService,
  ) {}

  handleConnection(client: Socket) {
    return authenticateAndJoinRoom(this.jwt, this.access, this.rooms, client);
  }

  /** Algo que narra el propio juego, como un descanso: ya está guardado */
  @OnEvent('narrative.raised')
  handleRaised({ campaignCode, event }: { campaignCode: string; event: GameEvent }) {
    const [first] = event.recipientIds ?? []; // solo para algunos, como un aviso al máster
    if (first) return this.rooms.emitToAudience({ code: campaignCode, masterId: first }, event.recipientIds, '/narrative', 'narrative_event', event);
    this.server.to(this.rooms.campaignRoom(campaignCode)).emit('narrative_event', event);
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('raise_event')
  async raiseEvent(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { campaignId: string; type: 'NARRATION' | 'DECISION' | 'REWARD' | 'SYSTEM'; text: string; options?: (string | DecisionOption)[]; audience?: Audience },
  ) {
    return runForClient(client, async () => {
      const campaign = await this.access.assertMaster({ id: body.campaignId }, client.data.user.sub);
      return this.lock.campaign(campaign.id, async () => {
        await this.access.assertNotFinished(campaign.id);
        const event = await this.narrative.raiseEvent(body);
        this.rooms.emitToAudience(campaign, event.recipientIds, '/narrative', 'narrative_event', event);
        return event;
      });
    });
  }

  /** Un jugador dice qué opción prefiere; puede cambiarla hasta que el máster decida */
  @UseGuards(WsJwtGuard)
  @SubscribeMessage('vote_event')
  async voteEvent(@ConnectedSocket() client: Socket, @MessageBody() body: { eventId: string; option: string }) {
    return runForClient(client, async () => {
      const userId = client.data.user.sub;
      const campaign = await this.access.assertMember({ id: await this.narrative.campaignIdOf(body.eventId) }, userId);
      return this.lock.campaign(campaign.id, async () => {
        await this.access.assertNotFinished(campaign.id);
        const event = await this.narrative.vote(body.eventId, userId, body.option);
        this.rooms.emitToAudience(campaign, event.recipientIds, '/narrative', 'narrative_voted', { id: event.id, votes: event.votes });
      });
    });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('resolve_event')
  resolveEvent(@ConnectedSocket() client: Socket, @MessageBody() body: { eventId: string; resolution: string }) {
    return this.asMaster(client, body.eventId, 'narrative_resolved', () => this.narrative.resolveEvent(body.eventId, body.resolution));
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('cancel_event')
  cancelEvent(@ConnectedSocket() client: Socket, @MessageBody() body: { eventId: string }) {
    return this.asMaster(client, body.eventId, 'narrative_updated', () => this.narrative.cancel(body.eventId));
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('add_event_option')
  addOption(@ConnectedSocket() client: Socket, @MessageBody() body: { eventId: string; option: string | DecisionOption }) {
    return this.asMaster(client, body.eventId, 'narrative_updated', () => this.narrative.addOption(body.eventId, body.option));
  }

  /** El máster cambia una decisión, y la reciben los mismos a los que les llegó */
  private asMaster(client: Socket, eventId: string, announce: string, action: () => Promise<GameEvent>) {
    return runForClient(client, async () => {
      const campaign = await this.access.assertMaster({ id: await this.narrative.campaignIdOf(eventId) }, client.data.user.sub);
      return this.lock.campaign(campaign.id, async () => {
        await this.access.assertNotFinished(campaign.id);
        const event = await action();
        this.rooms.emitToAudience(campaign, event.recipientIds, '/narrative', announce, event);
        return event;
      });
    });
  }
}

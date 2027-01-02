import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { BadRequestException, UseGuards } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { DiceService, DiceVisibility } from './dice.service';
import type { AbilityCheck } from '@prisma/client';
import { CheckRequest, CheckService } from './check.service';
import { publicCheck } from './check.rules';
import { GameLockService } from '../realtime/game-lock.service';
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
    private readonly checks: CheckService,
    private readonly lock: GameLockService,
    private readonly rooms: RoomService,
    private readonly jwt: JwtService,
    private readonly access: AccessService,
  ) {}

  async handleConnection(client: Socket) {
    await authenticateAndJoinRoom(this.jwt, this.access, this.rooms, client, { spectators: false });
    if (!client.data.campaignCode) return;
    await runForClient(client, async () => {
      const { id, masterId } = await this.access.findCampaign({ code: client.data.campaignCode });
      const isMaster = client.data.user.sub === masterId;
      const checks = await this.checks.recent(id, isMaster ? undefined : client.data.user.sub);
      client.emit('checks', isMaster ? checks : checks.map(publicCheck));
    });
  }

  // --- Tiradas de atributo contra una dificultad ---------------------------

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('request_check')
  requestCheck(@ConnectedSocket() client: Socket, @MessageBody() body: { campaignCode: string } & CheckRequest) {
    return this.asMaster(client, body?.campaignCode, (id) => this.checks.request(id, body));
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('close_check')
  closeCheck(@ConnectedSocket() client: Socket, @MessageBody() body: { campaignCode: string; checkId: string }) {
    return this.asMaster(client, body?.campaignCode, (id) => this.checks.close(id, body.checkId));
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('roll_check')
  rollCheck(@ConnectedSocket() client: Socket, @MessageBody() body: { campaignCode: string; checkId: string }) {
    return runForClient(client, async () => {
      const userId = client.data.user.sub;
      const campaign = await this.access.assertMember({ code: body?.campaignCode }, userId);
      const { id } = campaign;
      await this.lock.campaign(id, async () => {
        await this.access.assertNotFinished(id);
        const { check, diceRoll } = await this.checks.roll(id, userId, body.checkId);
        this.announceCheck(campaign, check);
        this.rooms.emitToAudience(campaign, diceRoll.recipientIds, '/dice', 'dice_result', diceRoll);
      });
    });
  }

  private asMaster(client: Socket, campaignCode: string, action: (campaignId: string) => Promise<AbilityCheck>) {
    return runForClient(client, async () => {
      const campaign = await this.access.assertMaster({ code: campaignCode }, client.data.user.sub);
      const { id } = campaign;
      await this.lock.campaign(id, async () => {
        await this.access.assertNotFinished(id);
        this.announceCheck(campaign, await action(id));
      });
    });
  }

  /** El máster ha cambiado el personaje de un jugador con tiradas pendientes */
  @OnEvent('checks.changed')
  handleChecksChanged(event: { campaignCode: string; masterId: string; checks: AbilityCheck[] }) {
    for (const check of event.checks) this.announceCheck({ code: event.campaignCode, masterId: event.masterId }, check);
  }

  /** Alguien se ha ido de la campaña: nadie debe quedarse esperando su tirada */
  @OnEvent('lobby.memberLeft')
  async handleMemberLeft({ campaignCode }: { campaignCode: string }) {
    const campaign = await this.access.findCampaign({ code: campaignCode });
    await this.lock.campaign(campaign.id, async () => {
      for (const check of await this.checks.releaseAbsent(campaign.id)) this.announceCheck(campaign, check);
    });
  }

  /** Si la dificultad es secreta, solo la recibe el máster. Con `recipientIds`, solo la ven esos jugadores */
  private announceCheck({ code, masterId }: { code: string; masterId: string }, check: AbilityCheck) {
    const master = this.rooms.masterPrivateRoom(code);
    if (check.recipientIds.length === 0) this.server.to(this.rooms.campaignRoom(code)).except(master).emit('check_updated', publicCheck(check));
    for (const userId of check.recipientIds) if (userId !== masterId) this.rooms.emitToUser(code, userId, '/dice', 'check_updated', publicCheck(check));
    this.server.to(master).emit('check_updated', check);
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('roll')
  async handleRoll(@ConnectedSocket() client: Socket, @MessageBody() dto: RollCommandDto) {
    return runForClient(client, async () => {
      const userId = client.data.user.sub;
      const campaign = await this.access.assertMember({ code: dto.campaignCode }, userId);
      const { id, code, masterId } = campaign;
      const visibility = dto.visibility ?? 'all';
      if (!VISIBILITIES.includes(visibility)) throw new BadRequestException('Esa visibilidad no existe.');
      // El máster elige qué jugador la ve; la de un jugador es suya y del máster
      const target = visibility === 'player_only' && userId === masterId ? await this.player(id, dto.targetUserId) : undefined;
      // Como en las tiradas que pide el máster: con el nombre del personaje
      const rolledBy = (userId === masterId ? null : (await this.access.findPlayer(id, userId))?.name) ?? client.data.user.displayName ?? 'Jugador';
      const payload = await this.dice.rollInCampaign({
        campaignId: id, userId, rolledBy, command: String(dto.command ?? ''), visibility, target,
      });

      if (visibility === 'all') {
        this.rooms.emitToAudience(campaign, payload.recipientIds, '/dice', 'dice_result', payload);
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

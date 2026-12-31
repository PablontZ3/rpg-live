import { Injectable, OnModuleInit } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '../prisma.service';
import { GameLockService } from '../realtime/game-lock.service';
import { RoomService } from '../realtime/room.service';
import { isPlaying, sessionStart } from '../world/branches.rules';

/**
 * PlaySessionsService
 * ---------------------------------------------------------------------------
 * Desde cuándo está jugando cada campaña del mundo público (`playingSince`): con
 * el máster conectado y sin estar en pausa. Solo lo que hagan otras partidas
 * después de ese momento puede separar el mundo en dos ramas.
 */
@Injectable()
export class PlaySessionsService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService, private readonly rooms: RoomService, private readonly lock: GameLockService) {}

  /** Si el servidor se paró de golpe, de quien estaba dirigiendo no se apuntó que se iba */
  async onModuleInit() {
    await this.prisma.campaign.updateMany({ where: { playingSince: { not: null }, masterLeftAt: null }, data: { masterLeftAt: new Date() } });
  }

  @OnEvent('presence.changed')
  async update({ campaignCode: code }: { campaignCode: string }) {
    const campaign = await this.prisma.campaign.findUnique({ where: { code }, select: { id: true, sharedWorld: true } });
    if (!campaign?.sharedWorld) return;
    await this.lock.campaign(campaign.id, async () => {
      const now = await this.prisma.campaign.findUnique({ where: { id: campaign.id }, select: { masterId: true, status: true, playingSince: true, masterLeftAt: true } });
      if (!now) return;
      const { masterId, status, ...session } = now;
      const isHere = this.rooms.isConnected(code, masterId);
      const next = isHere
        ? { playingSince: isPlaying(status) ? sessionStart(session, new Date()) : null, masterLeftAt: null }
        : { playingSince: session.playingSince, masterLeftAt: session.masterLeftAt ?? new Date() };
      if (next.playingSince?.getTime() === session.playingSince?.getTime() && next.masterLeftAt?.getTime() === session.masterLeftAt?.getTime()) return;
      await this.prisma.campaign.update({ where: { id: campaign.id }, data: next });
    });
  }
}

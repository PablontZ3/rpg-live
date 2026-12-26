import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { CombatLogEvent, hasSomethingToTell } from './combat.log';

/** Con esto se recupera un combate largo entero sin mandar una lista sin fin */
const MAX_EVENTS = 200;

/** Guarda lo que va pasando en cada combate, para que recargar o volver tarde no lo borre */
@Injectable()
export class CombatLogService {
  constructor(private readonly prisma: PrismaService) {}

  async record(combatId: string, event: CombatLogEvent) {
    if (!hasSomethingToTell(event)) return;
    await this.prisma.combatLogEntry.create({ data: { combatId, entry: event as unknown as Prisma.InputJsonValue } });
  }

  /** El combate en curso o, si no hay, el último que hubo, con su registro */
  async latest(campaignId: string) {
    const combat = await this.prisma.combat.findFirst({
      where: { campaignId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, status: true, outcome: true, summary: true, log: { orderBy: { id: 'desc' }, take: MAX_EVENTS } },
    });
    if (!combat) return null;
    const { log, ...rest } = combat;
    return { ...rest, events: log.reverse().map((l) => ({ ...(l.entry as object), at: l.createdAt })) };
  }

  result(combatId: string) {
    return this.prisma.combat.findUnique({ where: { id: combatId }, select: { outcome: true, summary: true } });
  }
}

import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

interface RaiseEventInput {
  campaignId: string;
  type: 'NARRATION' | 'DECISION' | 'REWARD' | 'SYSTEM';
  text: string;
  options?: string[];
}

@Injectable()
export class NarrativeService {
  constructor(private readonly prisma: PrismaService) {}

  raiseEvent(input: RaiseEventInput) {
    return this.prisma.gameEvent.create({
      data: {
        campaignId: input.campaignId,
        type: input.type,
        text: input.text,
        options: input.options ?? undefined,
      },
    });
  }

  async campaignIdOf(eventId: string): Promise<string> {
    const event = await this.prisma.gameEvent.findUnique({ where: { id: eventId }, select: { campaignId: true } });
    if (!event) throw new NotFoundException('Evento no encontrado.');
    return event.campaignId;
  }

  /** El resultado de una decisión lo fija siempre el máster */
  resolveEvent(eventId: string, resolution: string) {
    return this.prisma.gameEvent.update({ where: { id: eventId }, data: { resolution } });
  }

  grantReward(campaignId: string, text: string) {
    return this.raiseEvent({ campaignId, type: 'REWARD', text });
  }
}

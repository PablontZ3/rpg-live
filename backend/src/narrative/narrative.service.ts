import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { requireText } from '../common/validators/text';
import { olderThan } from '../common/history';
import { PrismaService } from '../prisma.service';

/** Una opción de una decisión, con la recompensa que da si el máster la elige */
export interface DecisionOption {
  label: string;
  itemId?: string;
  goldReward?: number;
  xpReward?: number;
}

interface RaiseEventInput {
  campaignId: string;
  type: 'NARRATION' | 'DECISION' | 'REWARD' | 'SYSTEM';
  text: string;
  options?: (string | DecisionOption)[];
}

const labelOf = (option: unknown) => (typeof option === 'string' ? option : (option as DecisionOption | null)?.label);
const rewardOf = (amount: unknown) => (Number.isSafeInteger(amount) && (amount as number) > 0 ? (amount as number) : undefined);

function readOption(option: string | DecisionOption): DecisionOption {
  const label = requireText(labelOf(option), 'La opción', 200);
  if (typeof option === 'string') return { label };
  const { itemId, goldReward, xpReward } = option;
  const gold = rewardOf(goldReward);
  const xp = rewardOf(xpReward);
  return {
    label,
    ...(typeof itemId === 'string' && itemId ? { itemId } : {}),
    ...(gold ? { goldReward: gold } : {}),
    ...(xp ? { xpReward: xp } : {}),
  };
}

@Injectable()
export class NarrativeService {
  constructor(private readonly prisma: PrismaService) {}

  raiseEvent(input: RaiseEventInput) {
    const text = requireText(input.text, 'El texto', 5000);
    const options = Array.isArray(input.options) ? input.options.map(readOption) : [];
    if (input.type === 'DECISION' && new Set(options.map((o) => o.label)).size < Math.max(2, options.length)) {
      throw new BadRequestException('Una decisión necesita al menos dos opciones distintas.');
    }
    return this.prisma.gameEvent.create({
      data: {
        campaignId: input.campaignId,
        type: input.type,
        text,
        options: options.length > 0 ? (options as unknown as Prisma.InputJsonValue) : undefined,
      },
    });
  }

  /** Lo narrado, del más nuevo al más antiguo: lo último, o lo anterior a `before` */
  history(campaignId: string, before?: string) {
    return this.prisma.gameEvent.findMany({ where: { campaignId }, ...olderThan(before) });
  }

  async campaignIdOf(eventId: string): Promise<string> {
    const event = await this.prisma.gameEvent.findUnique({ where: { id: eventId }, select: { campaignId: true } });
    if (!event) throw new NotFoundException('Evento no encontrado.');
    return event.campaignId;
  }

  /** El resultado de una decisión lo fija siempre el máster */
  async resolveEvent(eventId: string, resolution: string) {
    const { options } = await this.prisma.gameEvent.findUniqueOrThrow({ where: { id: eventId } });
    const text = requireText(resolution, 'La resolución', 200);
    // Las antiguas pueden no tener opciones: se cierran con cualquier texto
    if (Array.isArray(options) && options.length > 0 && !options.some((o) => labelOf(o) === text)) {
      throw new BadRequestException('Esa opción no estaba en la decisión.');
    }
    const { count } = await this.prisma.gameEvent.updateMany({ where: { id: eventId, resolution: null }, data: { resolution: text } });
    if (count === 0) throw new BadRequestException('Esa decisión ya está resuelta.');
    return this.prisma.gameEvent.findUniqueOrThrow({ where: { id: eventId } });
  }

  grantReward(campaignId: string, text: string) {
    return this.raiseEvent({ campaignId, type: 'REWARD', text });
  }
}

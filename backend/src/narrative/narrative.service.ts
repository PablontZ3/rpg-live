import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { requireText } from '../common/validators/text';
import { Audience, audienceIds, receivedBy } from '../campaigns/scenes';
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
  /** Con el grupo separado, a qué escena va */
  audience?: Audience;
}

const CLOSED = 'Esa decisión ya está resuelta o cancelada.';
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

  async raiseEvent(input: RaiseEventInput) {
    const text = requireText(input.text, 'El texto', 5000);
    const options = Array.isArray(input.options) ? input.options.map(readOption) : [];
    if (input.type === 'DECISION' && new Set(options.map((o) => o.label)).size < Math.max(2, options.length)) {
      throw new BadRequestException('Una decisión necesita al menos dos opciones distintas.');
    }
    const recipientIds = audienceIds(await this.members(input.campaignId), input.audience);
    return this.prisma.gameEvent.create({
      data: {
        campaignId: input.campaignId,
        type: input.type,
        text,
        recipientIds,
        options: options.length > 0 ? (options as unknown as Prisma.InputJsonValue) : undefined,
      },
    });
  }

  private members(campaignId: string) {
    return this.prisma.campaignMember.findMany({ where: { campaignId, kicked: false }, select: { userId: true, scene: true } });
  }

  /** Lo narrado, del más nuevo al más antiguo: lo último, o lo anterior a `before`. `playerId`: solo lo que le llegó a ese jugador */
  history(campaignId: string, before?: string, playerId?: string) {
    return this.prisma.gameEvent.findMany({ where: { campaignId, ...(playerId ? receivedBy(playerId) : {}) }, ...olderThan(before) });
  }

  async campaignIdOf(eventId: string): Promise<string> {
    const event = await this.prisma.gameEvent.findUnique({ where: { id: eventId }, select: { campaignId: true } });
    if (!event) throw new NotFoundException('Evento no encontrado.');
    return event.campaignId;
  }

  /** Solo orienta: el resultado lo sigue fijando el máster. Hay que llamarlo dentro de la cola de la campaña */
  async vote(eventId: string, userId: string, option: string) {
    const { campaignId, options, votes, recipientIds } = await this.openDecision(eventId);
    if (!Array.isArray(options) || !options.some((o) => labelOf(o) === option)) throw new BadRequestException('Esa opción no estaba en la decisión.');
    const plays = (await this.members(campaignId)).some((m) => m.userId === userId);
    if (!plays || (recipientIds.length > 0 && !recipientIds.includes(userId))) throw new BadRequestException('Esa decisión no es para ti.');
    return this.prisma.gameEvent.update({ where: { id: eventId }, data: { votes: { ...(votes as Record<string, string> | null), [userId]: option } } });
  }

  /** El resultado de una decisión lo fija siempre el máster */
  async resolveEvent(eventId: string, resolution: string) {
    const { options } = await this.prisma.gameEvent.findUniqueOrThrow({ where: { id: eventId } });
    const text = requireText(resolution, 'La resolución', 200);
    // Las antiguas pueden no tener opciones: se cierran con cualquier texto
    if (Array.isArray(options) && options.length > 0 && !options.some((o) => labelOf(o) === text)) {
      throw new BadRequestException('Esa opción no estaba en la decisión.');
    }
    const { count } = await this.prisma.gameEvent.updateMany({ where: { id: eventId, resolution: null, cancelled: false }, data: { resolution: text } });
    if (count === 0) throw new BadRequestException(CLOSED);
    return this.prisma.gameEvent.findUniqueOrThrow({ where: { id: eventId } });
  }

  /** Se retira sin elegir nada, y se queda en la historia como cancelada */
  async cancel(eventId: string) {
    await this.openDecision(eventId);
    return this.prisma.gameEvent.update({ where: { id: eventId }, data: { cancelled: true } });
  }

  /** Lo que se les ocurre a los jugadores y no estaba previsto. Los votos ya dados se conservan */
  async addOption(eventId: string, option: string | DecisionOption) {
    const { options } = await this.openDecision(eventId);
    const added = readOption(option);
    const current = Array.isArray(options) ? options : [];
    if (current.some((o) => labelOf(o) === added.label)) throw new BadRequestException('Esa opción ya está en la decisión.');
    return this.prisma.gameEvent.update({ where: { id: eventId }, data: { options: [...current, added] as unknown as Prisma.InputJsonValue } });
  }

  private async openDecision(eventId: string) {
    const event = await this.prisma.gameEvent.findUniqueOrThrow({ where: { id: eventId } });
    if (event.type !== 'DECISION' || event.resolution !== null || event.cancelled) throw new BadRequestException(CLOSED);
    return event;
  }

  grantReward(campaignId: string, text: string) {
    return this.raiseEvent({ campaignId, type: 'REWARD', text });
  }
}

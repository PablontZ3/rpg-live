import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { requireText } from '../common/validators/text';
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
    const text = requireText(input.text, 'El texto', 5000);
    const options = Array.isArray(input.options) ? [...new Set(input.options.map((o) => requireText(o, 'Una opción', 200)))] : [];
    if (input.type === 'DECISION' && options.length < 2) {
      throw new BadRequestException('Una decisión necesita al menos dos opciones distintas.');
    }
    return this.prisma.gameEvent.create({
      data: {
        campaignId: input.campaignId,
        type: input.type,
        text,
        options: options.length > 0 ? options : undefined,
      },
    });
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
    if (Array.isArray(options) && options.length > 0 && !options.includes(text)) {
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

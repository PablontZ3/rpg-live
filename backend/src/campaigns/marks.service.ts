import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AccessService } from '../access/access.service';
import { requireText } from '../common/validators/text';
import { PrismaService } from '../prisma.service';
import { GameLockService } from '../realtime/game-lock.service';
import { MAX_MARK } from './dto/mark.dto';

const MAX_MARKS = 8;

/**
 * Marcas de un personaje en una campaña: lo que la historia le ha hecho («maldito», «vuelto niño»).
 * Las pone el máster, las leen todos y no cambian ninguna regla. Son del personaje en esa campaña:
 * si juega en otra, allí no salen, y si vuelve a esta, las conserva.
 */
@Injectable()
export class MarksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly lock: GameLockService,
    private readonly events: EventEmitter2,
  ) {}

  add(campaignId: string, masterId: string, characterId: string, text: string) {
    return this.change(campaignId, masterId, async () => {
      const mark = requireText(text, 'La marca', MAX_MARK);
      if ((await this.prisma.campaignMember.count({ where: { campaignId, characterId, kicked: false } })) === 0) throw new NotFoundException('Ese personaje ya no está en la campaña.');
      const marks = await this.prisma.characterMark.findMany({ where: { campaignId, characterId } });
      if (marks.some((m) => m.text.toLowerCase() === mark.toLowerCase())) throw new BadRequestException('Ya tiene esa marca.');
      if (marks.length >= MAX_MARKS) throw new BadRequestException(`Un personaje no puede llevar más de ${MAX_MARKS} marcas: quita alguna.`);
      return this.prisma.characterMark.create({ data: { campaignId, characterId, text: mark } });
    });
  }

  /** Quitar una que ya no está no es un error: el resultado es el que se pedía */
  remove(campaignId: string, masterId: string, markId: string) {
    return this.change(campaignId, masterId, async () => {
      await this.prisma.characterMark.deleteMany({ where: { id: markId, campaignId } });
      return { id: markId };
    });
  }

  private async change<T>(campaignId: string, masterId: string, action: () => Promise<T>): Promise<T> {
    const { code } = await this.access.assertMaster({ id: campaignId }, masterId);
    return this.lock.campaign(campaignId, async () => {
      await this.access.assertNotFinished(campaignId);
      const result = await action();
      this.events.emit('lobby.campaignChanged', { campaignCode: code });
      return result;
    });
  }
}

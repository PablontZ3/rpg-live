import { ForbiddenException, Injectable } from '@nestjs/common';
import { receivedBy } from '../campaigns/scenes';
import { olderThan } from '../common/history';
import { PrismaService } from '../prisma.service';

/** Con quién firma cada mensaje: el personaje si lo hay, y si no la cuenta (el máster) */
export const CHAT_AUTHOR = {
  author: { select: { displayName: true } },
  character: { select: { name: true, classId: true, portraitId: true, colorId: true } },
  recipient: { select: { displayName: true } },
} as const;

@Injectable()
export class ChatService {
  constructor(private readonly prisma: PrismaService) {}

  /** Últimos mensajes, o los anteriores a `before`, del más antiguo al más nuevo. Los privados solo los ven el máster, quien los escribió y a quien van dirigidos */
  async history(campaignId: string, userId: string, before?: string) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, OR: [{ masterId: userId }, { members: { some: { userId, kicked: false } } }] },
      select: { masterId: true },
    });
    if (!campaign) throw new ForbiddenException('No participas en esta campaña.');

    const messages = await this.prisma.chatMessage.findMany({
      where: {
        campaignId,
        ...(campaign.masterId === userId ? {} : { AND: [{ OR: [{ channel: { not: 'MASTER_PRIVATE' as const } }, { authorId: userId }, { recipientId: userId }] }, receivedBy(userId)] }),
      },
      include: CHAT_AUTHOR,
      ...olderThan(before),
    });
    return messages.reverse();
  }
}

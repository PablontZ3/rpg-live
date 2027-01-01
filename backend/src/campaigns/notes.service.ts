import { Injectable } from '@nestjs/common';
import { AccessService } from '../access/access.service';
import { PrismaService } from '../prisma.service';

/** El cuaderno de cada uno en cada campaña. Nadie más lo lee, tampoco el máster: por eso va en su tabla y no en los datos de la campaña */
@Injectable()
export class NotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  async read(campaignId: string, userId: string) {
    await this.access.assertMember({ id: campaignId }, userId);
    const notes = await this.prisma.campaignNotes.findUnique({ where: { campaignId_userId: { campaignId, userId } } });
    return { text: notes?.text ?? '' };
  }

  /** También con la campaña terminada: son suyas, no de la partida */
  async save(campaignId: string, userId: string, text: string) {
    await this.access.assertMember({ id: campaignId }, userId);
    await this.prisma.campaignNotes.upsert({
      where: { campaignId_userId: { campaignId, userId } },
      create: { campaignId, userId, text },
      update: { text },
    });
    return { text };
  }
}

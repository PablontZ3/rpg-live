import { ConflictException, Injectable } from '@nestjs/common';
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
  async save(campaignId: string, userId: string, text: string, before?: string) {
    await this.access.assertMember({ id: campaignId }, userId);
    // No un `upsert` con `update` vacío: con dos primeras escrituras a la vez, una fallaría
    await this.prisma.campaignNotes.createMany({ data: [{ campaignId, userId, text: '' }], skipDuplicates: true });
    // La comprobación va en la misma escritura: entre leer y guardar podría colarse el otro dispositivo
    const { count } = await this.prisma.campaignNotes.updateMany({ where: { campaignId, userId, ...(before !== undefined ? { text: before } : {}) }, data: { text } });
    if (count === 0) throw new ConflictException('Has escrito en tus notas desde otro dispositivo.');
    return { text };
  }
}

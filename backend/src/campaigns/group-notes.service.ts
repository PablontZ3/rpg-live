import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AccessService } from '../access/access.service';
import { requireText } from '../common/validators/text';
import { PrismaService } from '../prisma.service';
import { MAX_GROUP_NOTE } from './dto/notes.dto';

export const MAX_GROUP_NOTES = 300;

/**
 * El cuaderno del grupo: lo leen y escriben todos los de la campaña, máster incluido. Va por apuntes
 * sueltos, y no en un solo texto, para que dos personas escribiendo a la vez no se estorben.
 */
@Injectable()
export class GroupNotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly events: EventEmitter2,
  ) {}

  async list(campaignId: string, userId: string) {
    await this.access.assertMember({ id: campaignId }, userId);
    return this.prisma.groupNote.findMany({ where: { campaignId }, orderBy: { createdAt: 'asc' } });
  }

  /** También con la campaña terminada, como las notas de cada uno y el chat */
  async add(campaignId: string, userId: string, text: string) {
    const campaign = await this.access.assertMember({ id: campaignId }, userId);
    if ((await this.prisma.groupNote.count({ where: { campaignId } })) >= MAX_GROUP_NOTES) throw new BadRequestException(`El cuaderno del grupo está lleno: caben ${MAX_GROUP_NOTES} apuntes. Borrad alguno.`);
    const author = campaign.masterId === userId ? 'Máster' : (await this.access.findPlayer(campaignId, userId))!.name;
    const note = await this.prisma.groupNote.create({ data: { campaignId, userId, author, text: this.valid(text) } });
    this.announce(campaign.code);
    return note;
  }

  async edit(campaignId: string, userId: string, noteId: string, text: string) {
    const { campaign, note } = await this.find(campaignId, userId, noteId);
    if (note.userId !== userId) throw new ForbiddenException('Ese apunte es de otra persona: solo lo cambia quien lo escribió.');
    const updated = await this.prisma.groupNote.update({ where: { id: note.id }, data: { text: this.valid(text) } });
    this.announce(campaign.code);
    return updated;
  }

  async remove(campaignId: string, userId: string, noteId: string) {
    const { campaign, note } = await this.find(campaignId, userId, noteId);
    if (note.userId !== userId && campaign.masterId !== userId) throw new ForbiddenException('Ese apunte es de otra persona: solo lo borran quien lo escribió y el máster.');
    await this.prisma.groupNote.deleteMany({ where: { id: note.id } });
    this.announce(campaign.code);
    return { id: note.id };
  }

  private valid(text: string) {
    return requireText(text, 'El apunte', MAX_GROUP_NOTE);
  }

  private async find(campaignId: string, userId: string, noteId: string) {
    const campaign = await this.access.assertMember({ id: campaignId }, userId);
    const note = await this.prisma.groupNote.findFirst({ where: { id: noteId, campaignId } });
    if (!note) throw new NotFoundException('Ese apunte ya no está: alguien lo ha borrado.');
    return { campaign, note };
  }

  private announce(campaignCode: string) {
    this.events.emit('lobby.groupNotesChanged', { campaignCode });
  }
}

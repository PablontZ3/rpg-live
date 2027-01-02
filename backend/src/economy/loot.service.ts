import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { CharactersService } from '../characters/characters.service';
import { lockCharacters } from '../characters/inventory.util';
import { LootShare, Spoils, describeSpoils, isEmpty, shareProblem } from './loot.rules';

/** El botín de cada victoria espera en `Combat.loot` hasta que el máster lo reparte. En una derrota es lo que les quitaron, con `owners`, por si lo recuperan */
@Injectable()
export class LootService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly characters: CharactersService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async pending(campaignId: string) {
    const combats = await this.prisma.combat.findMany({
      where: { campaignId, loot: { not: Prisma.AnyNull } },
      orderBy: { finishedAt: 'asc' },
      select: { id: true, finishedAt: true, loot: true, outcome: true },
    });
    return combats.map(({ id, finishedAt, loot, outcome }) => ({ combatId: id, finishedAt, isLost: outcome === 'defeat', ...(loot as unknown as Spoils) }));
  }

  /** Sin repartos, se deja allí. Se hace una sola vez, y lo no repartido se pierde */
  async distribute(campaignId: string, combatId: string, wanted: LootShare[]) {
    const shares = wanted.filter((s) => !isEmpty(s));
    const campaign = await this.prisma.campaign.findUniqueOrThrow({
      where: { id: campaignId },
      select: { code: true, members: { where: { kicked: false, characterId: { not: null } }, select: { character: { select: { id: true, name: true } } } } },
    });
    const names = new Map(campaign.members.map((m) => [m.character!.id, m.character!.name]));
    if (shares.some((s) => !names.has(s.characterId))) throw new BadRequestException('Ese personaje ya no está en la campaña: revisa el reparto.');

    const isLost = await this.prisma.$transaction(async (tx) => {
      const combat = await tx.combat.findFirst({ where: { id: combatId, campaignId } });
      if (!combat) throw new NotFoundException('Combate no encontrado.');
      if (!combat.loot) throw new BadRequestException('Ese botín ya se ha repartido.');
      const problem = shareProblem(combat.loot as unknown as Spoils, shares);
      if (problem) throw new BadRequestException(problem);
      // Condicional en la propia escritura: dos clics seguidos no lo dan dos veces
      const { count } = await tx.combat.updateMany({ where: { id: combatId, loot: { not: Prisma.AnyNull } }, data: { loot: Prisma.DbNull } });
      if (count === 0) throw new BadRequestException('Ese botín ya se ha repartido.');
      if (shares.length > 0) await lockCharacters(tx, ...shares.map((s) => s.characterId));
      for (const { characterId, ...spoils } of shares) await this.characters.grantSpoils(tx, characterId, spoils);
      return combat.outcome === 'defeat';
    });

    const itemName = (id: string) => this.content.findById('items', id).name;
    const text = shares.length > 0
      ? `${isLost ? 'El grupo recupera lo que le quitaron' : 'Reparto del botín'}. ${shares.map((s) => `${names.get(s.characterId)}: ${describeSpoils(s, itemName)}`).join('. ')}.`
      : isLost ? 'El grupo da por perdido lo que le quitaron.' : 'El grupo deja el botín donde estaba.';
    const event = await this.prisma.gameEvent.create({ data: { campaignId, type: 'NARRATION', text, automatic: true } });
    this.eventEmitter.emit('narrative.raised', { campaignCode: campaign.code, event });
    this.eventEmitter.emit('lobby.campaignChanged', { campaignCode: campaign.code });
    return { message: text };
  }
}

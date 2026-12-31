import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { CharactersService } from '../characters/characters.service';
import { RestType, restedVitals } from '../characters/rest.rules';
import { ContentService } from '../content/content.service';
import { PrismaService } from '../prisma.service';
import { dateText } from '../world/calendar.rules';

export interface Traveller { id: string; name: string }

/** El tiempo de una partida: los días que pasan y lo que recupera el grupo al descansar. Se llama ya dentro de la cola */
@Injectable()
export class TimeService {
  constructor(private readonly prisma: PrismaService, private readonly content: ContentService, private readonly characters: CharactersService) {}

  date(days: number): string {
    return dateText(days, this.content.findAll('calendar')[0]);
  }

  /** Las dos escrituras que hacen que pasen días, para meterlas en la transacción de quien los gasta */
  pass(campaignId: string, days: number, db: Prisma.TransactionClient = this.prisma) {
    return [
      db.campaign.update({ where: { id: campaignId }, data: { days: { increment: days } } }),
      db.dayPassed.create({ data: { campaignId, days } }),
    ];
  }

  async party(campaignId: string): Promise<Traveller[]> {
    const members = await this.prisma.campaignMember.findMany({
      where: { campaignId, kicked: false, characterId: { not: null } },
      select: { character: { select: { id: true, name: true } } },
    });
    return members.map((m) => m.character!);
  }

  /** Descansan todos, también los NPC, menos quien está peleando en otra campaña. Devuelve quiénes son esos */
  async rest(campaignId: string, party: Traveller[], type: RestType): Promise<{ rested: number; busy: Traveller[] }> {
    const fights = await this.prisma.combatParticipant.findMany({ where: { characterId: { in: party.map((c) => c.id) }, combat: { status: 'ACTIVE' } }, select: { characterId: true } });
    const busy = party.filter((c) => fights.some((f) => f.characterId === c.id));
    const resting = party.filter((c) => !busy.includes(c));
    for (const { id } of resting) await this.characters.rest(id, type);
    if (resting.length > 0) await this.restNpcs(campaignId, type);
    return { rested: resting.length, busy };
  }

  private async restNpcs(campaignId: string, type: RestType) {
    const npcs = await this.prisma.npcInstance.findMany({ where: { campaignId, currentHp: { not: null }, maxHp: { not: null } } });
    for (const { id, currentHp, maxHp } of npcs) {
      const { hp } = restedVitals(type, { hp: currentHp!, mp: 0 }, { hp: maxHp!, mp: 0 });
      if (hp !== currentHp) await this.prisma.npcInstance.update({ where: { id }, data: { currentHp: hp } });
    }
  }
}

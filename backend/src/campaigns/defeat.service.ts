import { BadRequestException, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { AccessService } from '../access/access.service';
import { CharactersService } from '../characters/characters.service';
import { lockCharacters } from '../characters/inventory.util';
import { recovered } from '../characters/rest.rules';
import { ContentService } from '../content/content.service';
import { PrismaService } from '../prisma.service';
import { GameLockService } from '../realtime/game-lock.service';
import { readPosition, storedPosition } from '../world/world.service';
import { Defeat, OpenDefeat, consequencesText, goldTaken } from './defeat.rules';
import { ResolveDefeatDto } from './dto/defeat.dto';
import { PlacesService } from './places.service';
import { isSplit, sceneIdsOf } from './scenes';
import { TimeService } from './time.service';

/** El grupo ha perdido un combate: el máster elige cómo sigue la historia, y aquí se aplica de una vez */
@Injectable()
export class DefeatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly access: AccessService,
    private readonly lock: GameLockService,
    private readonly characters: CharactersService,
    private readonly places: PlacesService,
    private readonly time: TimeService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async resolve(campaignId: string, masterId: string, { defeatId, text, days, goldLoss }: ResolveDefeatDto) {
    const { code } = await this.access.assertMaster({ id: campaignId }, masterId);
    if (!text.trim()) throw new BadRequestException('Escribe qué les cuentas a los jugadores.');
    const chosen: Defeat = this.content.findById('defeats', defeatId);
    const everyone = await this.time.party(campaignId);

    return this.lock.characters(everyone.map((c) => c.id), async () => {
      const { open, from } = await this.pending(campaignId);
      if (open.defeatId) throw new BadRequestException('Ya has contado qué pasó tras esta derrota.');

      // Solo les pasa a quienes lucharon y siguen en la campaña
      const fighters = await this.prisma.combatParticipant.findMany({ where: { combatId: open.combatId }, select: { characterId: true, npcId: true } });
      const members = await this.prisma.campaignMember.findMany({ where: { campaignId, kicked: false }, select: { userId: true, characterId: true, scene: true } });
      const fought = members.filter((m) => fighters.some((f) => f.characterId && f.characterId === m.characterId));
      const elsewhere = await this.prisma.combatParticipant.findMany({ where: { characterId: { in: fought.map((m) => m.characterId!) }, combat: { status: 'ACTIVE' } }, select: { characterId: true } });
      const party = everyone.filter((c) => fought.some((m) => m.characterId === c.id) && !elsewhere.some((e) => e.characterId === c.id));

      // Con el grupo separado, los de la otra escena siguen donde estaban, y la posición es una sola para todos
      const world = chosen.refuge && from && !isSplit(members) ? await this.places.worldOf(campaignId) : null;
      const refuge = world && world.refuge(from!);
      const place = refuge ? world!.describe({ x: refuge.x, y: refuge.y, z: 0 }).text : null;

      const { event, message } = await this.prisma.$transaction(async (tx) => {
        const taken = await this.takeGold(tx, party, goldLoss);
        // Queda junto al botín: el máster lo devuelve si lo recuperan (economy/loot.service.ts)
        if (taken.length > 0) {
          const loot = { gold: taken.reduce((sum, t) => sum + t.gold, 0), items: [], owners: taken.map(({ characterId, gold }) => ({ characterId, gold })) };
          await tx.combat.update({ where: { id: open.combatId }, data: { loot } });
        }
        const message = `${text.trim()}\n\n${consequencesText({ recovery: chosen.recovery, days, taken, place })}`;
        const event = await tx.gameEvent.create({ data: { campaignId, type: 'NARRATION', text: message, recipientIds: sceneIdsOf(members, fought.map((m) => m.userId)) } });
        await tx.campaign.update({
          where: { id: campaignId },
          data: {
            defeat: { ...open, defeatId, since: new Date().toISOString() },
            ...(refuge ? { ...storedPosition({ x: refuge.x, y: refuge.y, z: 0 }), openShopId: null, journey: Prisma.DbNull } : {}),
          },
        });
        if (days > 0) await Promise.all(this.time.pass(campaignId, days, tx));
        for (const { npcId } of fighters) if (npcId) await this.wakeNpc(tx, npcId, chosen.recovery);
        return { event, message };
      });
      for (const { id } of party) await this.characters.recover(id, chosen.recovery);

      this.eventEmitter.emit('narrative.raised', { campaignCode: code, event });
      this.eventEmitter.emit('lobby.campaignChanged', { campaignCode: code });
      return { message };
    }, campaignId);
  }

  /** Ya está resuelta, o el máster la cuenta a su manera */
  async dismiss(campaignId: string, masterId: string) {
    const { code } = await this.access.assertMaster({ id: campaignId }, masterId);
    return this.lock.campaign(campaignId, async () => {
      await this.access.assertNotFinished(campaignId);
      await this.prisma.campaign.update({ where: { id: campaignId }, data: { defeat: Prisma.DbNull } });
      this.eventEmitter.emit('lobby.campaignChanged', { campaignCode: code });
      return {};
    });
  }

  private async pending(campaignId: string) {
    await this.access.assertNotFinished(campaignId);
    const campaign = await this.prisma.campaign.findUniqueOrThrow({ where: { id: campaignId }, select: { defeat: true, worldX: true, worldY: true, worldZ: true } });
    const open = campaign.defeat as unknown as OpenDefeat | null; // empezar otro combate la borra
    if (!open) throw new BadRequestException('No hay ninguna derrota por resolver.');
    return { open, from: readPosition(campaign) };
  }

  private async takeGold(tx: Prisma.TransactionClient, party: { id: string; name: string }[], share: number) {
    if (share === 0 || party.length === 0) return [];
    await lockCharacters(tx, ...party.map((c) => c.id));
    const purses = await tx.character.findMany({ where: { id: { in: party.map((c) => c.id) } }, select: { id: true, gold: true } });
    const taken = goldTaken(purses, share);
    for (const { characterId, gold } of taken) await tx.character.update({ where: { id: characterId }, data: { gold: { decrement: gold } } });
    return taken.map((t) => ({ ...t, name: party.find((c) => c.id === t.characterId)!.name }));
  }

  private async wakeNpc(tx: Prisma.TransactionClient, npcId: string, share: number) {
    const npc = await tx.npcInstance.findUnique({ where: { id: npcId }, select: { currentHp: true, maxHp: true } });
    if (npc?.currentHp == null || npc.maxHp == null) return;
    await tx.npcInstance.update({ where: { id: npcId }, data: { currentHp: recovered(npc.currentHp, npc.maxHp, share) } });
  }
}

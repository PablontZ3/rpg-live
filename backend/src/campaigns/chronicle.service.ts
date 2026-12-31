import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Deed, Prisma } from '@prisma/client';
import { AccessService } from '../access/access.service';
import { ContentService } from '../content/content.service';
import { PrismaService } from '../prisma.service';
import { GameLockService } from '../realtime/game-lock.service';
import { Hero, Outcome, Subject, SubjectKind, findSubject, newsReach, newsText, outcomeProblem, ownSubjectId } from '../world/chronicle.rules';
import { Point, World } from '../world/world.rules';
import { readPosition } from '../world/world.service';
import { RecordDeedDto } from './dto/deed.dto';
import { PlacesService } from './places.service';

/** Cuánto de la crónica se mira de una vez, de lo más nuevo a lo más viejo */
const RECENT = 300;
const NEWS = 8;

const newestFirst = [{ createdAt: 'desc' as const }, { id: 'desc' as const }];
const heroesOf = (deed: Deed) => deed.heroes as unknown as Hero[];
const placeOf = ({ worldX, worldY }: Pick<Deed, 'worldX' | 'worldY'>): Point | null => (worldX === null || worldY === null ? null : { x: worldX, y: worldY });

/**
 * ChronicleService
 * ---------------------------------------------------------------------------
 * Las hazañas de los grupos. Una campaña privada tiene su propio mundo y solo ve
 * las suyas; las públicas comparten uno. Nada de lo que hacen los demás cambia
 * una partida por sí solo: es su máster quien cuenta cada noticia.
 */
@Injectable()
export class ChronicleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly places: PlacesService,
    private readonly access: AccessService,
    private readonly lock: GameLockService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async read(campaignId: string, userId: string) {
    const { masterId } = await this.access.assertMember({ id: campaignId }, userId);
    const [map, own, told] = await Promise.all([
      this.places.worldOf(campaignId),
      this.prisma.deed.findMany({ where: { campaignId }, orderBy: newestFirst }),
      this.prisma.deedNews.findMany({ where: { campaignId }, orderBy: newestFirst, select: { id: true, deedId: true, text: true, createdAt: true } }),
    ]);
    const basic = { own: own.map((deed) => this.view(deed, map)), told: told.map(({ id, text, createdAt }) => ({ id, text, createdAt })) };
    if (masterId !== userId) return { ...basic, master: null };

    const campaign = await this.campaign(campaignId);
    const listener = readPosition(campaign);
    const members = await this.prisma.campaignMember.findMany({ where: { campaignId, kicked: false }, select: { userId: true } });
    const everything = campaign.sharedWorld ? await this.prisma.deed.findMany({ where: { shared: true }, orderBy: newestFirst, take: RECENT }) : own;

    const now = new Date();
    const wasTold = new Set(told.map((n) => n.deedId));
    const entry = (deed: Deed) => {
      const isOwn = deed.campaignId === campaignId;
      const { news, hoursLeft } = this.hear(deed, map, listener, now);
      const known = heroesOf(deed).filter((h) => members.some((m) => m.userId === h.ownerId)).map((h) => h.name);
      return { ...this.view(deed, map), isOwn, isTold: wasTold.has(deed.id), hoursLeft: isOwn ? 0 : Math.ceil(hoursLeft), news: isOwn ? null : news, knownHere: isOwn ? [] : known };
    };
    const entries = everything.map(entry);
    // De cada uno, lo último que le ha pasado: así está el mundo
    const world = entries.filter((e, i) => entries.findIndex((other) => other.subjectId === e.subjectId) === i);
    return { ...basic, master: { world, news: entries.filter((e) => !e.isOwn && !e.isTold && e.hoursLeft === 0).slice(0, NEWS) } };
  }

  /** El máster da por hecho algo que ha pasado en su partida, y desde ese momento cuenta en su mundo */
  async record(campaignId: string, masterId: string, dto: RecordDeedDto) {
    const { code } = await this.access.assertMaster({ id: campaignId }, masterId);
    return this.lock.chronicle(campaignId, async () => {
      await this.access.assertNotFinished(campaignId);
      const campaign = await this.campaign(campaignId);
      const shared = campaign.sharedWorld;
      const scope: Prisma.DeedWhereInput = shared ? { shared } : { campaignId };

      const world = await this.places.worldOf(campaignId);
      const chosen = dto.placeId ? world.data.places.find((p) => p.id === dto.placeId) : null;
      if (dto.placeId && !chosen) throw new BadRequestException('Ese lugar no está en el mapa.');
      const group = readPosition(campaign);
      const known = dto.subjectId ? await this.known(dto.subjectId, scope, world) : null;
      // Lo que le pasa a un lugar, allí pasó, aunque el grupo ya se haya ido
      const at: Point | null = chosen ?? (known?.kind === 'place' ? known.at : null) ?? group ?? known?.at ?? null;
      const subject = known ?? this.invented(dto.subjectName, dto.subjectKind, at, world);

      const outcome: Outcome | undefined = this.outcomes().find((o) => o.id === dto.outcomeId);
      if (!outcome) throw new BadRequestException('Elige qué le pasó.');
      const last = await this.prisma.deed.findFirst({ where: { ...scope, subjectId: subject.id }, orderBy: newestFirst, select: { outcomeId: true } });
      const problem = outcomeProblem(subject, outcome, last && this.outcome(last.outcomeId));
      if (problem) throw new BadRequestException(problem);

      if (dto.questId) {
        if ((await this.prisma.quest.count({ where: { id: dto.questId, campaignId } })) === 0) throw new NotFoundException('Esa misión ya no está en la campaña.');
        if ((await this.prisma.deed.count({ where: { campaignId, questId: dto.questId } })) > 0) throw new BadRequestException('Lo de esa misión ya está en la crónica.');
      }

      const heroes = await this.heroes(campaignId, dto.characterIds);
      const text = /[.!?…»]$/.test(dto.text) ? dto.text : `${dto.text}.`;
      const [deed, event] = await this.prisma.$transaction([
        this.prisma.deed.create({
          data: {
            campaignId, shared, text, outcomeId: outcome.id, questId: dto.questId,
            subjectId: subject.id, subjectName: subject.name, subjectKind: subject.kind,
            worldX: at?.x, worldY: at?.y, heroes: heroes as unknown as Prisma.InputJsonValue,
          },
        }),
        this.prisma.gameEvent.create({ data: { campaignId, type: 'NARRATION', text: `Vuestra hazaña entra en la crónica de ${world.data.name}. ${text}` } }),
      ]);
      this.announce(code, event);
      return { message: shared ? 'Apuntado. Las demás partidas del mundo público lo irán sabiendo.' : 'Apuntado en la crónica de vuestro mundo.', deed: this.view(deed, world) };
    });
  }

  /** Si se apuntó por error. Lo que otros ya han contado en su mesa, allí se queda */
  async withdraw(campaignId: string, masterId: string, deedId: string) {
    const { code } = await this.access.assertMaster({ id: campaignId }, masterId);
    return this.lock.chronicle(campaignId, async () => {
      await this.access.assertNotFinished(campaignId);
      const { count } = await this.prisma.deed.deleteMany({ where: { id: deedId, campaignId } });
      if (count === 0) throw new NotFoundException('Esa hazaña ya no está en vuestra crónica.');
      this.announce(code);
      return { message: 'Retirada de la crónica.' };
    });
  }

  /** La noticia sale en la narración tal y como se oye donde está el grupo */
  async tell(campaignId: string, masterId: string, deedId: string) {
    const { code } = await this.access.assertMaster({ id: campaignId }, masterId);
    return this.lock.chronicle(campaignId, async () => {
      await this.access.assertNotFinished(campaignId);
      const campaign = await this.campaign(campaignId);
      const deed = campaign.sharedWorld ? await this.prisma.deed.findFirst({ where: { id: deedId, shared: true } }) : null;
      if (!deed) throw new NotFoundException('Esa noticia ya no está en la crónica.');
      if (deed.campaignId === campaignId) throw new BadRequestException('Eso lo hizo este grupo: ya lo saben.');
      if ((await this.prisma.deedNews.count({ where: { campaignId, deedId } })) > 0) throw new BadRequestException('Esa noticia ya se la has contado.');
      const { news: text } = this.hear(deed, await this.places.worldOf(campaignId), readPosition(campaign), new Date());
      const [, event] = await this.prisma.$transaction([
        this.prisma.deedNews.create({ data: { campaignId, deedId, text } }),
        this.prisma.gameEvent.create({ data: { campaignId, type: 'NARRATION', text } }),
      ]);
      this.announce(code, event);
      return { message: 'Contado: sale en la narración y se queda en su crónica.' };
    });
  }

  // ---------------------------------------------------------------------

  private campaign(id: string) {
    return this.prisma.campaign.findUniqueOrThrow({ where: { id }, select: { sharedWorld: true, worldX: true, worldY: true, worldZ: true } });
  }

  private outcomes(): Outcome[] {
    return this.content.findAll('outcomes');
  }

  /** null si se quitó de outcomes.json */
  private outcome(id: string): Outcome | null {
    return this.outcomes().find((o) => o.id === id) ?? null;
  }

  /** Alguien del mundo, o uno que otro máster se inventó y ya sale en esta crónica */
  private async known(id: string, scope: Prisma.DeedWhereInput, world: World): Promise<Subject> {
    const found = findSubject(id, { worlds: [world.data], figures: this.content.findAll('figures') });
    if (found) return found;
    const deed = await this.prisma.deed.findFirst({ where: { ...scope, subjectId: id }, orderBy: newestFirst });
    if (!deed) throw new BadRequestException('Elige a quién o a qué le pasó.');
    return { id, name: deed.subjectName, kind: deed.subjectKind as SubjectKind, at: placeOf(deed) };
  }

  private invented(name: string | undefined, kind: SubjectKind | undefined, at: Point | null, world: World): Subject {
    if (!name || !kind) throw new BadRequestException('Elige a quién o a qué le pasó.');
    const id = ownSubjectId(name, kind, at && (world.territoryAt(at)?.id ?? null));
    if (!id) throw new BadRequestException('Ese nombre no vale: escribe alguna letra.');
    return { id, name, kind, at };
  }

  private async heroes(campaignId: string, characterIds: string[]): Promise<Hero[]> {
    const wanted = new Set(characterIds);
    const members = await this.prisma.campaignMember.findMany({
      where: { campaignId, kicked: false, characterId: { in: [...wanted] } },
      orderBy: { joinedAt: 'asc' },
      select: { character: { select: { id: true, ownerId: true, name: true, raceId: true, classId: true, appearance: true } } },
    });
    if (members.length !== wanted.size) throw new BadRequestException('Alguno de esos personajes ya no está en la campaña.');
    const nameOf = (type: 'races' | 'classes', id: string): string => this.content.findAll(type).find((x) => x.id === id)?.name ?? id;
    return members.map(({ character }) => {
      const { id, ownerId, name, raceId, classId, appearance } = character!;
      return { characterId: id, ownerId, name, race: nameOf('races', raceId), className: nameOf('classes', classId), ...(appearance ? { appearance } : {}) };
    });
  }

  private hear(deed: Deed, world: World, listener: Point | null, now: Date) {
    const at = placeOf(deed);
    const reach = newsReach({ at, when: deed.createdAt }, listener, now);
    // Sin desenlace conocido no hay rumor que valga: se cuenta lo que escribió su máster
    const outcome = this.outcome(deed.outcomeId);
    const news = newsText({ ...deed, heroes: heroesOf(deed) }, outcome ?? { id: '', name: '', noun: 'algo que le pasó a alguien cerca', kinds: [] }, reach, at && this.nameAt(at, world));
    return { news, hoursLeft: reach.hoursLeft };
  }

  private nameAt(at: Point, world: World): string {
    return world.placeAt(at)?.name ?? world.territoryAt(at)?.name ?? 'alta mar';
  }

  /** Lo que se enseña: sin la campaña ni la cuenta de quien lo hizo */
  private view(deed: Deed, world: World) {
    const { id, text, subjectId, subjectName, subjectKind, outcomeId, questId, createdAt } = deed;
    const at = placeOf(deed);
    return { id, text, subjectId, subjectName, subjectKind, outcomeId, questId, createdAt, where: at && this.nameAt(at, world), heroes: heroesOf(deed).map((h) => h.name) };
  }

  private announce(campaignCode: string, event?: unknown) {
    if (event) this.eventEmitter.emit('narrative.raised', { campaignCode, event });
    this.eventEmitter.emit('lobby.campaignChanged', { campaignCode });
  }
}

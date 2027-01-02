import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Deed, Prisma } from '@prisma/client';
import { AccessService } from '../access/access.service';
import { ContentService } from '../content/content.service';
import { PrismaService } from '../prisma.service';
import { GameLockService } from '../realtime/game-lock.service';
import { Clock, Figure, Hero, Outcome, Subject, SubjectKind, findSubject, newsReach, newsText, ofName, outcomeProblem, ownSubjectId } from '../world/chronicle.rules';
import { dateText, daysSince } from '../world/calendar.rules';
import { Point, World } from '../world/world.rules';
import { readPosition } from '../world/world.service';
import { afterlives, endState, isParallel, reigning, rulerOf, unknownTo, withConsequences, worldScope } from '../world/branches.rules';
import { BranchesService, Merge } from './branches.service';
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
 * las suyas; las públicas comparten uno, que puede tener varias ramas
 * (BranchesService): cada una ve solo lo de la suya. Nada de lo que hacen los demás cambia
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
    private readonly branches: BranchesService,
  ) {}

  async read(campaignId: string, userId: string) {
    const { masterId } = await this.access.assertMember({ id: campaignId }, userId);
    const [map, own, told] = await Promise.all([
      this.places.worldOf(campaignId),
      this.prisma.deed.findMany({ where: { campaignId }, orderBy: newestFirst }),
      this.prisma.deedNews.findMany({ where: { campaignId }, orderBy: newestFirst, select: { id: true, deedId: true, text: true, createdAt: true } }),
    ]);
    const isDenial = (deed: Deed) => !!this.outcome(deed.outcomeId)?.denies;
    const campaign = await this.campaign(campaignId);
    const clock = await this.clock(campaign);
    const dateOf = (deed: Deed) => dateText(campaign.days - clock.daysSince(deed.createdAt), this.content.findAll('calendar')[0]);
    const basic = { own: own.filter((deed) => masterId === userId || !isDenial(deed)).map((deed) => ({ ...this.view(deed, map), date: dateOf(deed) })), told: told.map(({ id, text, createdAt }) => ({ id, text, createdAt })) };
    const listener = readPosition(campaign);
    const session = { campaignId, playingSince: campaign.playingSince, told: new Set(told.flatMap((n) => n.deedId ?? [])) };
    const whole = await this.prisma.deed.findMany({ where: worldScope(campaign), orderBy: newestFirst });
    const repeated = afterlives(whole, this.outcomes());
    // Al unirse dos ramas puede llegar que se salvó quien aquí ya había muerto: eso no se cuenta
    const line = whole.filter((deed) => deed.campaignId === campaignId || repeated.get(deed.id) !== 'contradiction');
    const isKnown = (deed: Deed) => deed.campaignId === campaignId || session.told.has(deed.id) || this.hear(deed, map, listener, clock).daysLeft === 0;
    // Ni lo que otra partida cambia mientras juegan ni lo que aún no se sabe donde están
    const settled = line.filter((deed) => !isParallel(deed, session) && isKnown(deed));
    const place = listener && map.placeAt(listener);
    const territory = place ? map.data.territories.find((t) => t.id === place.territory) : listener && map.territoryAt(listener);
    if (masterId !== userId) {
      // Un jugador no se entera por el mapa de lo que su máster aún no ha contado. Lo de antes de que existiera la partida ya lo sabe todo el mundo
      const heard = settled.filter((deed) => deed.campaignId === campaignId || session.told.has(deed.id) || deed.createdAt < campaign.createdAt);
      return { ...basic, ruler: territory && this.rulerIn(heard, territory.id, territory.name), master: null };
    }
    const ruler = territory && this.rulerIn(settled, territory.id, territory.name);

    const members = await this.prisma.campaignMember.findMany({ where: { campaignId, kicked: false }, select: { userId: true } });
    const everything = line.slice(0, RECENT);

    const entry = (deed: Deed) => {
      const isOwn = deed.campaignId === campaignId;
      const { news, daysLeft } = this.hear(deed, map, listener, clock);
      const known = heroesOf(deed).filter((h) => members.some((m) => m.userId === h.ownerId)).map((h) => h.name);
      return { ...this.view(deed, map), isOwn, isTold: session.told.has(deed.id), isParallel: isParallel(deed, session), daysLeft: isOwn ? 0 : Math.ceil(daysLeft), news: isOwn ? null : this.retell(news, deed, repeated, knows, line), knownHere: isOwn ? [] : known };
    };
    const knows = (other: Deed) => other.campaignId === campaignId || session.told.has(other.id);
    const entries = everything.map(entry);
    // De cada uno, lo último que le ha pasado: así está el mundo
    const world = entries.filter((e, i) => entries.findIndex((other) => other.subjectId === e.subjectId) === i);
    // Lo que cambió desde que lo dejaron hasta que volvieron: ya es su pasado, y su máster debe saberlo
    const { awaySince, playingSince } = campaign;
    const meanwhile = awaySince ? entries.filter((e) => !e.isOwn && !e.isTold && !this.outcome(e.outcomeId)?.denies && !repeated.has(e.id) && e.createdAt >= awaySince && !(playingSince && e.createdAt >= playingSince)).map(({ id, text, where }) => ({ id, text, where })) : [];
    const rulers = map.data.territories.filter((t) => settled.some((d) => d.rulesId === t.id || d.ruledId === t.id || d.subjectId === `figure:${this.usualRuler(t.id)?.id}`)).map((t) => this.rulerIn(settled, t.id, t.name));
    // Lo que le pasó antes a alguien de quien este grupo ya ha apuntado algo no es noticia: su historia dice otra cosa
    const isOutdated = (e: { subjectId: string; createdAt: Date }) => own.some((d) => d.subjectId === e.subjectId && d.createdAt >= e.createdAt);
    const tree = campaign.sharedWorld ? { branchId: campaign.branchId, ...(await this.branches.tree()) } : null;
    return { ...basic, ruler, master: { world, rulers, tree, meanwhile, news: entries.filter((e) => !e.isOwn && !e.isTold && e.daysLeft === 0 && !isOutdated(e) && !this.outcome(e.outcomeId)?.denies).slice(0, NEWS) } };
  }

  /** El máster da por hecho algo que ha pasado en su partida, y desde ese momento cuenta en su mundo */
  async record(campaignId: string, masterId: string, dto: RecordDeedDto) {
    const { code } = await this.access.assertMaster({ id: campaignId }, masterId);
    return this.lock.chronicle(campaignId, async () => {
      await this.access.assertNotFinished(campaignId);
      const campaign = await this.campaign(campaignId);
      const shared = campaign.sharedWorld;
      const scope: Prisma.DeedWhereInput = worldScope(campaign);

      const world = await this.places.worldOf(campaignId);
      const chosen = dto.placeId ? world.data.places.find((p) => p.id === dto.placeId) : null;
      if (dto.placeId && !chosen) throw new BadRequestException('Ese lugar no está en el mapa.');
      const group = readPosition(campaign);
      const known = dto.subjectId ? await this.known(dto.subjectId, scope, world) : null;
      // Lo que le pasa a un lugar, allí pasó, aunque el grupo ya se haya ido
      const at: Point | null = chosen ?? (known?.kind === 'place' ? known.at : null) ?? group ?? known?.at ?? null;
      const subject = known ?? this.invented(dto.subjectName, dto.subjectKind, at, world);

      const outcome: Outcome | undefined = this.outcomes().find((o) => o.id === dto.outcomeId);
      if (!outcome || outcome.denies) throw new BadRequestException('Elige qué le pasó.');
      const throne = dto.rulesId ? world.data.territories.find((t) => t.id === dto.rulesId) : undefined;
      if (dto.rulesId && !(throne && outcome.crowns)) throw new BadRequestException('Elige qué territorio gobierna ahora.');
      const { clash, without, isSameEnd } = await this.compare(campaign, subject, outcome, throne, dto);
      if (clash && !without) return { message: '', clash };

      if (dto.questId) {
        if ((await this.prisma.quest.count({ where: { id: dto.questId, campaignId } })) === 0) throw new NotFoundException('Esa misión ya no está en la campaña.');
        if ((await this.prisma.deed.count({ where: { campaignId, questId: dto.questId } })) > 0) throw new BadRequestException('Lo de esa misión ya está en la crónica.');
      }

      const heroes = await this.heroes(campaignId, dto.characterIds);
      const text = /[.!?…»]$/.test(dto.text) ? dto.text : `${dto.text}.`;
      const isSplit = !!clash && !!without;
      const { deed, event, merges, isBranched } = await this.prisma.$transaction(async (tx) => {
        const branch = isSplit ? await this.branches.split(tx, campaignId, campaign.branchId, subject, without) : campaign.branchId;
        const deed = await tx.deed.create({
          data: {
            campaignId, shared, branches: shared ? [branch] : [], text, outcomeId: outcome.id, rulesId: throne?.id, questId: dto.questId,
            subjectId: subject.id, subjectName: subject.name, subjectKind: subject.kind,
            worldX: at?.x, worldY: at?.y, heroes: heroes as unknown as Prisma.InputJsonValue,
          },
        });
        const merges = shared ? await this.branches.settle(tx, campaignId, isSplit ? branch : undefined) : [];
        const isBranched = isSplit && !merges.some((m) => m.from === branch);
        const split = isBranched ? ` En ese momento el mundo se parte en dos. En la otra rama, lo que se cuenta es ${clash.said}. Esta es la vuestra.` : '';
        const event = await tx.gameEvent.create({ data: { campaignId, type: 'NARRATION', text: `Vuestra hazaña entra en la crónica de ${world.data.name}. ${text}${split}`, automatic: true } });
        return { deed, event, merges, isBranched };
      }, { timeout: 20_000 });
      this.announce(code, event);
      this.announceMerges(merges, code);
      const message = !shared ? 'Apuntado en la crónica de vuestro mundo.'
        : isBranched ? 'Apuntado. El mundo se ha dividido, y vuestra partida sigue en una rama nueva.'
        : isSplit ? 'Apuntado. Ya había una rama en la que pasó lo mismo, y vuestra partida sigue en ella.'
        : merges.length > 0 ? 'Apuntado. Las dos ramas ya no chocan y vuelven a ser una.'
        : isSameEnd ? 'Apuntado. Otra partida ha hecho lo mismo a la vez: el mundo no se divide, pero correrán dos versiones de quién fue.'
        : 'Apuntado. Las demás partidas de vuestra rama lo irán sabiendo.';
      return { message, deed: this.view(deed, world) };
    });
  }

  /** Si se apuntó por error. Lo que otros ya han contado en su mesa, allí se queda */
  async withdraw(campaignId: string, masterId: string, deedId: string) {
    const { code } = await this.access.assertMaster({ id: campaignId }, masterId);
    return this.lock.chronicle(campaignId, async () => {
      await this.access.assertNotFinished(campaignId);
      const merges = await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.deed.deleteMany({ where: { id: deedId, campaignId } });
        if (count === 0) throw new NotFoundException('Esa hazaña ya no está en vuestra crónica.');
        return this.branches.settle(tx, campaignId); // puede que fuera lo único que separaba dos ramas
      }, { timeout: 20_000 });
      this.announce(code);
      this.announceMerges(merges, code);
      return { message: merges.length > 0 ? 'Retirada de la crónica. Sin ella, dos ramas del mundo ya no chocan y vuelven a ser una.' : 'Retirada de la crónica.' };
    });
  }

  /**
   * Lo que hizo otra partida rompe la historia de esta: sigue en una rama donde no ha pasado. Solo vale con lo
   * que ha ocurrido desde que lo dejaron la última vez y no se ha contado; lo anterior ya lo conocían.
   */
  async deny(campaignId: string, masterId: string, deedId: string) {
    const { code } = await this.access.assertMaster({ id: campaignId }, masterId);
    return this.lock.chronicle(campaignId, async () => {
      await this.access.assertNotFinished(campaignId);
      const campaign = await this.campaign(campaignId);
      const deed = campaign.sharedWorld ? await this.prisma.deed.findFirst({ where: { ...worldScope(campaign), id: deedId } }) : null;
      if (!deed) throw new NotFoundException('Eso ya no está en la crónica de vuestra rama.');
      const [line, told] = await Promise.all([
        this.prisma.deed.findMany({ where: { ...worldScope(campaign), subjectId: deed.subjectId }, orderBy: newestFirst }),
        this.prisma.deedNews.findMany({ where: { campaignId }, select: { deedId: true } }),
      ]);
      const session = { campaignId, playingSince: campaign.awaySince ?? campaign.playingSince, told: new Set(told.flatMap((n) => n.deedId ?? [])) };
      const denied = unknownTo(line, session);
      if (!denied.some((d) => d.id === deedId)) throw new BadRequestException('Eso ya forma parte de vuestra historia.');
      const whole = await this.prisma.deed.findMany({ where: worldScope(campaign), orderBy: newestFirst });
      if (afterlives(whole, this.outcomes()).has(deedId)) throw new BadRequestException('En vuestra historia ya había acabado así: es solo otra versión, y no hace falta dejarla fuera.');
      const without = await this.leftOut(campaign, denied, session);
      const outcome = this.outcomes().find((o) => o.denies)!;
      const { subjectId, subjectName, subjectKind, worldX, worldY } = deed;
      const { merges, branch } = await this.prisma.$transaction(async (tx) => {
        const branch = await this.branches.split(tx, campaignId, campaign.branchId, { id: subjectId, name: subjectName }, without);
        await tx.deed.create({
          data: { campaignId, shared: true, branches: [branch], text: `En esta rama no ha pasado: ${deed.text}`, outcomeId: outcome.id, subjectId, subjectName, subjectKind, worldX, worldY, heroes: [] },
        });
        return { merges: await this.branches.settle(tx, campaignId, branch), branch };
      }, { timeout: 20_000 });
      this.announce(code);
      this.announceMerges(merges, code);
      return { message: merges.some((m) => m.from === branch) ? 'Hecho. Ya había una rama en la que no pasó, y seguís en ella.' : 'Hecho. Seguís en vuestra propia rama, y ahí no ha pasado.' };
    });
  }

  /** La noticia sale en la narración tal y como se oye donde está el grupo */
  async tell(campaignId: string, masterId: string, deedId: string) {
    const { code } = await this.access.assertMaster({ id: campaignId }, masterId);
    return this.lock.chronicle(campaignId, async () => {
      await this.access.assertNotFinished(campaignId);
      const campaign = await this.campaign(campaignId);
      const deed = campaign.sharedWorld ? await this.prisma.deed.findFirst({ where: { ...worldScope(campaign), id: deedId } }) : null;
      if (!deed) throw new NotFoundException('Esa noticia ya no está en la crónica.');
      if (deed.campaignId === campaignId) throw new BadRequestException('Eso lo hizo este grupo: ya lo saben.');
      if ((await this.prisma.deedNews.count({ where: { campaignId, deedId } })) > 0) throw new BadRequestException('Esa noticia ya se la has contado.');
      const [whole, told] = await Promise.all([
        this.prisma.deed.findMany({ where: { ...worldScope(campaign), subjectId: deed.subjectId }, orderBy: newestFirst }),
        this.prisma.deedNews.findMany({ where: { campaignId }, select: { deedId: true } }),
      ]);
      const { news } = this.hear(deed, await this.places.worldOf(campaignId), readPosition(campaign), await this.clock(campaign));
      const text = this.retell(news, deed, afterlives(whole, this.outcomes()), (other) => other.campaignId === campaignId || told.some((n) => n.deedId === other.id), whole);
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
    return this.prisma.campaign.findUniqueOrThrow({ where: { id }, select: { id: true, createdAt: true, sharedWorld: true, branchId: true, playingSince: true, awaySince: true, masterLeftAt: true, days: true, worldX: true, worldY: true, worldZ: true } });
  }

  /** El tiempo que ha pasado en esa partida: para ella, las noticias corren al paso de su calendario */
  private async clock({ id, playingSince, masterLeftAt }: { id: string; playingSince: Date | null; masterLeftAt: Date | null }): Promise<Clock> {
    const log = await this.prisma.dayPassed.findMany({ where: { campaignId: id }, select: { days: true, createdAt: true } });
    return { now: new Date(), playingSince, masterLeftAt, daysSince: (when) => daysSince(log, when) };
  }

  /**
   * Si lo que se apunta choca con lo que otra partida ha hecho mientras esta jugaba. Sin choque, o si el
   * máster dice que pasó después, solo tiene que cuadrar con lo último. Si pasó en su lugar, `without` es
   * lo que se queda fuera de la rama nueva.
   */
  private async compare(campaign: Awaited<ReturnType<ChronicleService['campaign']>>, subject: Subject, outcome: Outcome, throne: { id: string; name: string } | undefined, { clash: answer, clashWith }: RecordDeedDto) {
    const outcomes = this.outcomes();
    const line = await this.prisma.deed.findMany({ where: { ...worldScope(campaign), OR: [{ subjectId: subject.id }, ...(throne ? [{ rulesId: throne.id }] : [])] }, orderBy: newestFirst });
    const about = line.filter((d) => d.subjectId === subject.id && !this.outcome(d.outcomeId)?.denies);
    const crownings = throne ? line.filter((d) => d.rulesId === throne.id) : [];
    const problemAfter = (last: Deed | undefined) => outcomeProblem(subject, outcome, last ? this.outcome(last.outcomeId) : null);

    const told = campaign.sharedWorld ? await this.prisma.deedNews.findMany({ where: { campaignId: campaign.id }, select: { deedId: true } }) : [];
    const session = { campaignId: campaign.id, playingSince: campaign.sharedWorld ? campaign.playingSince : null, told: new Set(told.flatMap((n) => n.deedId ?? [])) };
    const [unknown, unknownCrownings] = [unknownTo(about, session), unknownTo(crownings, session)];

    const isSameEnd = unknown.length > 0 && endState(unknown[0].outcomeId, outcomes) === endState(outcome.id, outcomes);
    // Volver después de un final solo puede venir detrás de él
    const isFollowUp = unknown.length > 0 && !!outcome.restores && !!this.outcome(unknown[0].outcomeId)?.ends;
    // El trono lo tiene otro que ha subido a la vez. Si ya no lo tiene nadie, está libre
    const rivalId = unknownCrownings.length > 0 ? unknownCrownings[0].subjectId : null;
    const rival = rivalId && rivalId !== subject.id
      ? reigning(await this.prisma.deed.findMany({ where: { ...worldScope(campaign), subjectId: rivalId }, orderBy: newestFirst }), throne!.id, outcomes) : null;

    const other = unknown.length > 0 && !isSameEnd && !isFollowUp ? unknown[0] : rival;
    const [newest, known] = [about[0], about[unknown.length]];
    if (!other) {
      const problem = problemAfter(isSameEnd ? known : newest);
      // Lo de mientras no jugaban aún se puede dejar fuera de su historia
      const isRecent = newest && campaign.awaySince && newest.createdAt >= campaign.awaySince && newest.campaignId !== campaign.id;
      if (problem) throw new BadRequestException(isRecent ? `${problem} Si en vuestra historia no ha pasado, dilo en «Mientras no jugabais».` : problem);
      return { isSameEnd, clash: null, without: null };
    }
    const said = other === rival ? `que ahora gobierna ${other.subjectName} en ${throne!.name}` : `${this.outcome(other.outcomeId)?.noun ?? 'lo que le pasó'} ${ofName(other.subjectName)}`;
    const clash = { deedId: other.id, text: other.text, said, canFollow: !problemAfter(newest) };
    const isAnswered = clashWith === other.id;
    if (isAnswered && answer === 'after' && clash.canFollow) return { isSameEnd: false, clash: null, without: null };
    const problem = problemAfter(known);
    if (problem) throw new BadRequestException(problem);
    return { isSameEnd: false, clash, without: isAnswered && answer === 'instead' ? await this.leftOut(campaign, [...unknown, ...unknownCrownings], session) : null };
  }

  /** Lo que no entra en la rama nueva: lo que choca y lo que vino después por la misma mano */
  private async leftOut(campaign: Awaited<ReturnType<ChronicleService['campaign']>>, clashing: Deed[], session: Parameters<typeof withConsequences>[2]) {
    const line = await this.prisma.deed.findMany({ where: worldScope(campaign), orderBy: newestFirst });
    return withConsequences(line, clashing.map((d) => d.id), session);
  }

  private figures(): Figure[] {
    return this.content.findAll('figures');
  }

  private usualRuler(territoryId: string) {
    return this.figures().find((f) => f.rules && f.territory === territoryId);
  }

  private rulerIn(line: Deed[], territoryId: string, territory: string) {
    return { territory, name: rulerOf(line, territoryId, this.figures(), this.outcomes()), isNew: line.some((d) => d.rulesId === territoryId) };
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
    const found = findSubject(id, { worlds: [world.data], figures: this.figures() });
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

  private hear(deed: Deed, world: World, listener: Point | null, clock: Clock) {
    const at = placeOf(deed);
    const reach = newsReach({ at, when: deed.createdAt }, listener, clock);
    // Sin desenlace conocido no hay rumor que valga: se cuenta lo que escribió su máster
    const outcome = this.outcome(deed.outcomeId);
    const news = newsText({ ...deed, heroes: heroesOf(deed) }, outcome ?? { id: '', name: '', noun: 'algo que le pasó a alguien cerca', kinds: [], leaves: '' }, reach, at && this.nameAt(at, world));
    return { news, daysLeft: reach.daysLeft };
  }

  /** Dos partidas han acabado con el mismo, cada una a su manera: a quien ya oyó una, la otra le llega como otra versión */
  private retell(news: string, deed: Deed, repeated: ReturnType<typeof afterlives>, knows: (other: Deed) => boolean, line: Deed[]): string {
    const ends = (d: Deed) => d.subjectId === deed.subjectId && endState(d.outcomeId, this.outcomes()) === endState(deed.outcomeId, this.outcomes());
    const versions = line.filter(ends);
    const isRetold = versions.some((d) => repeated.get(d.id) === 'version') && versions.some((d) => d.id !== deed.id && knows(d));
    return isRetold ? `Hay quien lo cuenta de otra manera. ${news}` : news;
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

  /** Quien juega en dos ramas que se unen ve a partir de ahora lo de las dos */
  private announceMerges(merges: Merge[], done: string) {
    for (const { code, event } of merges.flatMap((m) => m.notices)) this.eventEmitter.emit('narrative.raised', { campaignCode: code, event });
    for (const code of new Set(merges.flatMap((m) => m.codes))) if (code !== done) this.announce(code);
  }

  private announce(campaignCode: string, event?: unknown) {
    if (event) this.eventEmitter.emit('narrative.raised', { campaignCode, event });
    this.eventEmitter.emit('lobby.campaignChanged', { campaignCode });
  }
}

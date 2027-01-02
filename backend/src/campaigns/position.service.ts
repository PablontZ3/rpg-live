import { BadRequestException, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { AccessService } from '../access/access.service';
import { generateMap } from '../combat/combat.mapgen';
import { ContentService } from '../content/content.service';
import { PrismaService } from '../prisma.service';
import { GameLockService } from '../realtime/game-lock.service';
import { Journey, Position, World, daysText, spokenDays } from '../world/world.rules';
import { WorldService, readPosition, storedPosition } from '../world/world.service';
import { OpenJourney, TravelEvent, nextIncident, pickEvent } from '../world/travel.rules';
import { PlacesService } from './places.service';
import { TimeService } from './time.service';
import { BattlefieldDto, LookDto, PositionDto, TravelDto } from './dto/position.dto';

const asJson = (journey: OpenJourney | null) => (journey ? (journey as unknown as Prisma.InputJsonValue) : Prisma.DbNull);
const NOT_PLACED = 'Primero coloca al grupo en el mapa del mundo.';

/** Cuánto se ha ido por tierra y por mar en esa parte del viaje */
function daysBy({ legs, days }: Journey, share: number): { land: number; sea: number } {
  let left = days * share;
  let [land, sea] = [0, 0];
  for (const leg of legs) {
    const done = Math.min(left, leg.days);
    left -= done;
    if (leg.by === 'sea') sea += done;
    else land += done;
  }
  return { land, sea };
}

/** Lo que avanza el calendario: los mismos días que se cuentan, para que cuadre con lo narrado */
export function journeyDays(journey: Journey, share: number): number {
  const { land, sea } = daysBy(journey, share);
  return spokenDays(land) + spokenDays(sea);
}

/** «14 días a caballo», «3 días a pie y 11 en barco» */
export function journeyText(journey: Journey, share: number, onFoot: boolean): string {
  const { land, sea } = daysBy(journey, share);
  const parts = [...(land > 0.05 ? [`${daysText(land)} ${onFoot ? 'a pie' : 'a caballo'}`] : []), ...(sea > 0.05 ? [`${daysText(sea)} en barco`] : [])];
  return parts.join(' y ');
}

/** «Aún les quedan 9 días hasta Arcos.» */
const stillLeft = ({ daysLeft }: OpenJourney, name?: string) => `Aún les ${daysLeft < 1.5 ? 'queda' : 'quedan'} ${daysText(daysLeft)} ${name ? `hasta ${name}` : 'de viaje'}.`;

@Injectable()
export class PositionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly worlds: WorldService,
    private readonly places: PlacesService,
    private readonly access: AccessService,
    private readonly lock: GameLockService,
    private readonly eventEmitter: EventEmitter2,
    private readonly time: TimeService,
  ) {}

  /** Qué hay en ese punto y, si el grupo ya está en el mapa, cómo se llega. No mueve a nadie */
  async look(campaignId: string, masterId: string, { x, y, onFoot }: LookDto) {
    await this.access.assertMaster({ id: campaignId }, masterId);
    const world = await this.places.worldOf(campaignId);
    const target = this.settle(world, { x, y, z: 0 });
    const from = await this.current(campaignId);
    const journey = from && world.journey(from, target, onFoot);
    return { target: world.describe(target), journey: journey && { ...journey, text: journeyText(journey, 1, !!onFoot) } };
  }

  /** Lo pone ahí sin viaje: al empezar, o si el mapa no va con la historia. No se narra */
  async place(campaignId: string, masterId: string, dto: PositionDto) {
    return this.move(campaignId, masterId, (world) => this.settle(world, dto), (text) => `El grupo está ahora ${text.startsWith('a ') || text.startsWith('en ') ? '' : 'en '}${text}.`);
  }

  async remove(campaignId: string, masterId: string) {
    return this.move(campaignId, masterId, () => null, () => 'El grupo ya no está en el mapa.');
  }

  /**
   * El viaje se cuenta en la narración, para que todos sepan cuánto han tardado. Pasan esos días y, si se
   * pide, duermen por el camino y puede salirles algo al paso: entonces se paran ahí, y queda lo que falta.
   */
  async travel(campaignId: string, masterId: string, { x, y, onFoot, days, rests = false, encounters = false }: TravelDto) {
    const { code } = await this.access.assertMaster({ id: campaignId }, masterId);
    const party = rests ? await this.time.party(campaignId) : [];
    return this.lock.characters(party.map((c) => c.id), async () => {
      const world = await this.movable(campaignId);
      const { from, open } = await this.whereabouts(campaignId);
      if (!from) throw new BadRequestException(NOT_PLACED);
      const target = this.settle(world, { x, y, z: 0 });
      const journey = world.journey(from, target, onFoot);
      if (!journey) throw new BadRequestException('No hay forma de llegar hasta ahí. Si la historia lo pide, colócalos directamente.');
      if (journey.days < 0.05) throw new BadRequestException('El grupo ya está ahí.');

      const limit = Math.min(journey.days, days ?? journey.days);
      const seen = open && open.to.x === target.x && open.to.y === target.y ? open.seen : [];
      const incident = encounters ? nextIncident(journey, limit, seen.length) : null;
      const spent = incident ? this.onTheWay(world, journey, incident.day, limit) : limit;
      const at = spent < journey.days ? world.settle({ ...world.along(journey, spent), z: 0 }) : target;
      const arrives = at.x === target.x && at.y === target.y;
      const position = world.describe(at);
      const event = incident && pickEvent(this.content.findAll('travel_events'), incident.by, position.zone, seen);
      const left: OpenJourney | null = arrives && !event ? null : {
        to: { x: target.x, y: target.y }, name: world.describe(target).text, daysLeft: arrives ? 0 : Math.max(0, journey.days - spent),
        onFoot, rests, encounters, eventId: event?.id ?? null, since: new Date().toISOString(), seen: event ? [...seen, event.id] : seen,
      };

      const slept = rests && spent >= 1 && party.length > 0 ? await this.time.rest(campaignId, party, 'long') : null;
      const rested = !slept || slept.rested === 0 ? '' : ' Duermen por el camino, y están descansados.';
      const message = `El grupo viaja ${journeyText(journey, spent / journey.days, onFoot)} y ${arrives && position.placeId ? `llega a ${position.text}` : `se detiene ${position.placeId ? 'en ' : ''}${position.text}`}.${left?.daysLeft ? ` ${stillLeft(left, world.placeAt(target)?.name)}` : ''}${rested}`;
      const [told] = await this.prisma.$transaction([
        this.prisma.gameEvent.create({ data: { campaignId, type: 'NARRATION', text: message, automatic: true } }),
        this.prisma.campaign.update({ where: { id: campaignId }, data: { ...storedPosition(at), openShopId: null, journey: asJson(left) } }),
        ...this.time.pass(campaignId, journeyDays(journey, spent / journey.days)),
      ]);
      this.eventEmitter.emit('narrative.raised', { campaignCode: code, event: told });
      this.eventEmitter.emit('lobby.campaignChanged', { campaignCode: code });
      return { message: event ? `${message} Algo les sale al paso: «${event.name}».` : message, position, journey: left };
    }, campaignId);
  }

  /** Dan por acabado el viaje a medias, y con él lo que les había salido al paso */
  async endJourney(campaignId: string, masterId: string) {
    const { code } = await this.access.assertMaster({ id: campaignId }, masterId);
    return this.lock.campaign(campaignId, async () => {
      await this.access.assertNotFinished(campaignId);
      await this.prisma.campaign.update({ where: { id: campaignId }, data: { journey: Prisma.DbNull } });
      this.eventEmitter.emit('lobby.campaignChanged', { campaignCode: code });
      return { message: 'El viaje se queda ahí.' };
    });
  }

  /** Dónde ha luchado ya el grupo, para volver justo a ese punto */
  async battles(campaignId: string, masterId: string): Promise<Position[]> {
    await this.access.assertMaster({ id: campaignId }, masterId);
    const spots = await this.prisma.combat.findMany({
      where: { campaignId, worldX: { not: null } },
      distinct: ['worldX', 'worldY', 'worldZ'],
      select: { worldX: true, worldY: true, worldZ: true },
    });
    return spots.map((spot) => readPosition(spot)!);
  }

  /**
   * El mapa de pelea de donde está el grupo: si ya han luchado ahí, tal y como
   * quedó; si no, uno generado que en ese punto sale siempre igual. Con un suceso
   * del viaje sin resolver, el de donde ocurre: la cubierta del barco, el puente...
   */
  async battlefield(campaignId: string, masterId: string, dto: BattlefieldDto) {
    await this.access.assertMaster({ id: campaignId }, masterId);
    const { from: at, open } = await this.whereabouts(campaignId);
    if (!at) throw new BadRequestException(NOT_PLACED);
    const happening = (this.content.findAll('travel_events') as TravelEvent[]).find((e) => e.id === open?.eventId && e.site);
    const wanted = { zone: dto.zone ?? happening?.site!.zone, place: dto.place ?? happening?.site!.place };
    // Sin elegir ni zona ni sitio vale el último mapa de ese punto, sea cual sea: es donde lucharon
    const last = await this.prisma.combat.findFirst({
      where: { campaignId, ...storedPosition(at), mapZone: wanted.zone ?? { not: null }, mapPlace: wanted.place ?? { not: null }, terrain: { not: Prisma.DbNull } },
      orderBy: { createdAt: 'desc' },
      select: { terrain: true, floor: true, mapZone: true, mapPlace: true },
    });
    const here = (await this.places.worldOf(campaignId)).describe(at);
    const zone = this.content.findById('zones', last?.mapZone ?? wanted.zone ?? here.zone);
    const place = this.content.findById('places', last?.mapPlace ?? wanted.place ?? here.site);
    return {
      zone: zone.id as string,
      place: place.id as string,
      rows: last ? (last.terrain as string[]) : generateMap(zone, place, this.worlds.battleSeed(at), this.content.findAll('terrain')),
      floor: (last ? last.floor : place.floor ?? zone.floor ?? null) as string | null,
      isKnown: !!last,
      event: happening?.name ?? null,
    };
  }

  /** Lo que sale al paso ocurre en el camino, no en medio de un pueblo: si justo pasaban por uno, un poco antes o después */
  private onTheWay(world: World, journey: Journey, day: number, limit: number): number {
    const inPlace = (d: number) => !!world.describe(world.settle({ ...world.along(journey, d), z: 0 })).placeId;
    return [0, 0.7, -0.7, 1.4, -1.4].map((shift) => day + shift).find((d) => d > 0.05 && d < limit && !inPlace(d)) ?? day;
  }

  private settle(world: World, at: Position): Position {
    if (!world.has(at)) throw new BadRequestException('Ese punto está fuera del mapa.');
    return world.settle(at);
  }

  private async current(campaignId: string): Promise<Position | null> {
    return (await this.whereabouts(campaignId)).from;
  }

  private async whereabouts(campaignId: string) {
    const campaign = await this.prisma.campaign.findUniqueOrThrow({ where: { id: campaignId }, select: { worldX: true, worldY: true, worldZ: true, journey: true } });
    return { from: readPosition(campaign), open: campaign.journey as unknown as OpenJourney | null };
  }

  /** El mundo por el que se mueven, si ahora se les puede mover */
  private async movable(campaignId: string): Promise<World> {
    await this.access.assertNotFinished(campaignId);
    if ((await this.prisma.combat.count({ where: { campaignId, status: 'ACTIVE' } })) > 0) throw new BadRequestException('En mitad de un combate no se puede mover al grupo por el mundo.');
    return this.places.worldOf(campaignId);
  }

  /** Colocar o quitar del mapa: ni se narra ni pasa el tiempo. `next` decide a dónde, dentro de la cola de la campaña */
  private async move(campaignId: string, masterId: string, next: (world: World) => Position | null, tell: (text: string) => string) {
    const { code } = await this.access.assertMaster({ id: campaignId }, masterId);
    return this.lock.campaign(campaignId, async () => {
      const world = await this.movable(campaignId);
      const at = next(world);
      const position = at && world.describe(at);
      const { from } = await this.whereabouts(campaignId);
      // Cambiar solo de altura no deja el viaje: pueden estar en una cueva del camino
      const stays = !!at && !!from && at.x === from.x && at.y === from.y;
      // La tienda de una ciudad se queda en ella; una suelta puede ser la de la historia
      const { openShopId } = await this.prisma.campaign.findUniqueOrThrow({ where: { id: campaignId }, select: { openShopId: true } });
      const leavesShop = !stays && this.content.findAll('sites').some((site) => site.id === openShopId);
      await this.prisma.campaign.update({
        where: { id: campaignId },
        data: { ...(at ? storedPosition(at) : { worldX: null, worldY: null, worldZ: 0 }), ...(stays ? {} : { journey: Prisma.DbNull }), ...(leavesShop ? { openShopId: null } : {}) },
      });
      this.eventEmitter.emit('lobby.campaignChanged', { campaignCode: code });
      return { message: tell(position?.text ?? ''), position };
    });
  }
}

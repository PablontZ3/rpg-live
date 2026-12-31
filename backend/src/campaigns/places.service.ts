import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CampaignPlace, Prisma } from '@prisma/client';
import { AccessService } from '../access/access.service';
import { PrismaService } from '../prisma.service';
import { GameLockService } from '../realtime/game-lock.service';
import { worldScope } from '../world/branches.rules';
import { Point, PlaceKind, World, WorldPlace } from '../world/world.rules';
import { WorldService } from '../world/world.service';
import { PlaceDto } from './dto/place.dto';

const MAX_PLACES = 100; // por campaña
/** Más juntos no se sabría en cuál de los dos se está (World.placeAt) */
const APART = 1.2;

type Viewer = { id: string; sharedWorld: boolean; branchId: string };

/** Lo que ve una campaña: lo suyo y, en el mundo público, lo que comparten las demás de su rama */
const scopeOf = (campaign: Viewer): Prisma.CampaignPlaceWhereInput =>
  campaign.sharedWorld ? { OR: [{ campaignId: campaign.id }, worldScope(campaign)] } : { campaignId: campaign.id };

const asWorldPlace = ({ id, name, kind, text, territory, worldX, worldY }: CampaignPlace): WorldPlace => ({
  id, name, kind: kind as PlaceKind, territory, x: worldX, y: worldY, ...(text ? { text } : {}),
});

/**
 * PlacesService
 * ---------------------------------------------------------------------------
 * Los lugares que ponen los másteres, encima de los de content/world.json. Los
 * de una partida solo los ve ella, salvo que juegue en el mundo público y su
 * máster decida compartirlos: entonces los ve su rama, y BranchesService los
 * lleva con las hazañas cuando se divide o se une a otra.
 */
@Injectable()
export class PlacesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly worlds: WorldService,
    private readonly access: AccessService,
    private readonly lock: GameLockService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /** El mundo tal y como lo ve esa campaña */
  async worldOf(campaignId: string): Promise<World> {
    return (await this.seenBy(await this.viewer(campaignId))).world;
  }

  /** `key` cambia cuando hay que volver a pedir la lista */
  async seenBy(campaign: Viewer): Promise<{ world: World; key: string }> {
    const places = await this.visible(campaign);
    return {
      world: this.worlds.world.with(places.map(asWorldPlace)),
      key: `${campaign.branchId}-${places.length}-${Math.max(0, ...places.map((p) => p.updatedAt.getTime()))}`,
    };
  }

  /** Sin decir de qué campaña es cada uno: solo si es de esta */
  async list(campaignId: string, userId: string) {
    await this.access.assertMember({ id: campaignId }, userId);
    const places = await this.visible(await this.viewer(campaignId));
    return places.map((place) => ({ ...asWorldPlace(place), isOwn: place.campaignId === campaignId, shared: place.shared }));
  }

  create(campaignId: string, masterId: string, dto: PlaceDto) {
    return this.change(campaignId, masterId, async (campaign) => {
      if ((await this.prisma.campaignPlace.count({ where: { campaignId } })) >= MAX_PLACES) throw new BadRequestException(`No caben más de ${MAX_PLACES} lugares vuestros. Quita alguno antes.`);
      const { world } = await this.seenBy(campaign);
      if (!world.has(dto)) throw new BadRequestException('Ese punto está fuera del mapa.');
      const at = world.settle({ x: dto.x, y: dto.y, z: 0 });
      this.assertRoom(world, at);
      const land = world.territoryAt(at);
      if (!land) throw new BadRequestException('Ahí solo hay mar: elige un punto en tierra.');
      await this.prisma.campaignPlace.create({ data: { campaignId, territory: land.id, worldX: at.x, worldY: at.y, ...this.written(dto, campaign) } });
      return `${dto.name} ya está en el mapa${dto.shared && campaign.sharedWorld ? ', también en el de las demás partidas de vuestra rama' : ''}.`;
    });
  }

  /** De sitio no se cambia: quien estuviera allí se quedaría en medio del campo */
  update(campaignId: string, masterId: string, placeId: string, dto: PlaceDto) {
    return this.change(campaignId, masterId, async (campaign) => {
      const place = await this.prisma.campaignPlace.findFirst({ where: { id: placeId, campaignId } });
      if (!place) throw new NotFoundException('Ese lugar no es de vuestra partida.');
      const data = this.written(dto, campaign);
      // Si ya lo compartían, sigue en todas las ramas en las que está
      await this.prisma.campaignPlace.update({ where: { id: placeId }, data: place.shared && data.shared ? { ...data, branches: place.branches } : data });
      return `${dto.name}: guardado.`;
    });
  }

  remove(campaignId: string, masterId: string, placeId: string) {
    return this.change(campaignId, masterId, async () => {
      const { count } = await this.prisma.campaignPlace.deleteMany({ where: { id: placeId, campaignId } });
      if (count === 0) throw new NotFoundException('Ese lugar no es de vuestra partida.');
      return 'Quitado del mapa.';
    });
  }

  // ---------------------------------------------------------------------

  private viewer(id: string): Promise<Viewer> {
    return this.prisma.campaign.findUniqueOrThrow({ where: { id }, select: { id: true, sharedWorld: true, branchId: true } });
  }

  private visible(campaign: Viewer): Promise<CampaignPlace[]> {
    return this.prisma.campaignPlace.findMany({ where: scopeOf(campaign), orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
  }

  private written({ name, kind, text, shared }: PlaceDto, { sharedWorld, branchId }: Viewer) {
    const isShared = shared && sharedWorld;
    return { name, kind, text: text || null, shared: isShared, branches: isShared ? [branchId] : [] };
  }

  private assertRoom(world: World, at: Point) {
    const near = world.nearest(at);
    if (near && Math.hypot(near.x - at.x, near.y - at.y) < APART) throw new BadRequestException(`Demasiado cerca de ${near.name}: elige un punto un poco más lejos.`);
  }

  /** En la fila de la crónica: otra partida puede estar poniendo algo en el mismo punto */
  private async change(campaignId: string, masterId: string, action: (campaign: Viewer) => Promise<string>) {
    const { code } = await this.access.assertMaster({ id: campaignId }, masterId);
    return this.lock.chronicle(campaignId, async () => {
      await this.access.assertNotFinished(campaignId);
      const message = await action(await this.viewer(campaignId));
      this.eventEmitter.emit('lobby.campaignChanged', { campaignCode: code });
      return { message };
    });
  }
}

import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { AccessService } from '../access/access.service';
import { CharactersService } from '../characters/characters.service';
import { GameLockService } from '../realtime/game-lock.service';
import { GenerateMapDto, PlaceEnemiesDto, ProposeEncounterDto, SaveEncounterDto } from './dto/encounter.dto';
import { generateMap } from '../combat/combat.mapgen';
import { habitatOf, proposeEnemies, proposeFrom } from './encounter.rules';
import { ON_STAGE, isNumbered, nextEnemyName } from './enemy-names';

const MAX_SAVED = 50;

interface SavedEnemy {
  enemyId: string;
  displayName?: string; // solo si el máster le puso un nombre propio
}

/** Grupos de enemigos que el máster guarda una vez y coloca en cualquiera de sus campañas */
@Injectable()
export class EncountersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly access: AccessService,
    private readonly lock: GameLockService,
    private readonly characters: CharactersService,
  ) {}

  async list(masterId: string) {
    const saved = await this.prisma.savedEncounter.findMany({ where: { masterId }, orderBy: { name: 'asc' } });
    return saved.map(({ id, name, enemies }) => ({ id, name, enemies: enemies as unknown as SavedEnemy[] }));
  }

  map(dto: GenerateMapDto): { rows: string[]; floor: string | null } {
    const [zone, place] = [this.content.findById('zones', dto.zone), this.content.findById('places', dto.place)];
    return { rows: generateMap(zone, place, dto.seed, this.content.findAll('terrain')), floor: place.floor ?? zone.floor ?? null };
  }

  /** Con el nombre de uno que ya existe, lo sustituye */
  async save(masterId: string, dto: SaveEncounterDto) {
    await this.access.assertMaster({ id: dto.campaignId }, masterId);
    const ids = [...new Set(dto.enemyInstanceIds)];
    const instances = await this.prisma.enemyInstance.findMany({
      where: { id: { in: ids }, campaignId: dto.campaignId },
      orderBy: { createdAt: 'asc' },
    });
    if (instances.length !== ids.length) throw new NotFoundException('Alguno de esos enemigos ya no está en la campaña.');

    const enemies = instances.map(({ enemyId, displayName }) => {
      const custom = displayName && !isNumbered(displayName, this.content.findById('enemies', enemyId).name);
      return custom ? { enemyId, displayName } : { enemyId };
    });
    const key = { masterId_name: { masterId, name: dto.name } };
    if (!(await this.prisma.savedEncounter.findUnique({ where: key })) && (await this.prisma.savedEncounter.count({ where: { masterId } })) >= MAX_SAVED) {
      throw new BadRequestException(`No puedes guardar más de ${MAX_SAVED} encuentros. Borra alguno antes.`);
    }
    await this.prisma.savedEncounter.upsert({ where: key, create: { masterId, name: dto.name, enemies }, update: { enemies } });
    return { message: `Encuentro «${dto.name}» guardado, con ${enemies.length} ${enemies.length === 1 ? 'enemigo' : 'enemigos'}.` };
  }

  async remove(masterId: string, id: string) {
    const { count } = await this.prisma.savedEncounter.deleteMany({ where: { id, masterId } });
    if (count === 0) throw new NotFoundException('Ese encuentro ya no existe.');
    return { message: 'Encuentro borrado.' };
  }

  /** Coloca sus enemigos en la campaña, con toda la vida. Devuelve sus ids para dejarlos marcados */
  async load(masterId: string, id: string, campaignId: string) {
    await this.access.assertMaster({ id: campaignId }, masterId);
    return this.lock.campaign(campaignId, async () => {
      await this.access.assertNotFinished(campaignId);
      const saved = await this.prisma.savedEncounter.findFirst({ where: { id, masterId } });
      if (!saved) throw new NotFoundException('Ese encuentro ya no existe.');

      const catalog = new Set(this.content.findAll('enemies').map((e: any) => e.id));
      const enemies = saved.enemies as unknown as SavedEnemy[];
      const known = enemies.filter((e) => catalog.has(e.enemyId)); // el catálogo ha podido cambiar desde que se guardó
      if (known.length === 0) throw new BadRequestException('Los enemigos de ese encuentro ya no están en el catálogo.');

      const created = await this.create(campaignId, known);
      const missing = enemies.length - known.length;
      return {
        enemyInstanceIds: created,
        message: `«${saved.name}» colocado y marcado.${missing ? ` ${missing === 1 ? 'Un enemigo ya no está' : `${missing} enemigos ya no están`} en el catálogo.` : ''}`,
      };
    });
  }

  /** Enemigos a la medida de esos personajes y de la vida que les queda. Solo los propone: no coloca nada */
  async propose(masterId: string, dto: ProposeEncounterDto) {
    await this.access.assertMaster({ id: dto.campaignId }, masterId);
    const ids = [...new Set(dto.characterIds)];
    const members = await this.prisma.campaignMember.findMany({
      where: { campaignId: dto.campaignId, characterId: { in: ids } },
      select: { character: { include: { inventory: true } } },
    });
    if (members.length !== ids.length) throw new NotFoundException('Alguno de esos personajes ya no está en la campaña.');
    const habitat = dto.zone && dto.place ? habitatOf(this.content.findById('zones', dto.zone).id, this.content.findById('places', dto.place)) : null;
    const all: any[] = this.content.findAll('enemies');
    const wanted = (e: any) => (!dto.category || e.category === dto.category) && (!dto.categories?.length || dto.categories.includes(e.category));
    const local = (e: any) => (dto.among ? dto.among.includes(e.id) : !habitat || e.habitats?.includes(habitat));
    const levels = members.map((m) => m.character!.level);
    const [life, whole] = [members.reduce((sum, m) => sum + m.character!.currentHp, 0), members.reduce((sum, m) => sum + this.characters.maxVitals(m.character!).hp, 0)];
    const leader = dto.leaderId ? this.content.findById('enemies', dto.leaderId) : undefined;
    const enemyIds = dto.enemyIds
      ? proposeEnemies([...new Set(dto.enemyIds)].map((id) => ({ ...this.content.findById('enemies', id), category: undefined })), levels, dto.difficulty, Math.random, leader, life / whole) // se mezclan entre sí
      // Unos bandidos pueden salir en cualquier parte: si ahí no hay de ese tipo, vienen de fuera
      : proposeFrom([all.filter((e) => wanted(e) && local(e)), ...(dto.categories?.length ? [all.filter(wanted)] : [])], levels, dto.difficulty, Math.random, life / whole);
    if (enemyIds.length === 0) throw new BadRequestException(dto.enemyIds ? 'Estos enemigos son demasiado fuertes para el nivel del grupo.' : 'No hay enemigos de ese tipo para el nivel del grupo. Prueba con otro.');
    return { enemyIds };
  }

  /** Coloca de golpe varios enemigos del catálogo */
  async place(masterId: string, dto: PlaceEnemiesDto) {
    await this.access.assertMaster({ id: dto.campaignId }, masterId);
    dto.enemyIds.forEach((id) => this.content.findById('enemies', id));
    return this.lock.campaign(dto.campaignId, async () => {
      await this.access.assertNotFinished(dto.campaignId);
      const enemyInstanceIds = await this.create(dto.campaignId, dto.enemyIds.map((enemyId) => ({ enemyId })));
      return { enemyInstanceIds, message: 'Enemigos colocados y marcados.' };
    });
  }

  /** Dentro de la cola de la campaña, para que los números de los repetidos no choquen */
  private async create(campaignId: string, enemies: SavedEnemy[]): Promise<string[]> {
    const names = (await this.prisma.enemyInstance.findMany({ where: { campaignId, ...ON_STAGE }, select: { displayName: true } })).map((e) => e.displayName ?? '');
    const data = enemies.map(({ enemyId, displayName }) => {
      const template: any = this.content.findById('enemies', enemyId);
      const name = nextEnemyName(names, displayName ?? template.name);
      names.push(name);
      return { campaignId, enemyId, displayName: name, currentHp: template.hp };
    });
    const created = await this.prisma.$transaction(data.map((enemy) => this.prisma.enemyInstance.create({ data: enemy, select: { id: true } })));
    return created.map((e) => e.id);
  }
}

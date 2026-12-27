import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { AccessService } from '../access/access.service';
import { GameLockService } from '../realtime/game-lock.service';
import { SaveEncounterDto } from './dto/encounter.dto';
import { isNumbered, nextEnemyName } from './enemy-names';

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
  ) {}

  async list(masterId: string) {
    const saved = await this.prisma.savedEncounter.findMany({ where: { masterId }, orderBy: { name: 'asc' } });
    return saved.map(({ id, name, enemies }) => ({ id, name, enemies: enemies as unknown as SavedEnemy[] }));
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

      const catalog = new Map(this.content.findAll('enemies').map((e: any) => [e.id, e]));
      const enemies = saved.enemies as unknown as SavedEnemy[];
      const known = enemies.filter((e) => catalog.has(e.enemyId)); // el catálogo ha podido cambiar desde que se guardó
      if (known.length === 0) throw new BadRequestException('Los enemigos de ese encuentro ya no están en el catálogo.');

      const names = (await this.prisma.enemyInstance.findMany({ where: { campaignId }, select: { displayName: true } })).map((e) => e.displayName ?? '');
      const data = known.map(({ enemyId, displayName }) => {
        const template: any = catalog.get(enemyId);
        const name = nextEnemyName(names, displayName ?? template.name);
        names.push(name);
        return { campaignId, enemyId, displayName: name, currentHp: template.hp };
      });
      const created = await this.prisma.$transaction(data.map((enemy) => this.prisma.enemyInstance.create({ data: enemy, select: { id: true } })));
      const missing = enemies.length - known.length;
      return {
        enemyInstanceIds: created.map((e) => e.id),
        message: `«${saved.name}» colocado y marcado.${missing ? ` ${missing === 1 ? 'Un enemigo ya no está' : `${missing} enemigos ya no están`} en el catálogo.` : ''}`,
      };
    });
  }
}

import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { CreateCharacterDto, UpdateCharacterDto } from './dto/create-character.dto';
import { UpdateStatsDto } from './dto/update-stats.dto';
import { GrantItemDto } from './dto/grant-item.dto';
import { CoreStats, maxHp, maxMana } from '../combat/combat.formulas';

const BASE_STAT = 10;

@Injectable()
export class CharactersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
  ) {}

  /**
   * Crea un personaje desde el lobby, SIN campaña asociada. Aplica los
   * modificadores de raza y clase sobre una base de 10 en cada estadística,
   * y calcula vida/maná iniciales con las fórmulas del núcleo de combate.
   */
  async create(ownerId: string, dto: CreateCharacterDto) {
    const race = this.content.findById('races', dto.raceId);
    const klass = this.content.findById('classes', dto.classId);

    const stats: CoreStats = {
      str: BASE_STAT, dex: BASE_STAT, con: BASE_STAT,
      int: BASE_STAT, wis: BASE_STAT, cha: BASE_STAT, spd: BASE_STAT,
    };
    for (const [key, mod] of Object.entries(race.statModifiers ?? {})) {
      stats[key] += mod as number;
    }
    for (const [key, mod] of Object.entries(klass.statModifiers ?? {})) {
      stats[key] += mod as number;
    }

    const character = await this.prisma.character.create({
      data: {
        name: dto.name,
        raceId: dto.raceId,
        classId: dto.classId,
        appearance: dto.appearance,
        ownerId,
        ...stats,
        currentHp: maxHp(stats),
        currentMp: maxMana(stats),
      },
    });

    for (const skillId of klass.startingSkills ?? []) {
      await this.prisma.characterSkill.create({ data: { characterId: character.id, skillId } });
    }

    return character;
  }

  /** Todos los personajes de un jugador (pantalla de stand-by) */
  findMine(ownerId: string) {
    return this.prisma.character.findMany({
      where: { ownerId },
      orderBy: { createdAt: 'desc' },
      include: { inventory: true, learnedSkills: true },
    });
  }

  /** Estadísticas globales del jugador para la pantalla de stand-by */
  async globalStats(ownerId: string) {
    const characters = await this.prisma.character.findMany({ where: { ownerId } });
    const campaignsPlayed = await this.prisma.campaignMember.count({ where: { userId: ownerId } });
    return {
      totalCharacters: characters.length,
      highestLevel: characters.reduce((max, c) => Math.max(max, c.level), 0),
      totalGold: characters.reduce((sum, c) => sum + c.gold, 0),
      campaignsPlayed,
    };
  }

  async findById(id: string) {
    const character = await this.prisma.character.findUnique({
      where: { id },
      include: { inventory: true, learnedSkills: true, statusEffects: true },
    });
    if (!character) throw new NotFoundException('Personaje no encontrado.');
    return character;
  }

  /** Historial de campañas en las que ha participado este personaje */
  campaignHistory(characterId: string) {
    return this.prisma.campaignMember.findMany({
      where: { characterId },
      include: { campaign: true },
      orderBy: { joinedAt: 'desc' },
    });
  }

  /** Un jugador solo puede editar/eliminar SU propio personaje (el DM edita cualquiera vía updateStats) */
  async assertOwnership(characterId: string, userId: string, userRole: string) {
    if (userRole === 'MASTER') return;
    const character = await this.findById(characterId);
    if (character.ownerId !== userId) {
      throw new ForbiddenException('No puedes modificar el personaje de otro jugador.');
    }
  }

  async update(characterId: string, ownerId: string, dto: UpdateCharacterDto) {
    await this.assertOwnership(characterId, ownerId, 'PLAYER');
    return this.prisma.character.update({ where: { id: characterId }, data: dto });
  }

  async remove(characterId: string, ownerId: string) {
    await this.assertOwnership(characterId, ownerId, 'PLAYER');
    return this.prisma.character.delete({ where: { id: characterId } });
  }

  /** Reservado al DM: editar cualquier estadística de cualquier personaje */
  updateStats(characterId: string, dto: UpdateStatsDto) {
    return this.prisma.character.update({ where: { id: characterId }, data: dto });
  }

  applyDamage(characterId: string, amount: number) {
    return this.prisma.character.update({
      where: { id: characterId },
      data: { currentHp: { decrement: amount } },
    });
  }

  applyHeal(characterId: string, amount: number) {
    return this.prisma.character.update({
      where: { id: characterId },
      data: { currentHp: { increment: amount } },
    });
  }

  /**
   * Reservado al DM: subir o bajar vida de un personaje SIN necesidad de que
   * esté en combate (ej. daño narrativo, curación de descanso). `delta`
   * negativo daña, positivo cura; se acota entre 0 y la vida máxima real.
   */
  async dmAdjustHp(characterId: string, delta: number) {
    const character = await this.findById(characterId);
    const stats: CoreStats = {
      str: character.str, dex: character.dex, con: character.con,
      int: character.int, wis: character.wis, cha: character.cha, spd: character.spd,
    };
    const max = maxHp(stats);
    const newHp = Math.max(0, Math.min(max, character.currentHp + delta));
    return this.prisma.character.update({
      where: { id: characterId },
      data: { currentHp: newHp, isAlive: newHp > 0 },
    });
  }

  /**
   * Reservado al DM: dar un objeto a un personaje, ya sea del catálogo
   * (content/items.json, vía itemId) o uno improvisado sobre la marcha
   * (customName/customDescription) — por ejemplo algo único que sale de un
   * cofre narrativo y no tiene por qué existir como contenido predefinido.
   */
  grantItem(characterId: string, dto: GrantItemDto) {
    if (dto.itemId) {
      this.content.findById('items', dto.itemId); // valida que exista, lanza 404 si no
    }
    return this.prisma.inventoryItem.create({
      data: {
        characterId,
        itemId: dto.itemId,
        customName: dto.itemId ? undefined : dto.customName,
        customDescription: dto.itemId ? undefined : dto.customDescription,
        quantity: dto.quantity ?? 1,
      },
    });
  }
}

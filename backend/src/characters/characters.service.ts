import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { CreateCharacterDto, UpdateCharacterDto } from './dto/create-character.dto';
import { UpdateStatsDto } from './dto/update-stats.dto';
import { GrantItemDto } from './dto/grant-item.dto';
import { CoreStats, abilityModifier, maxHp, maxMana } from '../combat/combat.formulas';
import { resolveEquippedEffects, resolveItemDefinition } from './equipment.util';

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
        currentHp: maxHp(klass.baseHp, klass.hpPerLevel, 1, abilityModifier(stats.con)),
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

  /** Vida máxima real de un personaje: depende de su clase y nivel, no solo de las estadísticas */
  async getMaxHp(characterId: string): Promise<number> {
    const character = await this.findById(characterId);
    const klass = this.content.findById('classes', character.classId);
    const effective = await this.getEffectiveStats(characterId);
    return maxHp(klass.baseHp, klass.hpPerLevel, character.level, abilityModifier(effective.con));
  }

  /**
   * Reservado al DM: subir o bajar vida de un personaje SIN necesidad de que
   * esté en combate (ej. daño narrativo, curación de descanso). `delta`
   * negativo daña, positivo cura; se acota entre 0 y la vida máxima real
   * (incluyendo bonificadores de equipo, si algún día CON se ve afectada).
   */
  async dmAdjustHp(characterId: string, delta: number) {
    const max = await this.getMaxHp(characterId);
    const character = await this.findById(characterId);
    const newHp = Math.max(0, Math.min(max, character.currentHp + delta));
    return this.prisma.character.update({
      where: { id: characterId },
      data: { currentHp: newHp, isAlive: newHp > 0 },
    });
  }

  /** Reservado al DM: sumar o restar oro (ej. recompensa narrativa) */
  async dmAdjustGold(characterId: string, delta: number) {
    const character = await this.findById(characterId);
    const newGold = Math.max(0, character.gold + delta);
    return this.prisma.character.update({ where: { id: characterId }, data: { gold: newGold } });
  }

  /** Reservado al DM: sumar o restar experiencia (ej. recompensa narrativa o victoria en combate) */
  async dmAdjustXp(characterId: string, delta: number) {
    const character = await this.findById(characterId);
    const newXp = Math.max(0, character.experience + delta);
    return this.prisma.character.update({ where: { id: characterId }, data: { experience: newXp } });
  }

  /** Estadísticas base + bonificadores de todo lo que el personaje lleve equipado */
  async getEffectiveStats(characterId: string): Promise<CoreStats> {
    const character = await this.findById(characterId);
    const base: CoreStats = {
      str: character.str, dex: character.dex, con: character.con,
      int: character.int, wis: character.wis, cha: character.cha, spd: character.spd,
    };
    const { stats } = resolveEquippedEffects(base, character.inventory, this.content);
    return stats;
  }

  /**
   * Desglose completo para la ficha de personaje: puntuación base, cuánto
   * suma el equipo por separado, el resultado final (ej. Fuerza 13 +3), y
   * la vida máxima real (depende de la clase y el nivel, no de una fórmula
   * genérica — ver maxHp en combat.formulas.ts).
   */
  async getFullStats(characterId: string) {
    const character = await this.findById(characterId);
    const base: CoreStats = {
      str: character.str, dex: character.dex, con: character.con,
      int: character.int, wis: character.wis, cha: character.cha, spd: character.spd,
    };
    const { stats: effective } = resolveEquippedEffects(base, character.inventory, this.content);
    const bonus: Partial<CoreStats> = {};
    for (const key of Object.keys(base) as (keyof CoreStats)[]) {
      const diff = effective[key] - base[key];
      if (diff !== 0) bonus[key] = diff;
    }
    const klass = this.content.findById('classes', character.classId);
    const maxHitPoints = maxHp(klass.baseHp, klass.hpPerLevel, character.level, abilityModifier(effective.con));
    return { base, bonus, effective, maxHp: maxHitPoints };
  }

  /** Bonificadores de defensa/arma actualmente equipados (para el motor de combate) */
  async getEquippedEffects(characterId: string) {
    const character = await this.findById(characterId);
    const base: CoreStats = {
      str: character.str, dex: character.dex, con: character.con,
      int: character.int, wis: character.wis, cha: character.cha, spd: character.spd,
    };
    return resolveEquippedEffects(base, character.inventory, this.content);
  }

  /**
   * Reservado al DM: dar un objeto a un personaje, ya sea del catálogo
   * (content/items.json, vía itemId) o uno improvisado sobre la marcha
   * (dto.definition, con la misma forma que el catálogo) — por ejemplo algo
   * único que sale de un cofre narrativo y no tiene por qué existir como
   * contenido predefinido.
   */
  grantItem(characterId: string, dto: GrantItemDto) {
    if (dto.itemId) {
      this.content.findById('items', dto.itemId); // valida que exista, lanza 404 si no
    } else if (!dto.definition?.name) {
      throw new BadRequestException('Un objeto personalizado necesita al menos un nombre.');
    }
    return this.prisma.inventoryItem.create({
      data: {
        characterId,
        itemId: dto.itemId,
        definition: dto.itemId ? undefined : (dto.definition as any),
        quantity: dto.quantity ?? 1,
      },
    });
  }

  /**
   * Equipa o desequipa un objeto. Si es equipable, primero desequipa
   * cualquier otro objeto del MISMO slot (arma/armadura/accesorio) que este
   * personaje ya llevara puesto — solo una arma, una armadura y un accesorio
   * a la vez. Lo puede hacer el propio jugador (es su turno de usar su
   * equipo) o el máster.
   */
  async equipItem(characterId: string, inventoryItemId: string, equipped: boolean) {
    const item = await this.prisma.inventoryItem.findUnique({ where: { id: inventoryItemId } });
    if (!item || item.characterId !== characterId) throw new NotFoundException('Objeto no encontrado en el inventario de este personaje.');

    const definition = resolveItemDefinition(item, this.content);
    if (!definition.equipable) throw new BadRequestException(`"${definition.name}" no se puede equipar.`);

    if (equipped) {
      const character = await this.findById(characterId);
      const sameSlotIds = character.inventory
        .filter((i) => i.equipped && i.id !== item.id)
        .filter((i) => resolveItemDefinition(i, this.content).equipable?.slot === definition.equipable!.slot)
        .map((i) => i.id);
      if (sameSlotIds.length) {
        await this.prisma.inventoryItem.updateMany({ where: { id: { in: sameSlotIds } }, data: { equipped: false } });
      }
    }

    return this.prisma.inventoryItem.update({ where: { id: inventoryItemId }, data: { equipped } });
  }

  /**
   * Usa un objeto consumible: aplica su efecto (curar vida, restaurar maná;
   * quitar estado alterado y buffs quedan definidos en el modelo pero su
   * efecto todavía no se aplica) y reduce/consume la cantidad. Lo puede
   * hacer el propio jugador o el máster. Si se pasa `combatId` (el personaje
   * está en ese combate activo), cuenta como la acción secundaria del turno
   * y no se puede repetir hasta el siguiente — fuera de combate no hay límite.
   */
  async useItem(characterId: string, inventoryItemId: string, combatId?: string) {
    const item = await this.prisma.inventoryItem.findUnique({ where: { id: inventoryItemId } });
    if (!item || item.characterId !== characterId) throw new NotFoundException('Objeto no encontrado en el inventario de este personaje.');

    const definition = resolveItemDefinition(item, this.content);
    if (!definition.usable) throw new BadRequestException(`"${definition.name}" no es un objeto usable.`);

    let participant: { id: string } | null = null;
    if (combatId) {
      participant = await this.prisma.combatParticipant.findFirst({ where: { combatId, characterId } });
      if (participant) {
        const fresh = await this.prisma.combatParticipant.findUnique({ where: { id: participant.id } });
        if (fresh?.usedSecondaryAction) {
          throw new BadRequestException('Ya has usado tu acción secundaria este turno.');
        }
      }
    }

    const character = await this.findById(characterId);
    const effective = await this.getEffectiveStats(characterId);

    let updatedCharacter = character as any;
    const effect = definition.usable;

    if (effect.effect === 'heal') {
      const max = await this.getMaxHp(characterId);
      updatedCharacter = await this.prisma.character.update({
        where: { id: characterId },
        data: { currentHp: Math.min(max, character.currentHp + effect.value) },
      });
    } else if (effect.effect === 'restore_mana') {
      const max = maxMana(effective);
      updatedCharacter = await this.prisma.character.update({
        where: { id: characterId },
        data: { currentMp: Math.min(max, character.currentMp + effect.value) },
      });
    } else if (effect.effect === 'cure_status') {
      await this.prisma.statusEffectInstance.deleteMany({ where: { characterId, statusId: effect.statusId } });
    }
    // 'buff' queda modelado pero todavía sin motor de duración/turnos — no se aplica.

    if (participant) {
      await this.prisma.combatParticipant.update({ where: { id: participant.id }, data: { usedSecondaryAction: true } });
    }

    const remaining = item.quantity - 1;
    if (remaining > 0) {
      await this.prisma.inventoryItem.update({ where: { id: inventoryItemId }, data: { quantity: remaining } });
    } else {
      await this.prisma.inventoryItem.delete({ where: { id: inventoryItemId } });
    }

    return { character: updatedCharacter, effect };
  }
}

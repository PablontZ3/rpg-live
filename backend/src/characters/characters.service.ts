import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { CreateCharacterDto, UpdateCharacterDto } from './dto/create-character.dto';
import { UpdateStatsDto } from './dto/update-stats.dto';
import { GrantItemDto } from './dto/grant-item.dto';
import { CoreStats, abilityModifier, maxHp, maxResource, levelForXp, ATTRIBUTE_POINTS_PER_LEVEL, SKILL_CHOICE_TIERS } from '../combat/combat.formulas';
import { resolveEquippedEffects, resolveItemDefinition } from './equipment.util';

const BASE_STAT = 10;

@Injectable()
export class CharactersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly eventEmitter: EventEmitter2,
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

    const resourceStatMod = abilityModifier(stats[klass.resourceStat as keyof CoreStats] ?? 10);
    const character = await this.prisma.character.create({
      data: {
        name: dto.name,
        raceId: dto.raceId,
        classId: dto.classId,
        appearance: dto.appearance,
        ownerId,
        ...stats,
        currentHp: maxHp(klass.baseHp, klass.hpPerLevel, 1, abilityModifier(stats.con)),
        currentMp: maxResource(klass.resourceBaseAtLevel1, klass.resourcePerLevel, 1, resourceStatMod),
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
   * Versión optimizada de getMaxHp para múltiples personajes.
   * Carga todos los personajes con inventario en una sola query y calcula en memoria.
   * Evita N+1 queries cuando se necesita maxHp de múltiples personajes.
   */
  async getMaxHpBatch(characterIds: string[]): Promise<Map<string, number>> {
    if (characterIds.length === 0) {
      return new Map();
    }

    // Cargar todos los personajes con inventario en una sola query
    const characters = await this.prisma.character.findMany({
      where: { id: { in: characterIds } },
      include: { inventory: true },
    });

    const result = new Map<string, number>();

    for (const character of characters) {
      const klass = this.content.findById('classes', character.classId);

      // Calcular stats efectivos en memoria (sin queries adicionales)
      const base: CoreStats = {
        str: character.str,
        dex: character.dex,
        con: character.con,
        int: character.int,
        wis: character.wis,
        cha: character.cha,
        spd: character.spd,
      };
      const { stats } = resolveEquippedEffects(base, character.inventory, this.content);

      // Calcular maxHp
      const hp = maxHp(klass.baseHp, klass.hpPerLevel, character.level, abilityModifier(stats.con));
      result.set(character.id, hp);
    }

    return result;
  }

  /** Recurso máximo (Maná/Furia/etc.) de un personaje: depende de su clase y nivel */
  async getMaxResource(characterId: string): Promise<number> {
    const character = await this.findById(characterId);
    const klass = this.content.findById('classes', character.classId);
    const effective = await this.getEffectiveStats(characterId);
    const resourceStatMod = abilityModifier(effective[klass.resourceStat as keyof CoreStats] ?? 10);
    return maxResource(klass.resourceBaseAtLevel1, klass.resourcePerLevel, character.level, resourceStatMod);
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
    const updated = await this.prisma.character.update({ where: { id: characterId }, data: { gold: newGold } });

    // Emitir evento para sincronizar con el jugador
    this.eventEmitter.emit('character.resourceUpdated', {
      characterId,
      type: 'gold',
      value: newGold,
      delta,
    });

    return updated;
  }

  /**
   * Reservado al DM: sumar o restar experiencia (ej. recompensa narrativa o
   * victoria en combate). Si la XP acumulada cruza el umbral del siguiente
   * nivel, sube de nivel de verdad (incluso varios de golpe si la ganancia
   * es grande), concediendo puntos de atributo sin repartir por cada nivel
   * ganado. No sube más allá de MAX_LEVEL.
   */
  async dmAdjustXp(characterId: string, delta: number) {
    const character = await this.findById(characterId);
    const newXp = Math.max(0, character.experience + delta);
    const newLevel = levelForXp(newXp);
    const levelsGained = Math.max(0, newLevel - character.level);

    // Calcular skillPoints ganados: 1 cada 2 niveles
    const oldSkillPoints = Math.floor(character.level / 2);
    const newSkillPoints = Math.floor(newLevel / 2);
    const skillPointsGained = newSkillPoints - oldSkillPoints;

    const updateData: any = {
      experience: newXp,
      level: newLevel,
      unspentStatPoints: { increment: levelsGained * ATTRIBUTE_POINTS_PER_LEVEL },
      skillPoints: { increment: skillPointsGained },
    };

    // Si subió de nivel, restaurar HP y MP al máximo
    if (levelsGained > 0) {
      const klass = this.content.findById('classes', character.classId);
      const race = this.content.findById('races', character.raceId);

      // Calcular maxHp usando la fórmula de la clase
      const conModifier = abilityModifier(character.con + (race.statModifiers?.con ?? 0));
      const calculatedMaxHp = maxHp(klass.baseHp, klass.hpPerLevel, newLevel, conModifier);

      // Calcular maxMp usando la fórmula del recurso de la clase
      const resourceStat = klass.resourceStat ?? 'int'; // Por defecto INT si no está especificado
      const statValue = (character[resourceStat as keyof typeof character] as number) + (race.statModifiers?.[resourceStat] ?? 0);
      const resourceModifier = abilityModifier(statValue);
      const calculatedMaxMp = maxResource(
        klass.resourceBaseAtLevel1 ?? 50,
        klass.resourcePerLevel ?? 5,
        newLevel,
        resourceModifier
      );

      // Restaurar HP y MP al máximo
      updateData.currentHp = calculatedMaxHp;
      updateData.currentMp = calculatedMaxMp;
    }

    const updated = await this.prisma.character.update({
      where: { id: characterId },
      data: updateData,
    });

    // Emitir evento para sincronizar con el jugador
    this.eventEmitter.emit('character.resourceUpdated', {
      characterId,
      type: 'xp',
      value: newXp,
      delta,
      levelUp: levelsGained > 0,
      newLevel,
    });

    return updated;
  }

  /** El propio jugador reparte un punto de atributo pendiente (o el máster, para corregir) */
  async allocateStatPoint(characterId: string, stat: keyof CoreStats, amount: number) {
    if (amount <= 0) throw new BadRequestException('La cantidad a repartir debe ser positiva.');
    const character = await this.findById(characterId);
    if (character.unspentStatPoints < amount) {
      throw new BadRequestException('No tienes suficientes puntos de atributo pendientes.');
    }
    return this.prisma.character.update({
      where: { id: characterId },
      data: {
        [stat]: { increment: amount },
        unspentStatPoints: { decrement: amount },
      },
    });
  }

  /**
   * Árbol completo de habilidades disponibles para la clase del personaje.
   * Muestra todas las habilidades del árbol (5/10/15/20), el rank actual de cada una,
   * y los puntos de habilidad disponibles. El jugador gana 1 punto cada 2 niveles.
   */
  async getAvailableSkillChoices(characterId: string) {
    const character = await this.findById(characterId);
    const klass = this.content.findById('classes', character.classId);
    const learnedSkillsMap = new Map(character.learnedSkills.map((s) => [s.skillId, s.rank]));
    const tiers: { tier: number; options: any[]; unlocked: boolean }[] = [];

    for (const tier of SKILL_CHOICE_TIERS) {
      const optionIds: string[] = klass.skillTiers?.[String(tier)] ?? [];
      if (optionIds.length === 0) continue;

      tiers.push({
        tier,
        options: optionIds.map((id) => {
          const skill = this.content.findById('skills', id);
          const currentRank = learnedSkillsMap.get(id) || 0;
          const nextRank = currentRank + 1;
          const isMaxed = skill.maxRank && currentRank >= skill.maxRank;
          const canUpgrade = skill.upgradeable !== false && !isMaxed;

          return {
            ...skill,
            currentRank,
            nextRank,
            isMaxed,
            canUpgrade,
            displayName: currentRank > 0 ? `${skill.name} ${this.romanNumeral(currentRank)}` : skill.name,
            nextRankName: `${skill.name} ${this.romanNumeral(nextRank)}`,
            // Incluir bonuses del siguiente rank si existe
            nextRankBonuses: skill.rankBonuses?.[nextRank] || null,
          };
        }),
        unlocked: character.level >= tier,
      });
    }

    return {
      level: character.level,
      skillPoints: character.skillPoints || 0,
      maxSkillPoints: Math.floor(character.level / 2), // 1 punto cada 2 niveles
      tiers
    };
  }

  private romanNumeral(num: number): string {
    if (num === 1) return '';
    const map: [number, string][] = [
      [10, 'X'], [9, 'IX'], [8, 'VIII'], [7, 'VII'], [6, 'VI'],
      [5, 'V'], [4, 'IV'], [3, 'III'], [2, 'II']
    ];
    for (const [val, numeral] of map) {
      if (num === val) return numeral;
    }
    return `${num}`; // fallback para números > 10
  }

  /**
   * El jugador aprende o mejora una habilidad gastando 1 punto de habilidad.
   * El jugador gana 1 punto cada 2 niveles (nivel 20 = 10 puntos totales).
   * Las habilidades pueden mejorarse hasta su maxRank (típicamente 10).
   */
  async chooseSkill(characterId: string, tier: number, skillId: string) {
    const character = await this.findById(characterId);

    // Verificar puntos de habilidad disponibles
    if (character.skillPoints <= 0) {
      throw new BadRequestException('No tienes puntos de habilidad disponibles. Ganas 1 punto cada 2 niveles.');
    }

    // Verificar que el tier esté desbloqueado
    if (character.level < tier) {
      throw new BadRequestException(`Necesitas nivel ${tier} para desbloquear este tramo de habilidades.`);
    }

    // Verificar que la habilidad pertenece al tier de la clase
    const klass = this.content.findById('classes', character.classId);
    const optionIds: string[] = klass.skillTiers?.[String(tier)] ?? [];
    if (!optionIds.includes(skillId)) {
      throw new BadRequestException('Esa habilidad no pertenece a este tramo de tu clase.');
    }

    // Obtener info de la habilidad
    const skill = this.content.findById('skills', skillId);

    // Buscar si ya tiene esta habilidad aprendida
    const existingSkill = character.learnedSkills.find((s) => s.skillId === skillId);

    if (existingSkill) {
      // Verificar que la habilidad sea mejorable
      if (skill.upgradeable === false) {
        throw new BadRequestException('Esta habilidad no se puede mejorar. Ya está en su máximo nivel.');
      }

      // Verificar maxRank
      if (skill.maxRank && existingSkill.rank >= skill.maxRank) {
        throw new BadRequestException(`Esta habilidad ya está al máximo (Rango ${this.romanNumeral(skill.maxRank)})`);
      }

      // Mejorar la habilidad existente (incrementar rank) y decrementar puntos
      await this.prisma.character.update({
        where: { id: characterId },
        data: { skillPoints: { decrement: 1 } },
      });

      return this.prisma.characterSkill.update({
        where: { id: existingSkill.id },
        data: { rank: existingSkill.rank + 1 },
      });
    } else {
      // Aprender la habilidad por primera vez (rank 1) y decrementar puntos
      await this.prisma.character.update({
        where: { id: characterId },
        data: { skillPoints: { decrement: 1 } },
      });

      return this.prisma.characterSkill.create({ data: { characterId, skillId, rank: 1 } });
    }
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
    const resourceStatMod = abilityModifier(effective[klass.resourceStat as keyof CoreStats] ?? 10);
    const maxResourcePoints = maxResource(klass.resourceBaseAtLevel1, klass.resourcePerLevel, character.level, resourceStatMod);
    return { base, bonus, effective, maxHp: maxHitPoints, maxMp: maxResourcePoints };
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
  async grantItem(characterId: string, dto: GrantItemDto) {
    const item = this.content.findById('items', dto.itemId); // valida que exista en el catálogo, lanza 404 si no
    const inventoryItem = await this.prisma.inventoryItem.create({
      data: {
        characterId,
        itemId: dto.itemId,
        quantity: dto.quantity ?? 1,
      },
    });

    // Emitir evento para sincronizar con el jugador
    this.eventEmitter.emit('character.itemGranted', {
      characterId,
      itemId: dto.itemId,
      itemName: item.name,
      quantity: dto.quantity ?? 1,
      inventoryItemId: inventoryItem.id,
    });

    return inventoryItem;
  }

  /**
   * Equipa un objeto en un slot específico. Desequipa automáticamente lo que
   * estuviera en ese slot. Si el objeto es un arma a dos manos y se equipa en
   * mainHand, vacía offHand automáticamente.
   */
  async equipItem(characterId: string, inventoryItemId: string, slot: string | null) {
    const item = await this.prisma.inventoryItem.findUnique({ where: { id: inventoryItemId } });
    if (!item || item.characterId !== characterId) throw new NotFoundException('Objeto no encontrado en el inventario de este personaje.');

    const definition = resolveItemDefinition(item, this.content);
    if (!definition.equipable) throw new BadRequestException(`"${definition.name}" no se puede equipar.`);

    if (slot !== null) {
      const character = await this.findById(characterId);

      const sameSlotItem = character.inventory.find((i) => i.equippedSlot === slot && i.id !== item.id);
      if (sameSlotItem) {
        await this.prisma.inventoryItem.update({ where: { id: sameSlotItem.id }, data: { equippedSlot: null } });
      }

      if (definition.equipable.handedness === 'two' && slot === 'mainHand') {
        const offHandItem = character.inventory.find((i) => i.equippedSlot === 'offHand');
        if (offHandItem) {
          await this.prisma.inventoryItem.update({ where: { id: offHandItem.id }, data: { equippedSlot: null } });
        }
      }

      if (slot === 'mainHand' || slot === 'offHand') {
        const otherSlot = slot === 'mainHand' ? 'offHand' : 'mainHand';
        const otherHandItem = character.inventory.find((i) => i.equippedSlot === otherSlot);
        if (otherHandItem) {
          const otherDef = resolveItemDefinition(otherHandItem, this.content);
          if (otherDef.equipable?.handedness === 'two') {
            throw new BadRequestException('No puedes equipar nada en la otra mano mientras llevas un arma a dos manos.');
          }
        }
      }
    }

    return this.prisma.inventoryItem.update({ where: { id: inventoryItemId }, data: { equippedSlot: slot } });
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
      const max = await this.getMaxResource(characterId);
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

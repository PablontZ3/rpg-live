import { Spoils } from '../economy/loot.rules';
import { Injectable, Logger, NotFoundException, OnApplicationBootstrap, BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Character, CharacterSkill, InventoryItem, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { AccessService } from '../access/access.service';
import { ContentService } from '../content/content.service';
import { CharacterPreviewDto, CharacterStyleDto, CreateCharacterDto, UpdateCharacterDto } from './dto/create-character.dto';
import { UpdateStatsDto } from './dto/update-stats.dto';
import { GrantItemDto } from './dto/grant-item.dto';
import { BURDEN, CoreStats, XpProgress, abilityModifier, critChance, maxHp, maxResource, movementFor, sortByInitiative, xpProgress, SKILL_CHOICE_TIERS } from '../combat/combat.formulas';
import { skillRequiredLevel } from '../combat/combat.skills';
import { MembershipEndedEvent } from '../campaigns/events/membership-ended.event';
import { StyleField, styleError, traitsError } from './customization.rules';
import { EdgeSource, countedTraits, learnProblem, learnedSource } from '../dice/proficiency.rules';
import { startingKit } from './background.rules';
import { RestType, recovered, restedVitals } from './rest.rules';
import { PointKind, guessStatOrder, levelsOfNextPoints, missingSkillPoints } from './points.rules';
import { clearStatusEffects } from '../combat/status-effects.util';
import { addItem, lockCharacters, startingInventory } from './inventory.util';
import { inventItem } from './invented-item.rules';
import { requireText } from '../common/validators/text';
import { fitsSlot, resolveEquippedEffects, resolveItemDefinition } from './equipment.util';

const BASE_STAT = 10;
/** Tope de oro y experiencia: holgado para jugar y dentro de lo que cabe en la base de datos */
export const MAX_TOTAL = 999_999_999;
/** "Tramo" de las habilidades con las que se empieza, que se pueden mejorar desde el primer punto */
const STARTING_TIER = 1;

/** Una entrega de experiencia ya guardada, pendiente de contarse a las pantallas */
export interface XpGrant {
  character: Character;
  delta: number;
  progress: XpProgress;
}

@Injectable()
export class CharactersService implements OnApplicationBootstrap {
  private readonly logger = new Logger(CharactersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly eventEmitter: EventEmitter2,
    private readonly access: AccessService,
  ) {}

  /**
   * Con qué empieza un personaje: modificadores de raza, clase y trasfondo
   * sobre una base de 10 en cada estadística, vida y recurso según las fórmulas
   * del núcleo de combate, y el equipo inicial de la clase, ya puesto, con los
   * cambios del trasfondo (`startingKit`).
   */
  startingState(dto: CharacterPreviewDto) {
    const klass = this.content.findById('classes', dto.classId);
    const background = this.content.findById('backgrounds', dto.backgroundId);
    const stats = this.startingStats(dto);

    const { items, gold } = startingKit(klass, background);
    const inventory = startingInventory(items, (id) => this.content.findById('items', id));
    const { stats: equipped } = resolveEquippedEffects(stats, inventory.map((i) => ({ ...i, id: '', definition: null })), this.content);
    const resourceStatMod = abilityModifier(equipped[klass.resourceStat as keyof CoreStats] ?? 10);
    return {
      stats,
      gold,
      hp: maxHp(klass.baseHp, klass.hpPerLevel, 1, abilityModifier(equipped.con)),
      mp: maxResource(klass.resourceBaseAtLevel1, klass.resourcePerLevel, 1, resourceStatMod),
      inventory,
    };
  }

  /** Los atributos recién creado. Los personajes anteriores a los trasfondos no tienen (`backgroundId: null`) */
  private startingStats({ raceId, classId, backgroundId }: Pick<Character, 'raceId' | 'classId' | 'backgroundId'>): CoreStats {
    const stats: CoreStats = {
      str: BASE_STAT, dex: BASE_STAT, con: BASE_STAT,
      int: BASE_STAT, wis: BASE_STAT, cha: BASE_STAT, spd: BASE_STAT,
    };
    const sources = [this.content.findById('races', raceId), this.content.findById('classes', classId)];
    if (backgroundId) sources.push(this.content.findById('backgrounds', backgroundId));
    for (const { statModifiers } of sources) {
      for (const [key, mod] of Object.entries(statModifiers ?? {})) stats[key as keyof CoreStats] += mod as number;
    }
    return stats;
  }

  /** Los personajes anteriores al historial de puntos no lo tienen: se reconstruye al arrancar, una sola vez */
  async onApplicationBootstrap() {
    const untracked = await this.prisma.character.findMany({ where: { pointsTracked: false }, include: { learnedSkills: true } });
    for (const character of untracked) {
      try {
        await this.rebuildPointHistory(character);
      } catch (error) {
        // Un personaje de una raza o clase que ya no está en el catálogo no impide arrancar
        this.logger.warn(`No se pudo reconstruir el historial de puntos de ${character.name}: ${(error as Error).message}`);
      }
    }
    await this.trimVitals();
  }

  /** Un cambio de equilibrio puede haber bajado los máximos: nadie se queda con más vida o recurso de los que le caben */
  private async trimVitals() {
    for (const character of await this.prisma.character.findMany({ include: { inventory: true } })) {
      try {
        const max = this.maxVitals(character);
        if (character.currentHp > max.hp || character.currentMp > max.mp) await this.clampVitals(character.id);
      } catch (error) {
        this.logger.warn(`No se pudo revisar la vida de ${character.name}: ${(error as Error).message}`);
      }
    }
  }

  /**
   * Supone un orden de gasto y lo reparte por niveles. Antes, bajar de nivel
   * dejaba lo gastado y los puntos en negativo: los que faltan son los últimos.
   */
  private async rebuildPointHistory(character: Character & { learnedSkills: CharacterSkill[] }) {
    const klass = this.content.findById('classes', character.classId);
    const isStarting = (id: string) => (klass.startingSkills ?? []).includes(id);
    const skills = [...character.learnedSkills]
      .sort((a, b) => skillRequiredLevel(klass, a.skillId) - skillRequiredLevel(klass, b.skillId))
      .flatMap(({ skillId, rank }) => Array<string>(rank - (isStarting(skillId) ? 1 : 0)).fill(skillId)); // la inicial viene de regalo
    const stats = guessStatOrder(character, this.startingStats(character));

    await this.prisma.$transaction(async (tx) => {
      const settle = async (kind: PointKind, targets: string[], points: number) => {
        const owed = Math.min(targets.length, Math.max(0, -points));
        const kept = targets.slice(0, targets.length - owed);
        const levels = levelsOfNextPoints(kind, [], character.level, kept.length);
        await tx.pointSpend.createMany({ data: kept.map((target, i) => ({ characterId: character.id, kind, target, level: levels[i], guessed: true })) });
        return { undone: targets.slice(kept.length), points: points + owed };
      };
      const attributes = await settle('ATTRIBUTE', stats, character.unspentStatPoints);
      const learned = await settle('SKILL', skills, character.skillPoints + missingSkillPoints(character.level, skills.length, character.skillPoints));
      await this.undoSkillRanks(tx, character.id, learned.undone);
      await tx.character.update({
        where: { id: character.id },
        data: {
          ...this.withoutPoints(character, attributes.undone),
          unspentStatPoints: attributes.points,
          skillPoints: learned.points,
          pointsTracked: true,
        },
      });
      if (attributes.undone.length + learned.undone.length > 0) {
        this.logger.log(`${character.name}: ajustado a su nivel ${character.level} (${attributes.undone.length} puntos de atributo y ${learned.undone.length} de habilidad menos)`);
      }
    });
    await this.clampVitals(character.id);
  }

  private withoutPoints(character: Character, undone: string[]): CoreStats {
    const { str, dex, con, int, wis, cha, spd } = character;
    const stats = { str, dex, con, int, wis, cha, spd };
    for (const key of undone) stats[key as keyof CoreStats]--;
    return stats;
  }

  /** Un rango menos por cada punto deshecho; sin rangos, la habilidad se olvida */
  private async undoSkillRanks(tx: Prisma.TransactionClient, characterId: string, undone: string[]) {
    for (const skillId of undone) {
      await tx.characterSkill.updateMany({ where: { characterId, skillId }, data: { rank: { decrement: 1 } } });
    }
    if (undone.length > 0) await tx.characterSkill.deleteMany({ where: { characterId, rank: { lte: 0 } } });
  }

  private async spentLevels(characterId: string, kind: PointKind): Promise<number[]> {
    const spends = await this.prisma.pointSpend.findMany({ where: { characterId, kind }, select: { level: true } });
    return spends.map((s) => s.level);
  }

  /** Qué se decidió con los puntos de cada nivel, y cuántos quedan por gastar de cada uno */
  async getPointHistory(characterId: string) {
    const { level, unspentStatPoints, skillPoints } = await this.findById(characterId);
    const spends = await this.prisma.pointSpend.findMany({ where: { characterId }, orderBy: { id: 'asc' } });
    const spentLevels = (kind: PointKind) => spends.filter((s) => s.kind === kind).map((s) => s.level);
    const pending = {
      ATTRIBUTE: levelsOfNextPoints('ATTRIBUTE', spentLevels('ATTRIBUTE'), level, Math.max(0, unspentStatPoints)),
      SKILL: levelsOfNextPoints('SKILL', spentLevels('SKILL'), level, Math.max(0, skillPoints)),
    };
    const levels = [...new Set([...spends.map((s) => s.level), ...pending.ATTRIBUTE, ...pending.SKILL])].sort((a, b) => a - b);
    const targets = (kind: PointKind, of: number) => spends.filter((s) => s.kind === kind && s.level === of).map((s) => s.target);
    return {
      guessed: spends.some((s) => s.guessed),
      levels: levels.map((of) => ({
        level: of,
        attributes: targets('ATTRIBUTE', of),
        skills: targets('SKILL', of).map((id) => this.content.findById('skills', id).name as string),
        pendingAttributes: pending.ATTRIBUTE.filter((l) => l === of).length,
        pendingSkills: pending.SKILL.filter((l) => l === of).length,
      })),
    };
  }

  /** Crea un personaje desde el lobby, SIN campaña asociada */
  async create(ownerId: string, dto: CreateCharacterDto) {
    const { stats, gold, hp, mp, inventory } = this.startingState(dto);
    const style = this.checkedStyle({ ...dto, traitIds: dto.traitIds ?? [] }, 1);
    const klass = this.content.findById('classes', dto.classId);
    return this.prisma.character.create({
      data: {
        name: dto.name,
        raceId: dto.raceId,
        classId: dto.classId,
        backgroundId: dto.backgroundId,
        ...style,
        ownerId,
        ...stats,
        pointsTracked: true,
        gold,
        currentHp: hp,
        currentMp: mp,
        inventory: { create: inventory },
        learnedSkills: { create: (klass.startingSkills ?? []).map((skillId: string) => ({ skillId })) },
      },
    });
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
      include: { campaign: { select: { id: true, code: true, name: true, status: true, imageUrl: true } } },
      orderBy: { joinedAt: 'desc' },
    });
  }

  async update(characterId: string, ownerId: string, dto: UpdateCharacterDto) {
    await this.access.assertCharacterOwner(characterId, ownerId);
    const character = await this.prisma.character.findUniqueOrThrow({ where: { id: characterId } });
    // No recibe sus atributos, objetos ni oro: ya empezó a jugar sin ellos
    if (dto.backgroundId !== undefined && character.backgroundId) throw new BadRequestException('El trasfondo no se puede cambiar.');
    const style = this.checkedStyle(dto, character.level);
    if (dto.traitIds) await this.assertTraitsCanChange(character, dto.traitIds);
    return this.prisma.character.update({ where: { id: characterId }, data: { name: dto.name, backgroundId: dto.backgroundId, ...style } });
  }

  /** Lo que da ventaja o desventaja a un personaje en las tiradas */
  edgeSources({ level, backgroundId, traitIds, learnedProficiencies }: Pick<Character, 'level' | 'backgroundId' | 'traitIds' | 'learnedProficiencies'>): EdgeSource[] {
    const background = this.content.findAll('backgrounds').find((b) => b.id === backgroundId);
    return [...(background ? [background] : []), ...this.countedTraitsOf(traitIds), learnedSource(level, learnedProficiencies)];
  }

  /** La pericia que se gana a nivel 5, 10 y 15. No se cambia después: se elegiría la ventaja antes de cada tirada */
  async learnProficiency(characterId: string, proficiencyId: string) {
    const character = await this.prisma.character.findUniqueOrThrow({ where: { id: characterId } });
    const proficiency = this.content.findById('proficiencies', proficiencyId);
    const problem = learnProblem(character.level, character.learnedProficiencies, this.edgeSources(character), proficiency);
    if (problem) throw new BadRequestException(problem);
    await this.prisma.character.update({ where: { id: characterId }, data: { learnedProficiencies: { push: proficiency.id } } });
    return { message: `Desde ahora tiras con ventaja en ${proficiency.name}.` };
  }

  private countedTraitsOf(traitIds: string[]) {
    const options = this.content.findAll('customization');
    return countedTraits(traitIds.map((id) => options.find((o) => o.type === 'trait' && o.id === id)).filter((t) => !!t));
  }

  /** En una campaña en marcha solo se elige lo que falte: cambiarlos justo antes de una tirada sería elegir la ventaja */
  private async assertTraitsCanChange({ id, traitIds }: Character, chosen: string[]) {
    if (this.countedTraitsOf(traitIds).every((t) => chosen.includes(t.id))) return;
    const playing = (await this.access.campaignsOfCharacter(id)).some((c) => c.status !== 'LOBBY' && c.status !== 'FINISHED');
    if (playing) throw new BadRequestException('Está en una campaña en marcha: puedes elegir los rasgos que le falten, pero no cambiar los que ya tiene.');
  }

  /** El origen y la fe deben existir. Lo elegido de customization.json, además, ser de su tipo y, si es un título, estar al alcance de su nivel */
  private checkedStyle({ appearance, backstory, portraitId, colorId, titleId, traitIds, originId, faithId }: CharacterStyleDto, level: number) {
    const chosen: [StyleField, string | null | undefined][] = [
      ['portrait', portraitId], ['color', colorId], ['title', titleId],
      ...(traitIds ?? []).map((id): [StyleField, string] => ['trait', id]),
    ];
    if (originId) this.content.findById('origins', originId);
    if (faithId) this.content.findById('faiths', faithId);
    const options = this.content.findAll('customization');
    for (const [type, id] of chosen) {
      const error = id ? styleError(type, options.find((o) => o.id === id), level) : null;
      if (error) throw new BadRequestException(error);
    }
    const unbalanced = traitIds ? traitsError(traitIds.map((id) => options.find((o) => o.id === id))) : null;
    if (unbalanced) throw new BadRequestException(unbalanced);
    return { appearance, backstory, portraitId, colorId, titleId, originId, faithId, traitIds: traitIds ?? undefined };
  }

  async remove(characterId: string, ownerId: string) {
    await this.access.assertCharacterOwner(characterId, ownerId);
    await this.access.assertNotInCombat(characterId, 'No puedes eliminar un personaje que está en combate.');

    // Sin personaje no se participa: se deja libre el sitio en sus campañas, para poder volver con otro
    const campaigns = await this.access.campaignsOfCharacter(characterId);
    const [, character] = await this.prisma.$transaction([
      this.prisma.campaignMember.deleteMany({ where: { characterId, kicked: false } }),
      this.prisma.character.delete({ where: { id: characterId } }),
    ]);
    for (const { code } of campaigns) {
      this.eventEmitter.emit('lobby.membershipEnded', new MembershipEndedEvent(code, ownerId));
      this.eventEmitter.emit('lobby.memberLeft', { campaignCode: code });
    }
    return character;
  }

  /** Reservado al DM: editar cualquier estadística de cualquier personaje */
  async updateStats(characterId: string, dto: UpdateStatsDto) {
    await this.prisma.character.update({ where: { id: characterId }, data: dto });
    return this.clampVitals(characterId);
  }

  /**
   * Recorta vida y recurso a su máximo actual. Hay que llamarlo tras cualquier
   * cambio que pueda bajar ese máximo: quitarse equipo, perder nivel, editar
   * atributos.
   */
  async clampVitals(characterId: string) {
    const character = await this.findById(characterId);
    const currentHp = Math.max(0, Math.min(await this.getMaxHp(characterId), character.currentHp));
    const currentMp = Math.max(0, Math.min(await this.getMaxResource(characterId), character.currentMp));
    return this.setVitals(characterId, { currentHp, currentMp });
  }

  /** Guarda vida y/o recurso y avisa a las pantallas */
  async setVitals(characterId: string, vitals: { currentHp?: number; currentMp?: number }) {
    const { currentHp, currentMp } = vitals;
    if (currentHp !== undefined && currentHp <= 0) await clearStatusEffects(this.prisma, { characterId });
    const character = await this.prisma.character.update({
      where: { id: characterId },
      data: { currentMp, ...(currentHp === undefined ? {} : { currentHp, isAlive: currentHp > 0 }) },
    });
    await this.announceVitals(character);
    return character;
  }

  private announceVitals({ id, currentHp, currentMp, isAlive }: Character) {
    return this.eventEmitter.emitAsync('character.vitalsChanged', { characterId: id, currentHp, currentMp, isAlive });
  }

  /** Vida y recurso máximos: dependen de su clase y nivel, no solo de las estadísticas */
  maxVitals(character: Character & { inventory: InventoryItem[] }): { hp: number; mp: number } {
    const klass = this.content.findById('classes', character.classId);
    const { str, dex, con, int, wis, cha, spd } = character;
    const { stats } = resolveEquippedEffects({ str, dex, con, int, wis, cha, spd }, character.inventory, this.content);
    const resourceStatMod = abilityModifier(stats[klass.resourceStat as keyof CoreStats] ?? 10);
    return {
      hp: maxHp(klass.baseHp, klass.hpPerLevel, character.level, abilityModifier(stats.con)),
      mp: maxResource(klass.resourceBaseAtLevel1, klass.resourcePerLevel, character.level, resourceStatMod),
    };
  }

  /** Lo que suma cada atributo a una tirada, con el equipo puesto */
  modifiers(character: Character & { inventory: InventoryItem[] }): CoreStats {
    const { str, dex, con, int, wis, cha, spd } = character;
    const { stats } = resolveEquippedEffects({ str, dex, con, int, wis, cha, spd }, character.inventory, this.content);
    return Object.fromEntries(Object.entries(stats).map(([stat, value]) => [stat, abilityModifier(value)])) as unknown as CoreStats;
  }

  async getMaxHp(characterId: string): Promise<number> {
    return this.maxVitals(await this.findById(characterId)).hp;
  }

  /** Recurso máximo (Maná/Furia/etc.) de un personaje */
  async getMaxResource(characterId: string): Promise<number> {
    return this.maxVitals(await this.findById(characterId)).mp;
  }

  /**
   * Reservado al DM: subir o bajar vida de un personaje SIN necesidad de que
   * esté en combate (ej. daño narrativo, curación de descanso). `delta`
   * negativo daña, positivo cura; se acota entre 0 y la vida máxima real
   * (incluyendo bonificadores de equipo, si algún día CON se ve afectada).
   * `applied` es lo que ha cambiado de verdad.
   */
  async dmAdjustHp(characterId: string, delta: number) {
    const max = await this.getMaxHp(characterId);
    const character = await this.findById(characterId);
    const updated = await this.setVitals(characterId, { currentHp: Math.max(0, Math.min(max, character.currentHp + delta)) });
    return { character: updated, applied: updated.currentHp - character.currentHp };
  }

  /** Descanso del grupo: lo que se recupera está en `rest.rules.ts` */
  async rest(characterId: string, type: RestType) {
    const character = await this.findById(characterId);
    const { hp, mp } = restedVitals(type, { hp: character.currentHp, mp: character.currentMp }, this.maxVitals(character));
    return this.setVitals(characterId, { currentHp: hp, currentMp: mp });
  }

  /** Vuelve en sí con al menos esa parte de la vida y del recurso; nunca pierde lo que tuviera */
  async recover(characterId: string, share: number) {
    const character = await this.findById(characterId);
    const { hp, mp } = this.maxVitals(character);
    return this.setVitals(characterId, { currentHp: recovered(character.currentHp, hp, share), currentMp: recovered(character.currentMp, mp, share) });
  }

  /** Reservado al DM: devolver o quitar recurso (maná, furia...), ej. tras un descanso */
  async dmAdjustMp(characterId: string, delta: number) {
    const max = await this.getMaxResource(characterId);
    const character = await this.findById(characterId);
    return this.setVitals(characterId, { currentMp: Math.max(0, Math.min(max, character.currentMp + delta)) });
  }

  /** Reservado al DM: sumar o restar oro (ej. recompensa narrativa) */
  async dmAdjustGold(characterId: string, delta: number) {
    const updated = await this.prisma.$transaction(async (tx) => {
      await lockCharacters(tx, characterId); // puede estar comprando a la vez
      const character = await tx.character.findUnique({ where: { id: characterId }, select: { gold: true } });
      if (!character) throw new NotFoundException('Personaje no encontrado.');
      return tx.character.update({ where: { id: characterId }, data: { gold: Math.min(MAX_TOTAL, Math.max(0, character.gold + delta)) } });
    });

    // Emitir evento para sincronizar con el jugador
    this.eventEmitter.emit('character.resourceUpdated', {
      characterId,
      type: 'gold',
      value: updated.gold,
      delta,
    });

    return updated;
  }

  /**
   * Suma o resta experiencia: recompensa del DM, misión completada o victoria
   * en combate. Es el ÚNICO sitio que cambia el nivel, para que cualquier XP
   * dé los mismos puntos de atributo y de habilidad.
   */
  async dmAdjustXp(characterId: string, delta: number) {
    const grant = await this.prisma.$transaction((tx) => this.grantXp(tx, characterId, delta));
    await this.announceXp(grant);
    return grant.character;
  }

  /**
   * La parte de `dmAdjustXp` que escribe, para meterla en la misma transacción
   * que lo que da la experiencia (cerrar el combate, completar la misión): o
   * queda todo hecho o nada. Después hay que llamar a `announceXp`.
   */
  async grantXp(tx: Prisma.TransactionClient, characterId: string, delta: number): Promise<XpGrant> {
    const before = await tx.character.findUnique({ where: { id: characterId }, include: { inventory: true } });
    if (!before) throw new NotFoundException('Personaje no encontrado.');
    const progress = xpProgress(before, Math.min(delta, MAX_TOTAL - before.experience));

    // Al bajar de nivel se deshace lo que se decidió con los niveles perdidos; al volver a subir, se decide otra vez
    const lost = progress.levelsGained < 0 ? { characterId, level: { gt: progress.level } } : null;
    const undone = lost ? await tx.pointSpend.findMany({ where: lost }) : [];
    if (lost) await tx.pointSpend.deleteMany({ where: lost });
    const targets = (kind: PointKind) => undone.filter((s) => s.kind === kind).map((s) => s.target);
    await this.undoSkillRanks(tx, characterId, targets('SKILL'));
    const stats = this.withoutPoints(before, targets('ATTRIBUTE'));

    const max = this.maxVitals({ ...before, ...stats, level: progress.level });
    // Al subir se gana la vida y el recurso del nivel nuevo, sin curar: una misión no debe valer por un descanso largo
    const old = this.maxVitals(before);
    const gained = progress.levelsGained > 0 ? { hp: before.currentHp > 0 ? max.hp - old.hp : 0, mp: max.mp - old.mp } : { hp: 0, mp: 0 };
    const character = await tx.character.update({
      where: { id: characterId },
      data: {
        experience: progress.experience,
        level: progress.level,
        ...stats,
        unspentStatPoints: { increment: progress.statPointsGained + targets('ATTRIBUTE').length },
        skillPoints: { increment: progress.skillPointsGained + targets('SKILL').length },
        currentHp: Math.max(0, Math.min(max.hp, before.currentHp + gained.hp)),
        currentMp: Math.max(0, Math.min(max.mp, before.currentMp + gained.mp)),
      },
    });
    return { character, delta, progress };
  }

  /** Avisa a las pantallas de una experiencia ya entregada */
  async announceXp({ character, delta, progress }: XpGrant) {
    await this.announceVitals(character);
    this.eventEmitter.emit('character.resourceUpdated', {
      characterId: character.id,
      type: 'xp',
      value: progress.experience,
      delta,
      levelUp: progress.levelsGained > 0,
      newLevel: progress.level,
    });
  }

  /**
   * El propio jugador reparte un punto de atributo pendiente (o el máster, para
   * corregir). Si con ello sube su vida o su recurso máximos, gana esa misma
   * diferencia: quien estaba lleno sigue lleno.
   */
  async allocateStatPoint(characterId: string, stat: keyof CoreStats, amount: number) {
    if (amount <= 0) throw new BadRequestException('La cantidad a repartir debe ser positiva.');
    await this.access.assertNotInCombat(characterId, 'No puedes repartir atributos en pleno combate: espera a que acabe.'); // subir Constitución curaría
    const character = await this.findById(characterId);
    if (character.unspentStatPoints < amount) {
      throw new BadRequestException('No tienes suficientes puntos de atributo pendientes.');
    }
    const before = this.maxVitals(character);
    const after = this.maxVitals({ ...character, [stat]: character[stat] + amount });
    const levels = levelsOfNextPoints('ATTRIBUTE', await this.spentLevels(characterId, 'ATTRIBUTE'), character.level, amount);
    const [updated] = await this.prisma.$transaction([
      this.prisma.character.update({
        where: { id: characterId },
        data: {
          [stat]: { increment: amount },
          unspentStatPoints: { decrement: amount },
          currentHp: { increment: character.currentHp > 0 ? after.hp - before.hp : 0 }, // no levanta a un caído
          currentMp: { increment: after.mp - before.mp },
        },
      }),
      this.prisma.pointSpend.createMany({ data: levels.map((level) => ({ characterId, kind: 'ATTRIBUTE' as const, target: stat, level })) }),
    ]);
    await this.announceVitals(updated);
    return updated;
  }

  /**
   * El jugador recupera todos los puntos gastados para repartirlos de nuevo.
   * Se pide estar al máximo porque, al volver a subir Constitución, se gana la
   * vida que da: si no, reiniciar sería curarse sin descansar.
   */
  async resetPoints(characterId: string) {
    await this.access.assertNotInCombat(characterId, 'No puedes reiniciar tus puntos en pleno combate: espera a que acabe.');
    const character = await this.findById(characterId);
    const before = this.maxVitals(character);
    if (character.currentHp < before.hp || character.currentMp < before.mp) {
      throw new BadRequestException('Para reiniciar los puntos necesitas la vida y el recurso al máximo. Descansad antes.');
    }
    const spends = await this.prisma.pointSpend.findMany({ where: { characterId } });
    if (spends.length === 0) throw new BadRequestException('Todavía no has gastado ningún punto.');

    const targets = (kind: PointKind) => spends.filter((s) => s.kind === kind).map((s) => s.target);
    const [attributes, skills] = [targets('ATTRIBUTE'), targets('SKILL')];
    const stats = this.withoutPoints(character, attributes);
    const max = this.maxVitals({ ...character, ...stats });
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.pointSpend.deleteMany({ where: { characterId } });
      await this.undoSkillRanks(tx, characterId, skills);
      return tx.character.update({
        where: { id: characterId },
        data: {
          ...stats,
          unspentStatPoints: { increment: attributes.length },
          skillPoints: { increment: skills.length },
          currentHp: max.hp,
          currentMp: max.mp,
        },
      });
    });
    await this.announceVitals(updated);
    return { message: `Recuperas ${attributes.length} puntos de atributo y ${skills.length} de habilidad.` };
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

    for (const tier of [STARTING_TIER, ...SKILL_CHOICE_TIERS]) {
      const optionIds = this.skillsOfTier(klass, tier);
      if (optionIds.length === 0) continue;

      tiers.push({
        tier,
        options: optionIds.map((id) => {
          const skill = this.content.findById('skills', id);
          const currentRank = learnedSkillsMap.get(id) || 0;
          const requiredLevel = skillRequiredLevel(klass, id);
          const nextRank = currentRank + 1;
          const isMaxed = skill.maxRank && currentRank >= skill.maxRank;
          // Una habilidad única (`upgradeable: false`) se puede aprender, pero no mejorar
          const canUpgrade = !isMaxed && (currentRank === 0 || skill.upgradeable !== false);

          return {
            ...skill,
            currentRank,
            nextRank,
            isMaxed,
            canUpgrade,
            // Lo que ya se sabe se puede mejorar desde cualquiera de sus tramos, salvo que se haya bajado de nivel
            unlocked: character.level >= (currentRank > 0 ? requiredLevel : tier),
            requiredLevel,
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
      skillPoints: Math.max(0, character.skillPoints),
      maxSkillPoints: Math.floor(character.level / 2), // 1 punto cada 2 niveles
      tiers
    };
  }

  /** Las iniciales que además están en un tramo del árbol se mejoran desde allí, para no salir dos veces */
  private skillsOfTier(klass: any, tier: number): string[] {
    const inTree = klass.skillTiers ?? {};
    if (tier !== STARTING_TIER) return inTree[String(tier)] ?? [];
    return (klass.startingSkills ?? []).filter((id: string) => !Object.values(inTree).flat().includes(id));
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
   *
   * `fromRank` es el rango que veía al pulsar (0 = sin aprender): si ya ha
   * cambiado, es una petición repetida y no gasta otro punto.
   */
  async chooseSkill(characterId: string, tier: number, skillId: string, fromRank?: number) {
    const character = await this.findById(characterId);

    const existingSkill = character.learnedSkills.find((s) => s.skillId === skillId);
    if (fromRank !== undefined && fromRank !== (existingSkill?.rank ?? 0)) {
      throw new BadRequestException(`Esa mejora ya está hecha: la tienes en rango ${existingSkill?.rank ?? 0}. No has gastado otro punto.`);
    }

    // Verificar puntos de habilidad disponibles
    if (character.skillPoints <= 0) {
      throw new BadRequestException('No tienes puntos de habilidad disponibles. Ganas 1 punto cada 2 niveles.');
    }

    // Verificar que la habilidad pertenece al tier de la clase
    const klass = this.content.findById('classes', character.classId);
    const optionIds = this.skillsOfTier(klass, tier);
    if (!optionIds.includes(skillId)) {
      throw new BadRequestException('Esa habilidad no pertenece a este tramo de tu clase.');
    }

    // Verificar que el tier esté desbloqueado
    const requiredLevel = existingSkill ? skillRequiredLevel(klass, skillId) : tier;
    if (character.level < requiredLevel) {
      throw new BadRequestException(`Necesitas nivel ${requiredLevel} para ${existingSkill ? 'volver a usar o mejorar esa habilidad' : 'desbloquear este tramo de habilidades'}.`);
    }

    // Obtener info de la habilidad
    const skill = this.content.findById('skills', skillId);

    if (existingSkill) {
      // Verificar que la habilidad sea mejorable
      if (skill.upgradeable === false) {
        throw new BadRequestException('Esta habilidad no se puede mejorar. Ya está en su máximo nivel.');
      }

      // Verificar maxRank
      if (skill.maxRank && existingSkill.rank >= skill.maxRank) {
        throw new BadRequestException(`Esta habilidad ya está al máximo (Rango ${this.romanNumeral(skill.maxRank)})`);
      }

    }

    // El punto, su anotación y el rango, a la vez: o todo o nada
    const [level] = levelsOfNextPoints('SKILL', await this.spentLevels(characterId, 'SKILL'), character.level, 1);
    const [, learned] = await this.prisma.$transaction([
      this.prisma.character.update({ where: { id: characterId }, data: { skillPoints: { decrement: 1 } } }),
      this.prisma.characterSkill.upsert({
        where: { characterId_skillId: { characterId, skillId } },
        create: { characterId, skillId, rank: 1 },
        update: { rank: { increment: 1 } },
      }),
      this.prisma.pointSpend.create({ data: { characterId, kind: 'SKILL', target: skillId, level } }),
    ]);
    return learned;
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
    const { stats: effective, movement, isBurdened } = this.equippedEffects(character);
    const bonus: Partial<CoreStats> = {};
    for (const key of Object.keys(base) as (keyof CoreStats)[]) {
      const diff = effective[key] - base[key];
      if (diff !== 0) bonus[key] = diff;
    }
    const klass = this.content.findById('classes', character.classId);
    const maxHitPoints = maxHp(klass.baseHp, klass.hpPerLevel, character.level, abilityModifier(effective.con));
    const resourceStatMod = abilityModifier(effective[klass.resourceStat as keyof CoreStats] ?? 10);
    const maxResourcePoints = maxResource(klass.resourceBaseAtLevel1, klass.resourcePerLevel, character.level, resourceStatMod);
    return { base, bonus, effective, maxHp: maxHitPoints, maxMp: maxResourcePoints, critChance: critChance(effective), movement, isBurdened };
  }

  /** Bonificadores de defensa/arma actualmente equipados (para el motor de combate) */
  equippedEffects({ str, dex, con, int, wis, cha, spd, inventory, classId }: Character & { inventory: InventoryItem[] }) {
    const effects = resolveEquippedEffects({ str, dex, con, int, wis, cha, spd }, inventory, this.content);
    const klass = this.content.findById('classes', classId);
    const isBurdened = effects.isHeavy && !klass.heavyArmor;
    const extraMovement = (klass.movementBonus ?? 0) - (isBurdened ? BURDEN.movement : 0);
    return { ...effects, isBurdened, extraMovement, movement: movementFor(effects.stats.spd, extraMovement) };
  }

  /** Entrega oro y objetos dentro de una transacción ajena. Quien la abre bloquea antes a los personajes y avisa después */
  async grantSpoils(tx: Prisma.TransactionClient, characterId: string, { gold, items }: Spoils) {
    if (gold > 0) {
      const { gold: before } = await tx.character.findUniqueOrThrow({ where: { id: characterId }, select: { gold: true } });
      await tx.character.update({ where: { id: characterId }, data: { gold: Math.min(MAX_TOTAL, before + gold) } });
    }
    for (const { itemId, quantity } of items) {
      await addItem(tx, characterId, { itemId, definition: null }, quantity, !!this.content.findById('items', itemId).equipable);
    }
  }

  /** El máster da un objeto: uno del catálogo o, si lleva `name`, uno que se inventa (`inventItem`) */
  async grantItem(characterId: string, dto: GrantItemDto) {
    const base = dto.itemId ? this.content.findById('items', dto.itemId) : null;
    const invented = dto.name === undefined ? null : inventItem({ ...dto, name: requireText(dto.name, 'El nombre', 60), description: dto.description?.trim() }, base);
    const item = invented ?? base;
    if (!item) throw new BadRequestException('Elige un objeto del catálogo o ponle nombre a uno nuevo.');
    const stored = invented ? { itemId: null, definition: invented as unknown as Prisma.JsonObject } : { itemId: dto.itemId!, definition: null };
    await this.prisma.$transaction(async (tx) => {
      await lockCharacters(tx, characterId);
      await addItem(tx, characterId, stored, dto.quantity ?? 1, !!item.equipable);
    });

    // Emitir evento para sincronizar con el jugador
    this.eventEmitter.emit('character.itemGranted', {
      characterId,
      itemId: stored.itemId,
      itemName: item.name,
      quantity: dto.quantity ?? 1,
    });

    return { success: true };
  }

  /**
   * Equipa un objeto en una ranura en la que quepa, o lo quita si `slot` es
   * null. Desequipa lo que hubiera en esa ranura; un arma a dos manos vacía
   * además la otra mano.
   */
  async equipItem(characterId: string, inventoryItemId: string, slot: string | null) {
    const { name, inventory, currentHp, currentMp } = await this.findById(characterId);
    const item = inventory.find((i) => i.id === inventoryItemId);
    if (!item) throw new NotFoundException('Objeto no encontrado en el inventario de este personaje.');

    const definition = resolveItemDefinition(item, this.content);
    if (!definition.equipable) throw new BadRequestException(`"${definition.name}" no se puede equipar.`);

    const displaced: string[] = [];
    if (slot !== null) {
      if (!fitsSlot(definition, slot)) throw new BadRequestException(`"${definition.name}" no se puede equipar ahí.`);

      const others = inventory.filter((i) => i.id !== item.id);
      const mainHand = others.find((i) => i.equippedSlot === 'mainHand');
      if (slot === 'offHand' && mainHand && resolveItemDefinition(mainHand, this.content).equipable?.handedness === 'two') {
        throw new BadRequestException('No puedes equipar nada en la otra mano mientras llevas un arma a dos manos.');
      }

      const freed = [slot];
      if (slot === 'mainHand' && definition.equipable.handedness === 'two') freed.push('offHand');
      displaced.push(...others.filter((i) => i.equippedSlot && freed.includes(i.equippedSlot)).map((i) => i.id));
    }

    const fight = await this.spendSecondaryAction(characterId);
    const before = { hp: await this.getMaxHp(characterId), mp: await this.getMaxResource(characterId) };
    const [, updated] = await this.prisma.$transaction([
      this.prisma.inventoryItem.updateMany({ where: { id: { in: displaced } }, data: { equippedSlot: null } }),
      this.prisma.inventoryItem.update({ where: { id: item.id }, data: { equippedSlot: slot } }),
    ]);

    // Quien estaba al máximo lo sigue estando: quitarse algo y volver a ponérselo no cuesta vida ni recurso
    const wasFull = { hp: currentHp >= before.hp, mp: currentMp >= before.mp };
    const max = { hp: await this.getMaxHp(characterId), mp: await this.getMaxResource(characterId) };
    await this.setVitals(characterId, {
      currentHp: wasFull.hp ? max.hp : Math.min(max.hp, currentHp),
      currentMp: wasFull.mp ? max.mp : Math.min(max.mp, currentMp),
    });
    if (fight) {
      const message = `${name} ${slot === null ? 'se quita' : 'se equipa'} ${definition.name}.`;
      await this.eventEmitter.emitAsync('combat.itemUsed', { ...fight, message, combatEnded: null });
    }
    return updated;
  }

  /** En combate, cambiarse de equipo es la acción secundaria del turno propio. Fuera de él no cuesta nada (null) */
  private async spendSecondaryAction(characterId: string): Promise<{ combatId: string; campaignId: string } | null> {
    const combat = await this.prisma.combat.findFirst({
      where: { status: 'ACTIVE', participants: { some: { characterId } } },
      include: { participants: { orderBy: { id: 'asc' } } },
    });
    if (!combat) return null;

    const current = sortByInitiative(combat.participants)[combat.turnIndex];
    if (current?.characterId !== characterId) throw new BadRequestException('En combate solo puedes cambiar de equipo en tu turno.');
    if (current.usedSecondaryAction) throw new BadRequestException('Ya has usado tu acción secundaria este turno.');
    await this.prisma.combatParticipant.update({ where: { id: current.id }, data: { usedSecondaryAction: true } });
    return { combatId: combat.id, campaignId: combat.campaignId };
  }
}

import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { CharactersService } from '../characters/characters.service';
import { MainStatKey, statAbbr } from '../combat/combat.formulas';
import { receivedBy, sceneIdsOf } from '../campaigns/scenes';
import { requireText } from '../common/validators/text';
import { ContentService } from '../content/content.service';
import { CHECK_STATS, MAX_DIFFICULTY, MAX_OPPONENT_BONUS, MIN_OPPONENT_BONUS, diceText, rollCheck, rollOpponent } from './check.rules';
import { Edge, Proficiency, edgeOn } from './proficiency.rules';

const LABEL_LENGTH = 100;
const NAME_LENGTH = 60;
const RECENT = 5;
const contest = (against: Parameters<typeof rollOpponent>[0]) => {
  const { opponent, difficulty } = rollOpponent(against);
  return { opponent: { ...opponent }, difficulty };
};
const withRolls = { rolls: { orderBy: { createdAt: 'asc' as const } } };

/** Lo que llega por el socket, sin comprobar */
export interface CheckRequest {
  label?: unknown;
  /** La pericia trae su atributo; sin ella, solo `stat` */
  proficiencyId?: unknown;
  stat?: unknown;
  /** A quién le da el máster ventaja o desventaja: { characterId: "advantage" | "disadvantage" } */
  edges?: unknown;
  difficulty?: unknown;
  /** En vez de la dificultad, quien tira en contra: { name, proficiencyId?, bonus, edge? } */
  opponent?: unknown;
  hidden?: unknown;
  /** Solo la ven quienes tiran y el máster */
  secret?: unknown;
  characterIds?: unknown;
}

@Injectable()
export class CheckService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly characters: CharactersService,
    private readonly content: ContentService,
  ) {}

  async request(campaignId: string, dto: CheckRequest) {
    const label = requireText(dto.label, 'Para qué es la tirada', LABEL_LENGTH);
    const proficiency: Proficiency | null = dto.proficiencyId ? this.content.findById('proficiencies', String(dto.proficiencyId)) : null;
    const stat = proficiency?.stat ?? (dto.stat as MainStatKey);
    if (!CHECK_STATS.includes(stat)) throw new BadRequestException('Ese atributo no existe.');
    const against = dto.opponent ? this.opponentOf(dto.opponent) : null;
    const difficulty = dto.difficulty as number;
    if (!against && (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > MAX_DIFFICULTY)) throw new BadRequestException(`La dificultad va de 1 a ${MAX_DIFFICULTY}.`);

    const wanted = Array.isArray(dto.characterIds) ? [...new Set(dto.characterIds.map(String))] : [];
    if (wanted.length === 0) throw new BadRequestException('Elige quién tira.');
    const members = await this.prisma.campaignMember.findMany({ where: { campaignId, kicked: false }, select: { userId: true, scene: true, characterId: true } });
    const rollers = members.filter((m) => m.characterId && wanted.includes(m.characterId)).map((m) => m.userId);
    if (rollers.length !== wanted.length) throw new BadRequestException('Alguno de esos personajes ya no está en la campaña.');

    const given = (dto.edges && typeof dto.edges === 'object' ? dto.edges : {}) as Record<string, unknown>;
    const edges = Object.fromEntries(wanted.filter((id) => given[id] === 'advantage' || given[id] === 'disadvantage').map((id) => [id, given[id] as Edge]));

    return this.prisma.abilityCheck.create({
      data: { campaignId, label, stat, proficiencyId: proficiency?.id ?? null, edges, ...(against ? contest(against) : { difficulty }), hidden: dto.hidden === true, characterIds: wanted, recipientIds: dto.secret === true ? rollers : sceneIdsOf(members, rollers) },
      include: withRolls,
    });
  }

  /** El modificador lo pone el máster: ni los NPC ni los enemigos tienen atributos */
  private opponentOf(dto: unknown) {
    const { name, proficiencyId, bonus, edge } = dto as Record<string, unknown>;
    if (!Number.isInteger(bonus) || (bonus as number) < MIN_OPPONENT_BONUS || (bonus as number) > MAX_OPPONENT_BONUS) {
      throw new BadRequestException(`Lo que suma quien tira en contra va de ${MIN_OPPONENT_BONUS} a ${MAX_OPPONENT_BONUS}.`);
    }
    return {
      name: requireText(name, 'Quién tira en contra', NAME_LENGTH),
      proficiencyId: proficiencyId ? this.content.findById('proficiencies', String(proficiencyId)).id as string : null,
      edge: edge === 'advantage' || edge === 'disadvantage' ? edge as Edge : null,
      modifier: bonus as number,
    };
  }

  /** Tira el personaje con el que el usuario juega en esa campaña. Queda también entre las tiradas de dados */
  async roll(campaignId: string, userId: string, checkId: unknown) {
    const check = await this.find(campaignId, checkId);
    if (!check.isOpen) throw new BadRequestException('El máster ya ha cerrado esa tirada.');
    const member = await this.prisma.campaignMember.findFirst({ where: { campaignId, userId, kicked: false }, include: { character: { select: { id: true, name: true, level: true, backgroundId: true, traitIds: true, learnedProficiencies: true } } } });
    const character = member?.character;
    if (!character || !check.characterIds.includes(character.id)) throw new BadRequestException('Esa tirada no es para ti.');
    if (check.rolls.some((r) => r.characterId === character.id)) throw new BadRequestException('Ya has hecho esa tirada.');

    const stat = check.stat as MainStatKey;
    const { edge, reason } = edgeOn(this.characters.edgeSources(character), check.proficiencyId, (check.edges as Record<string, Edge> | null)?.[character.id]);
    const outcome = rollCheck(await this.characters.getEffectiveStats(character.id), stat, check.difficulty, edge);
    const { die, modifier, success } = outcome;
    const rolled = new Set([...check.rolls.map((r) => r.characterId), character.id]);
    const sign = modifier < 0 ? '−' : '+';
    const [, updated, diceRoll] = await this.prisma.$transaction([
      this.prisma.checkRoll.create({ data: { checkId: check.id, characterId: character.id, characterName: character.name, reason, ...outcome } }),
      this.prisma.abilityCheck.update({ where: { id: check.id }, data: { isOpen: check.characterIds.some((id) => !rolled.has(id)) }, include: withRolls }),
      this.prisma.diceRoll.create({
        data: {
          campaignId, userId, rolledBy: character.name, sides: 20, result: die + modifier, visibility: 'all', recipientIds: check.recipientIds,
          expression: `${check.label}, ${success ? 'superada' : 'fallada'}: ${diceText(outcome)} ${sign} ${Math.abs(modifier)} ${statAbbr(stat)}`,
        },
      }),
    ]);
    return { check: updated, diceRoll };
  }

  async close(campaignId: string, checkId: unknown) {
    const { id } = await this.find(campaignId, checkId);
    return this.prisma.abilityCheck.update({ where: { id }, data: { isOpen: false }, include: withRolls });
  }

  /** Quien se ha ido ya no va a tirar: deja de esperársele y, si solo faltaba él, la tirada se cierra. Devuelve las que cambian */
  async releaseAbsent(campaignId: string) {
    const members = await this.prisma.campaignMember.findMany({ where: { campaignId, kicked: false }, select: { characterId: true } });
    const open = await this.prisma.abilityCheck.findMany({ where: { campaignId, isOpen: true }, include: withRolls });
    const changed: Awaited<ReturnType<CheckService['close']>>[] = [];
    for (const { id, characterIds, rolls } of open) {
      const hasRolled = (characterId: string) => rolls.some((r) => r.characterId === characterId);
      const left = characterIds.filter((c) => hasRolled(c) || members.some((m) => m.characterId === c));
      if (left.length === characterIds.length) continue;
      changed.push(await this.prisma.abilityCheck.update({ where: { id }, data: { characterIds: left, isOpen: !left.every(hasRolled) }, include: withRolls }));
    }
    return changed;
  }

  /** Al entrar: a un jugador, las que siguen abiertas y le llegaron; al máster (sin `playerId`), todas y también las últimas */
  async recent(campaignId: string, playerId?: string) {
    const open = await this.prisma.abilityCheck.findMany({ where: { campaignId, isOpen: true, ...(playerId ? receivedBy(playerId) : {}) }, orderBy: { createdAt: 'desc' }, take: 20, include: withRolls });
    const closed = playerId ? [] : await this.prisma.abilityCheck.findMany({ where: { campaignId, isOpen: false }, orderBy: { createdAt: 'desc' }, take: RECENT, include: withRolls });
    return [...closed, ...open].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  private async find(campaignId: string, checkId: unknown) {
    const check = await this.prisma.abilityCheck.findFirst({ where: { id: String(checkId), campaignId }, include: withRolls });
    if (!check) throw new NotFoundException('Esa tirada ya no existe.');
    return check;
  }
}

import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CharactersService } from '../characters/characters.service';
import { MainStatKey, statAbbr } from '../combat/combat.formulas';
import { requireText } from '../common/validators/text';
import { CHECK_STATS, MAX_DIFFICULTY, rollCheck } from './check.rules';

const LABEL_LENGTH = 100;
const RECENT = 5;
const withRolls = { rolls: { orderBy: { createdAt: 'asc' as const } } };

/** Lo que llega por el socket, sin comprobar */
export interface CheckRequest {
  label?: unknown;
  stat?: unknown;
  difficulty?: unknown;
  hidden?: unknown;
  characterIds?: unknown;
}

@Injectable()
export class CheckService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly characters: CharactersService,
  ) {}

  async request(campaignId: string, dto: CheckRequest) {
    const label = requireText(dto.label, 'Para qué es la tirada', LABEL_LENGTH);
    if (!CHECK_STATS.includes(dto.stat as MainStatKey)) throw new BadRequestException('Ese atributo no existe.');
    const difficulty = dto.difficulty as number;
    if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > MAX_DIFFICULTY) throw new BadRequestException(`La dificultad va de 1 a ${MAX_DIFFICULTY}.`);

    const wanted = Array.isArray(dto.characterIds) ? [...new Set(dto.characterIds.map(String))] : [];
    if (wanted.length === 0) throw new BadRequestException('Elige quién tira.');
    const playing = await this.prisma.campaignMember.count({ where: { campaignId, kicked: false, characterId: { in: wanted } } });
    if (playing !== wanted.length) throw new BadRequestException('Alguno de esos personajes ya no está en la campaña.');

    return this.prisma.abilityCheck.create({
      data: { campaignId, label, stat: dto.stat as string, difficulty, hidden: dto.hidden === true, characterIds: wanted },
      include: withRolls,
    });
  }

  /** Tira el personaje con el que el usuario juega en esa campaña. Queda también entre las tiradas de dados */
  async roll(campaignId: string, userId: string, checkId: unknown) {
    const check = await this.find(campaignId, checkId);
    if (!check.isOpen) throw new BadRequestException('El máster ya ha cerrado esa tirada.');
    const member = await this.prisma.campaignMember.findFirst({ where: { campaignId, userId, kicked: false }, include: { character: { select: { id: true, name: true } } } });
    const character = member?.character;
    if (!character || !check.characterIds.includes(character.id)) throw new BadRequestException('Esa tirada no es para ti.');
    if (check.rolls.some((r) => r.characterId === character.id)) throw new BadRequestException('Ya has hecho esa tirada.');

    const stat = check.stat as MainStatKey;
    const { die, modifier, success } = rollCheck(await this.characters.getEffectiveStats(character.id), stat, check.difficulty);
    const rolled = new Set([...check.rolls.map((r) => r.characterId), character.id]);
    const sign = modifier < 0 ? '−' : '+';
    const [, updated, diceRoll] = await this.prisma.$transaction([
      this.prisma.checkRoll.create({ data: { checkId: check.id, characterId: character.id, characterName: character.name, die, modifier, success } }),
      this.prisma.abilityCheck.update({ where: { id: check.id }, data: { isOpen: check.characterIds.some((id) => !rolled.has(id)) }, include: withRolls }),
      this.prisma.diceRoll.create({
        data: {
          campaignId, userId, rolledBy: character.name, sides: 20, result: die + modifier, visibility: 'all',
          expression: `${check.label}, ${success ? 'superada' : 'fallada'}: ${die} ${sign} ${Math.abs(modifier)} ${statAbbr(stat)}`,
        },
      }),
    ]);
    return { check: updated, diceRoll };
  }

  async close(campaignId: string, checkId: unknown) {
    const { id } = await this.find(campaignId, checkId);
    return this.prisma.abilityCheck.update({ where: { id }, data: { isOpen: false }, include: withRolls });
  }

  /** Al entrar: a los jugadores, las que siguen abiertas; al máster, también las últimas */
  async recent(campaignId: string, isMaster: boolean) {
    const open = await this.prisma.abilityCheck.findMany({ where: { campaignId, isOpen: true }, orderBy: { createdAt: 'desc' }, take: 20, include: withRolls });
    const closed = isMaster ? await this.prisma.abilityCheck.findMany({ where: { campaignId, isOpen: false }, orderBy: { createdAt: 'desc' }, take: RECENT, include: withRolls }) : [];
    return [...closed, ...open].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  private async find(campaignId: string, checkId: unknown) {
    const check = await this.prisma.abilityCheck.findFirst({ where: { id: String(checkId), campaignId }, include: withRolls });
    if (!check) throw new NotFoundException('Esa tirada ya no existe.');
    return check;
  }
}

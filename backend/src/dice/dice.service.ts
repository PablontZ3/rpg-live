import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { companionIds, receivedBy } from '../campaigns/scenes';
import { rollDie } from '../combat/combat.formulas';
import { describeDice, parseDice } from './dice.rules';

export type DiceVisibility = 'all' | 'master_only' | 'player_only';


export interface DiceRollResult {
  expression: string; // ej. "d20" o "3d8+2 (4 + 7 + 1)"
  sides: number;
  result: number;
  visibility: DiceVisibility;
}

/** Lo que se guarda y se envía de una tirada */
export interface RollRequest {
  campaignId: string;
  userId: string;
  rolledBy: string;
  command: string;
  visibility: DiceVisibility;
  /** Con `player_only`, el jugador que también la ve */
  target?: { userId: string; name: string };
}

const HISTORY_SIZE = 50;

@Injectable()
export class DiceService {
  constructor(private readonly prisma: PrismaService) {}

  async rollInCampaign({ campaignId, userId, rolledBy, command, visibility, target }: RollRequest) {
    const { expression, sides, result } = this.roll(command, visibility);
    // Con el grupo separado, la de un jugador solo la ven los de su escena
    const members = visibility === 'all' ? await this.prisma.campaignMember.findMany({ where: { campaignId, kicked: false }, select: { userId: true, scene: true } }) : [];
    return this.prisma.diceRoll.create({
      data: { campaignId, userId, rolledBy, expression, sides, result, visibility, targetUserId: target?.userId, targetName: target?.name, recipientIds: companionIds(members, userId) },
    });
  }

  /** Últimas tiradas, de la más antigua a la más nueva. Cada uno recupera las mismas que vio en su momento */
  async history(campaignId: string, userId: string, isMaster: boolean) {
    const rolls = await this.prisma.diceRoll.findMany({
      where: {
        campaignId,
        ...(isMaster ? {} : { OR: [{ visibility: 'all', ...receivedBy(userId) }, { visibility: 'player_only', userId }, { visibility: 'player_only', targetUserId: userId }] }),
      },
      orderBy: { createdAt: 'desc' },
      take: HISTORY_SIZE,
    });
    return rolls.reverse();
  }

  /** Resuelve un comando de dados: "/d20", "/3d8+2" */
  roll(command: string, visibility: DiceVisibility = 'all'): DiceRollResult {
    const dice = parseDice(command);
    if ('error' in dice) throw new BadRequestException(dice.error);
    const rolls = Array.from({ length: dice.count }, () => rollDie(dice.sides));
    return {
      expression: describeDice(dice, rolls),
      sides: dice.sides,
      result: rolls.reduce((sum, roll) => sum + roll, dice.modifier),
      visibility,
    };
  }
}

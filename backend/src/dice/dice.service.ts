import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { rollDie } from '../combat/combat.formulas';

export type DiceVisibility = 'all' | 'master_only' | 'player_only';

// Solo dados simples (dX): sin cantidad ("2d6") ni modificador ("+2"). Si
// hace falta sumar algo, se hace sobre el resultado en la propia narración —
// mantenemos el comando de dados como un gesto simple: "tira un dX".
export const SUPPORTED_DICE = [2, 3, 4, 6, 8, 10, 12, 20, 100] as const;

export interface DiceRollResult {
  expression: string; // ej. "d20"
  sides: number;
  result: number;
  visibility: DiceVisibility;
}

const DICE_PATTERN = /^\/?d(\d+)$/i;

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
    return this.prisma.diceRoll.create({
      data: { campaignId, userId, rolledBy, expression, sides, result, visibility, targetUserId: target?.userId, targetName: target?.name },
    });
  }

  /** Últimas tiradas, de la más antigua a la más nueva. Cada uno recupera las mismas que vio en su momento */
  async history(campaignId: string, userId: string, isMaster: boolean) {
    const rolls = await this.prisma.diceRoll.findMany({
      where: {
        campaignId,
        ...(isMaster ? {} : { OR: [{ visibility: 'all' }, { visibility: 'player_only', userId }, { visibility: 'player_only', targetUserId: userId }] }),
      },
      orderBy: { createdAt: 'desc' },
      take: HISTORY_SIZE,
    });
    return rolls.reverse();
  }

  /** Parsea y resuelve un comando de dados simple tipo "/d20" */
  roll(command: string, visibility: DiceVisibility = 'all'): DiceRollResult {
    const trimmed = command.trim();
    const match = DICE_PATTERN.exec(trimmed);
    if (!match) {
      throw new BadRequestException(
        `Comando de dados inválido: "${command}". Usa un solo dado, ej. /d20, /d6, /d100 (sin cantidad ni modificador).`,
      );
    }

    const sides = parseInt(match[1], 10);
    if (!SUPPORTED_DICE.includes(sides as any)) {
      throw new BadRequestException(`Tipo de dado no soportado: d${sides}. Disponibles: ${SUPPORTED_DICE.map((s) => 'd' + s).join(', ')}`);
    }

    return {
      expression: `d${sides}`,
      sides,
      result: rollDie(sides),
      visibility,
    };
  }
}

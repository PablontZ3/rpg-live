import { Injectable, BadRequestException } from '@nestjs/common';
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

@Injectable()
export class DiceService {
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

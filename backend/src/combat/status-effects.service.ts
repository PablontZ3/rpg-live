import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { CharactersService } from '../characters/characters.service';

export interface StatusEffectTick {
  targetName?: string; // lo rellena CombatTurnService, que conoce al combatiente
  effectName: string;
  type: string;
  value?: number;
  hpBefore: number;
  hpAfter: number;
}

export interface ProcessTurnStartResult {
  ticks: StatusEffectTick[];
  skipTurn: boolean;
  hpAfter: number;
}

@Injectable()
export class StatusEffectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly characters: CharactersService,
  ) {}

  /**
   * Procesa los estados alterados al inicio del turno de un participante:
   * - Aplica efectos numéricos (daño por turno)
   * - Detecta efectos de control (aturdido, congelado)
   * - Descuenta duración y elimina efectos expirados
   */
  async processTurnStart(characterId?: string, enemyInstanceId?: string): Promise<ProcessTurnStartResult> {
    if (!characterId && !enemyInstanceId) {
      return { ticks: [], skipTurn: false, hpAfter: 0 };
    }

    const activeEffects = await this.prisma.statusEffectInstance.findMany({
      where: {
        ...(characterId ? { characterId } : { enemyInstanceId }),
        remainingTurns: { gt: 0 },
      },
    });

    const ticks: StatusEffectTick[] = [];
    let skipTurn = false;
    let currentHp: number;

    if (characterId) {
      const char = await this.prisma.character.findUnique({ where: { id: characterId } });
      currentHp = char?.currentHp ?? 0;
    } else {
      const enemy = await this.prisma.enemyInstance.findUnique({ where: { id: enemyInstanceId } });
      currentHp = enemy?.currentHp ?? 0;
    }

    for (const instance of activeEffects) {
      const effectDef = this.content.findById('status_effects', instance.statusId);
      const hpBefore = currentHp;

      if (effectDef.numericEffect) {
        const { type, value } = effectDef.numericEffect;

        if (type === 'damage_per_turn' && value) {
          currentHp = Math.max(0, currentHp - value);
          if (characterId) {
            await this.prisma.character.update({
              where: { id: characterId },
              data: { currentHp, isAlive: currentHp > 0 },
            });
          } else if (enemyInstanceId) {
            await this.prisma.enemyInstance.update({
              where: { id: enemyInstanceId },
              data: { currentHp, isAlive: currentHp > 0 },
            });
          }

          ticks.push({
            effectName: effectDef.name,
            type,
            value,
            hpBefore,
            hpAfter: currentHp,
          });
        } else if (type === 'heal_per_turn' && value && characterId && currentHp > 0) {
          currentHp = Math.max(currentHp, Math.min(await this.characters.getMaxHp(characterId), currentHp + value));
          await this.prisma.character.update({ where: { id: characterId }, data: { currentHp } });
          ticks.push({ effectName: effectDef.name, type, value, hpBefore, hpAfter: currentHp });
        } else if (type === 'skip_turn' || type === 'cannot_use_main_action') {
          skipTurn = true;
          ticks.push({
            effectName: effectDef.name,
            type,
            hpBefore,
            hpAfter: currentHp,
          });
        }
      }

      await this.prisma.statusEffectInstance.update({
        where: { id: instance.id },
        data: { remainingTurns: { decrement: 1 } },
      });
    }

    await this.prisma.statusEffectInstance.deleteMany({
      where: {
        ...(characterId ? { characterId } : { enemyInstanceId }),
        remainingTurns: { lte: 0 },
      },
    });

    return { ticks, skipTurn, hpAfter: currentHp };
  }
}

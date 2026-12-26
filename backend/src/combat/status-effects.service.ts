import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { CharactersService } from '../characters/characters.service';
import { StatusOwner } from './status-effects.util';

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
   * - Descuenta duración; los que llegan a 0 siguen activos hasta que acabe
   *   este turno (ver `expire`), así una duración de N son N turnos completos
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
        } else if (type === 'heal_per_turn' && value && currentHp > 0) {
          const max = characterId ? await this.characters.getMaxHp(characterId) : await this.enemyMaxHp(enemyInstanceId!);
          currentHp = Math.max(currentHp, Math.min(max, currentHp + value));
          if (characterId) await this.prisma.character.update({ where: { id: characterId }, data: { currentHp } });
          else await this.prisma.enemyInstance.update({ where: { id: enemyInstanceId }, data: { currentHp } });
          ticks.push({ effectName: effectDef.name, type, value, hpBefore, hpAfter: currentHp });
        } else if ((type === 'skip_turn' || type === 'cannot_use_main_action') && (characterId || !effectDef.turnsAgainstAllies)) {
          // Un enemigo encantado sí actúa: ataca a los suyos (ver EnemyAiService)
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

    return { ticks, skipTurn, hpAfter: currentHp };
  }

  /** Al acabar el turno de un combatiente, elimina los estados que se le han agotado */
  async expire(owner: StatusOwner) {
    await this.prisma.statusEffectInstance.deleteMany({ where: { ...owner, remainingTurns: { lte: 0 } } });
  }

  private async enemyMaxHp(enemyInstanceId: string): Promise<number> {
    const enemy = await this.prisma.enemyInstance.findUniqueOrThrow({ where: { id: enemyInstanceId } });
    return this.content.findById('enemies', enemy.enemyId).hp;
  }
}

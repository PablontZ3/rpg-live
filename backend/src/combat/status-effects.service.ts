import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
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
  ) {}

  /**
   * Procesa los estados alterados al inicio del turno de un participante:
   * - Aplica efectos numéricos (daño y cura por turno)
   * - Detecta efectos de control (aturdido, congelado)
   * - Descuenta duración; los que llegan a 0 siguen activos hasta que acabe
   *   este turno (ver `expire`), así una duración de N son N turnos completos
   *
   * `playedByAi`: un encantado que juega la IA no pierde el turno, ataca a los suyos.
   */
  async processTurnStart(owner: StatusOwner, vitals: { hp: number; maxHp: number }, playedByAi: boolean): Promise<ProcessTurnStartResult> {
    const activeEffects = await this.prisma.statusEffectInstance.findMany({ where: { ...owner, remainingTurns: { gt: 0 } } });

    const ticks: StatusEffectTick[] = [];
    let skipTurn = false;
    let currentHp = vitals.hp;

    for (const instance of activeEffects) {
      const effectDef = this.content.findById('status_effects', instance.statusId);
      const hpBefore = currentHp;

      if (effectDef.numericEffect) {
        const { type, value } = effectDef.numericEffect;

        if (type === 'damage_per_turn' && value) {
          currentHp = Math.max(0, currentHp - value);
          ticks.push({ effectName: effectDef.name, type, value, hpBefore, hpAfter: currentHp });
        } else if (type === 'heal_per_turn' && value && currentHp > 0) {
          currentHp = Math.max(currentHp, Math.min(vitals.maxHp, currentHp + value));
          ticks.push({ effectName: effectDef.name, type, value, hpBefore, hpAfter: currentHp });
        } else if ((type === 'skip_turn' || type === 'cannot_use_main_action') && !(playedByAi && effectDef.turnsAgainstAllies)) {
          skipTurn = true;
          ticks.push({ effectName: effectDef.name, type, hpBefore, hpAfter: currentHp });
        }
      }

      await this.prisma.statusEffectInstance.update({
        where: { id: instance.id },
        data: { remainingTurns: { decrement: 1 } },
      });
    }

    if (currentHp !== vitals.hp) await this.saveHp(owner, currentHp);
    return { ticks, skipTurn, hpAfter: currentHp };
  }

  /** Al acabar el turno de un combatiente, elimina los estados que se le han agotado */
  async expire(owner: StatusOwner) {
    await this.prisma.statusEffectInstance.deleteMany({ where: { ...owner, remainingTurns: { lte: 0 } } });
  }

  private async saveHp(owner: StatusOwner, currentHp: number) {
    const data = { currentHp, isAlive: currentHp > 0 };
    if ('characterId' in owner) await this.prisma.character.update({ where: { id: owner.characterId }, data });
    else if ('enemyInstanceId' in owner) await this.prisma.enemyInstance.update({ where: { id: owner.enemyInstanceId }, data });
    else await this.prisma.npcInstance.update({ where: { id: owner.npcInstanceId }, data: { currentHp } });
  }
}

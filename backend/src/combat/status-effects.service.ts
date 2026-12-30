import { Injectable } from '@nestjs/common';
import type { StatusEffectInstance } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { StatusOwner, absorbWithShields, clearStatusEffects } from './status-effects.util';
import { combineStatuses, damageTaken, perTurnAmount } from './combat.status';

export interface StatusEffectTick {
  targetName?: string; // lo rellena CombatTurnService, que conoce al combatiente
  effectName: string;
  type: string;
  value?: number;
  hpBefore: number;
  hpAfter: number;
  /** Aviso ya redactado (`type: 'notice'`), como el turno que pasa un ausente */
  text?: string;
  /** Posición entre los turnos y estados resueltos a la vez, para contarlos en su orden */
  order?: number;
  round?: number;
}

export interface ProcessTurnStartResult {
  ticks: StatusEffectTick[];
  /** Pierde el turno entero */
  skipTurn: boolean;
  /** Conserva el movimiento y la acción secundaria */
  blocksMainAction: boolean;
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
   * - Y el terreno que quema, si empieza el turno encima (`terrain`)
   *
   * `playedByAi`: un encantado que juega la IA no pierde el turno, ataca a los suyos.
   */
  async processTurnStart(owner: StatusOwner, vitals: { hp: number; maxHp: number; regeneration?: number; terrain?: { name: string; amount: number } }, playedByAi: boolean, statuses: StatusEffectInstance[]): Promise<ProcessTurnStartResult> {
    const activeEffects = statuses.filter((s) => s.remainingTurns > 0);

    const ticks: StatusEffectTick[] = [];
    const definitions = activeEffects.map((e) => this.content.findById('status_effects', e.statusId));
    const traits = combineStatuses(definitions);
    let skipTurn = false;
    let blocksMainAction = false;
    let currentHp = vitals.hp;

    for (const [i, instance] of activeEffects.entries()) {
      if (currentHp <= 0) break; // ya ha caído: los demás estados no tienen a quién afectar
      const effectDef = definitions[i];
      const hpBefore = currentHp;

      if (effectDef.numericEffect) {
        const { type } = effectDef.numericEffect;
        const value = perTurnAmount(effectDef.numericEffect, vitals.maxHp);

        if (type === 'damage_per_turn' && value) {
          currentHp = Math.max(0, currentHp - (await absorbWithShields(this.prisma, owner, damageTaken(value, traits))));
          ticks.push({ effectName: effectDef.name, type, value, hpBefore, hpAfter: currentHp });
        } else if (type === 'heal_per_turn' && value && currentHp > 0) {
          currentHp = Math.max(currentHp, Math.min(vitals.maxHp, currentHp + value));
          ticks.push({ effectName: effectDef.name, type, value, hpBefore, hpAfter: currentHp });
        } else if ((type === 'skip_turn' || type === 'cannot_use_main_action') && !(playedByAi && effectDef.turnsAgainstAllies)) {
          // La IA no tiene nada útil que hacer sin su acción principal
          if (type === 'skip_turn' || playedByAi) skipTurn = true;
          else blocksMainAction = true;
          ticks.push({ effectName: effectDef.name, type, hpBefore, hpAfter: currentHp });
        }
      }

      await this.prisma.statusEffectInstance.update({
        where: { id: instance.id },
        data: { remainingTurns: { decrement: 1 } },
      });
    }

    if (vitals.terrain && currentHp > 0) {
      const { name, amount } = vitals.terrain;
      const hpBefore = currentHp;
      currentHp = Math.max(0, currentHp - (await absorbWithShields(this.prisma, owner, damageTaken(amount, traits))));
      ticks.push({ effectName: name, type: 'damage_per_turn', value: amount, hpBefore, hpAfter: currentHp });
    }

    const regenerated = currentHp > 0 ? Math.min(vitals.maxHp - currentHp, vitals.regeneration ?? 0) : 0;
    if (regenerated > 0) {
      ticks.push({ effectName: 'su equipo', type: 'heal_per_turn', value: regenerated, hpBefore: currentHp, hpAfter: currentHp + regenerated });
      currentHp += regenerated;
    }

    if (currentHp !== vitals.hp) await this.saveHp(owner, currentHp);
    return { ticks, skipTurn, blocksMainAction, hpAfter: currentHp };
  }

  /** Al acabar el turno de un combatiente, elimina los estados que se le han agotado */
  async expire(owner: StatusOwner) {
    await this.prisma.statusEffectInstance.deleteMany({ where: { ...owner, remainingTurns: { lte: 0 } } });
  }

  private async saveHp(owner: StatusOwner, currentHp: number) {
    if (currentHp <= 0) await clearStatusEffects(this.prisma, owner);
    const data = { currentHp, isAlive: currentHp > 0 };
    if ('characterId' in owner) await this.prisma.character.update({ where: { id: owner.characterId }, data });
    else if ('enemyInstanceId' in owner) await this.prisma.enemyInstance.update({ where: { id: owner.enemyInstanceId }, data });
    else await this.prisma.npcInstance.update({ where: { id: owner.npcInstanceId }, data: { currentHp } });
  }
}

/**
 * combat.items.ts — reglas puras de los consumibles de content/items.json:
 * a quién apunta cada `usable`, qué dice al usarse y si está bien definido.
 */
import { UsableEffect } from '../common/interfaces/item-definition.interface';
import { StatusApplication } from './combat.status';

export type ItemTarget = 'self' | 'ally' | 'fallen_ally' | 'enemy' | 'enemies_in_range';

/** A quién afecta un consumible: lo dice su `target` y, si no, quien lo usa */
export function itemTarget(usable: UsableEffect): ItemTarget {
  return ('target' in usable && usable.target) || 'self';
}

/** Efectos que solo tienen sentido con un mapa y enemigos delante */
export function needsCombat(usable: UsableEffect): boolean {
  return usable.effect === 'teleport' || ['enemy', 'enemies_in_range'].includes(itemTarget(usable));
}

/** Estado que aplica un `apply_status`; sin `duration` propia, dura lo que diga el estado */
export function itemStatus(usable: { statusId: string; duration?: number }, statusDefinition: { defaultDuration?: number }): StatusApplication {
  return { statusId: usable.statusId, duration: usable.duration ?? statusDefinition.defaultDuration ?? 3 };
}

const TARGETS_BY_EFFECT: Record<UsableEffect['effect'], ItemTarget[]> = {
  heal: ['self', 'ally'],
  restore_mana: ['self', 'ally'],
  cure_status: ['self', 'ally'],
  apply_status: ['self', 'enemy', 'enemies_in_range'],
  revive: ['fallen_ally'],
  teleport: ['self'],
  damage: ['enemy', 'enemies_in_range'],
};

/** Por qué un `usable` del JSON no funcionaría, o null si está bien */
export function usableProblem(usable: any, statusExists: (id: string) => boolean): string | null {
  const targets = TARGETS_BY_EFFECT[usable?.effect as UsableEffect['effect']];
  if (!targets) return `efecto desconocido "${usable?.effect}"`;
  if (!targets.includes(itemTarget(usable))) return `"${usable.effect}" no admite el objetivo "${itemTarget(usable)}"`;
  if (['heal', 'restore_mana', 'damage'].includes(usable.effect) && !(usable.value > 0)) return `"${usable.effect}" necesita un "value" positivo`;
  if (usable.effect === 'revive' && !(usable.hpPercent > 0 && usable.hpPercent <= 100)) return '"revive" necesita "hpPercent" entre 1 y 100';
  if (['apply_status', 'cure_status'].includes(usable.effect) && !statusExists(usable.statusId)) return `estado desconocido "${usable.statusId}"`;
  return null;
}

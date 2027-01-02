import { ItemTemplate } from './types';

/** Cómo está quien recibiría un objeto. Lo que no se sepa va sin poner: entonces decide el servidor */
export interface ItemPatient {
  /** `null` = quien lo usa */
  name: string | null;
  hp: number;
  maxHp?: number | null;
  mp?: number;
  maxMp?: number;
  statusIds?: string[];
}

/** Por qué usar ahora un objeto no haría nada, o null. Las reglas están en backend/src/combat/combat-items.service.ts:plan */
export function uselessNow(usable: NonNullable<ItemTemplate['usable']>, inCombat: boolean, patient: ItemPatient | null, statusTemplates: { id: string; name: string }[]): string | null {
  if (!inCombat && (usable.effect === 'teleport' || usable.target === 'enemy' || usable.target === 'enemies_in_range')) return 'Solo sirve en combate';
  if (usable.target === 'fallen_ally') return patient ? null : 'Nadie ha caído';
  if (!patient || patient.hp <= 0) return null;
  const full = (what: string) => (patient.name ? `${patient.name} ya tiene ${what} al máximo` : `Ya tienes ${what} al máximo`);
  if (usable.effect === 'heal') return patient.maxHp && patient.hp >= patient.maxHp ? full('la vida') : null;
  if (usable.effect === 'restore_mana') return patient.maxMp !== undefined && patient.mp !== undefined && patient.mp >= patient.maxMp ? full('el recurso') : null;
  if (usable.effect === 'cure_status' && patient.statusIds && !patient.statusIds.includes(usable.statusId!)) {
    const status = statusTemplates.find((s) => s.id === usable.statusId)?.name;
    return status ? `${patient.name ? `${patient.name} no tiene` : 'No tienes'} el estado «${status}»` : null;
  }
  return null;
}

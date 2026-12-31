import { itemDefinition } from '@/lib/economy';
import { slotFor } from '@/lib/equipment';
import { STAT_LABELS } from '@/lib/itemStats';

const WEAPON_DAMAGE = /^\s*(\d*)d(\d+)\s*(?:\+\s*(\d+|[A-Z]{3}))?\s*$/i;

/** Lo que pega de media un arma sin contar el atributo, y con cuál se usa */
function weaponPower(notation: string): { average: number; stat: string } | null {
  const match = WEAPON_DAMAGE.exec(notation);
  if (!match) return null;
  const label = match[3]?.toUpperCase();
  const stat = Object.keys(STAT_LABELS).find((key) => STAT_LABELS[key] === label);
  const average = (Number(match[1] || 1) * (Number(match[2]) + 1)) / 2 + (stat || !label ? 0 : Number(label));
  return { average, stat: stat ?? 'str' };
}

/** Todo lo que suma llevar puestos esos objetos, por nombre */
function totals(defs: any[]): Map<string, number> {
  const sum = new Map<string, number>();
  const add = (label: string, value = 0) => sum.set(label, (sum.get(label) ?? 0) + value);
  for (const { equipable, statModifiers = {} } of defs) {
    if (equipable.slot === 'mainHand' && equipable.weaponDamage) add('Daño medio', weaponPower(equipable.weaponDamage)?.average);
    add('Armadura', equipable.armorBonus);
    add('Def. Mágica', equipable.equipmentBonus);
    for (const [stat, value] of Object.entries(statModifiers)) add(STAT_LABELS[stat] ?? stat, value as number);
  }
  return sum;
}

export interface ItemComparison {
  /** Lo que habría que quitarse; vacío si el hueco está libre */
  replaces: string[];
  changes: { label: string; delta: number }[];
}

/** Qué cambiaría al equiparse un objeto en vez de lo que se lleva puesto en su hueco. Null si no se equipa */
export function compareWithWorn(def: any, inventory: any[], itemTemplates: any[]): ItemComparison | null {
  if (!def?.equipable) return null;
  const wornIn = (slot: string) => {
    const item = inventory.find((i) => i.equippedSlot === slot);
    return item ? itemDefinition(item, itemTemplates) : undefined;
  };
  const mainHand = wornIn('mainHand');
  const removed = [
    wornIn(slotFor(def.equipable.slot, inventory)),
    // Un arma a dos manos deja libre la otra, y con ella puesta no cabe nada en la secundaria
    def.equipable.handedness === 'two' ? wornIn('offHand') : undefined,
    def.equipable.slot === 'offHand' && mainHand?.equipable?.handedness === 'two' ? mainHand : undefined,
  ].filter(Boolean);

  const before = totals(removed);
  const after = totals([def]);
  const changes = [...new Set([...after.keys(), ...before.keys()])]
    .map((label) => ({ label, delta: (after.get(label) ?? 0) - (before.get(label) ?? 0) }))
    .filter((c) => c.delta !== 0);
  return { replaces: removed.map((d) => d.name), changes };
}

/** Mejora algo de lo puesto y no empeora nada */
export const isPureGain = ({ changes }: ItemComparison) => changes.length > 0 && changes.every((c) => c.delta > 0);

/** Lo que pierde quien lleva algo pesado sin que su clase sepa llevarlo — réplica de BURDEN en backend/src/combat/combat.formulas.ts */
export const BURDEN_TEXT = 'te mueves 1 casilla menos y tienes −1 para acertar';

/** Por qué algo pesado le estorbaría, o null si no pesa o su clase sabe llevarlo */
export function heavyWarning(def: any, klass: { heavyArmor?: boolean } | undefined): string | null {
  if (!def?.equipable?.heavy || !klass || klass.heavyArmor) return null;
  return `Es pesado y tu clase no está hecha a ello: mientras lleves algo pesado, ${BURDEN_TEXT}.`;
}

/** Por qué un arma le rendiría menos que otra de su clase, o null si le va bien */
export function weaponWarning(def: any, character: any, klass: { mainStat?: string } | undefined): string | null {
  if (def?.equipable?.slot !== 'mainHand' || !def.equipable.weaponDamage || !klass?.mainStat) return null;
  const stat = weaponPower(def.equipable.weaponDamage)?.stat;
  const main = klass.mainStat;
  if (!stat || stat === main || character[stat] >= character[main]) return null;
  return `Se usa con ${STAT_LABELS[stat]} (tienes ${character[stat]}) y lo fuerte de tu clase es ${STAT_LABELS[main]} (${character[main]}): acertarás y dañarás menos.`;
}

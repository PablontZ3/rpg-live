export const EQUIPMENT_SLOTS = [
  { key: 'helmet', name: 'Casco', icon: '⛑️' },
  { key: 'armor', name: 'Armadura', icon: '🛡️' },
  { key: 'mainHand', name: 'Mano Principal', icon: '⚔️' },
  { key: 'offHand', name: 'Mano Secundaria', icon: '🗡️' },
  { key: 'ring1', name: 'Anillo 1', icon: '💍' },
  { key: 'ring2', name: 'Anillo 2', icon: '💍' },
  { key: 'necklace', name: 'Collar', icon: '📿' },
  { key: 'accessory1', name: 'Accesorio 1', icon: '✨' },
  { key: 'accessory2', name: 'Accesorio 2', icon: '✨' },
];

export function slotName(slot: string): string {
  return EQUIPMENT_SLOTS.find((s) => s.key === slot)?.name ?? slot;
}

/**
 * Ranura en la que equipar un objeto: la suya o, si está ocupada, otra libre
 * del mismo tipo (dos anillos van en Anillo 1 y Anillo 2). Mismo criterio que
 * `fitsSlot` en el backend.
 */
export function slotFor(itemSlot: string, inventory: { equippedSlot: string | null }[]): string {
  const family = (slot: string) => slot.replace(/\d+$/, '');
  const taken = (slot: string) => inventory.some((i) => i.equippedSlot === slot);
  if (!taken(itemSlot)) return itemSlot;
  return EQUIPMENT_SLOTS.find((s) => family(s.key) === family(itemSlot) && !taken(s.key))?.key ?? itemSlot;
}

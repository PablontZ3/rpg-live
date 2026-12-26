import { BadRequestException } from '@nestjs/common';
import { InventoryItem, Prisma } from '@prisma/client';
import { EquipableDefinition, ItemDefinition } from '../common/interfaces/item-definition.interface';
import { ItemAmount } from '../economy/economy.rules';
import { EQUIPMENT_SLOTS, fitsSlot } from './equipment.util';

type Tx = Prisma.TransactionClient;

/**
 * Bloquea personajes hasta que acabe la transacción: dos compras, ventas o
 * entregas a la vez se hacen una detrás de otra y no pueden gastar el mismo oro
 * ni duplicar un objeto. Siempre en el mismo orden, para que dos jugadores que
 * se pasan cosas mutuamente no se bloqueen entre sí.
 */
export async function lockCharacters(tx: Tx, ...characterIds: string[]) {
  await tx.$queryRaw`SELECT id FROM characters WHERE id IN (${Prisma.join(characterIds)}) ORDER BY id FOR UPDATE`;
}

/**
 * Mete objetos en la mochila. Los equipables van de uno en uno, porque cada uno
 * ocupa su ranura; el resto se junta con los iguales que ya hubiera.
 */
export async function addItem(
  tx: Tx,
  characterId: string,
  item: Pick<InventoryItem, 'itemId' | 'definition'>,
  quantity: number,
  equipable: boolean,
) {
  const data = { characterId, itemId: item.itemId, definition: item.definition ?? undefined };
  if (equipable) {
    await tx.inventoryItem.createMany({ data: Array.from({ length: quantity }, () => data) });
    return;
  }
  if (item.itemId) {
    const same = await tx.inventoryItem.findFirst({ where: { characterId, itemId: item.itemId, equippedSlot: null } });
    if (same) {
      const { count } = await tx.inventoryItem.updateMany({ where: { id: same.id }, data: { quantity: { increment: quantity } } });
      if (count > 0) return;
    }
  }
  await tx.inventoryItem.create({ data: { ...data, quantity } });
}

/**
 * Saca unidades de un montón. La condición va en la propia escritura: si entre
 * tanto se ha usado o equipado, falla en vez de sacar lo que ya no está.
 */
export async function takeFromStack(tx: Tx, inventoryItemId: string, quantity: number, where: Prisma.InventoryItemWhereInput = { equippedSlot: null }) {
  const all = await tx.inventoryItem.deleteMany({ where: { ...where, id: inventoryItemId, quantity } });
  if (all.count > 0) return;
  const some = await tx.inventoryItem.updateMany({
    where: { ...where, id: inventoryItemId, quantity: { gt: quantity } },
    data: { quantity: { decrement: quantity } },
  });
  if (some.count === 0) throw new BadRequestException('Ya no tienes tantas unidades de ese objeto.');
}

/** Equipo inicial de un personaje: lo equipable va puesto en la primera ranura libre en la que quepa */
export function startingInventory(items: ItemAmount[], definitionOf: (itemId: string) => ItemDefinition) {
  const taken = new Set<string>();
  return items.flatMap(({ itemId, quantity = 1 }) => {
    const definition = definitionOf(itemId);
    if (!definition.equipable) return [{ itemId, quantity, equippedSlot: null as string | null }];
    return Array.from({ length: quantity }, () => {
      const own: EquipableDefinition = definition.equipable!;
      const blocked = own.handedness === 'two' && taken.has('offHand');
      const slot = blocked ? undefined : EQUIPMENT_SLOTS.find((s) => fitsSlot(definition, s) && !taken.has(s));
      if (slot) taken.add(slot);
      if (slot && own.handedness === 'two') taken.add('offHand');
      return { itemId, quantity: 1, equippedSlot: slot ?? null };
    });
  });
}

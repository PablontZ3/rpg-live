'use client';

interface InventoryItem {
  id: string;
  itemId: string;
  quantity: number;
  equippedSlot: string | null;
}

interface EquipmentSlotsProps {
  inventory: InventoryItem[];
  onSlotClick?: (slot: string, item: InventoryItem | null) => void;
  readOnly?: boolean;
}

const SLOT_NAMES: Record<string, string> = {
  helmet: 'Casco',
  armor: 'Armadura',
  mainHand: 'Mano Principal',
  offHand: 'Mano Secundaria',
  ring1: 'Anillo 1',
  ring2: 'Anillo 2',
  necklace: 'Collar',
  accessory1: 'Accesorio 1',
  accessory2: 'Accesorio 2',
};

const SLOT_ORDER = ['helmet', 'armor', 'necklace', 'mainHand', 'offHand', 'ring1', 'ring2', 'accessory1', 'accessory2'];

export function EquipmentSlots({ inventory, onSlotClick, readOnly = false }: EquipmentSlotsProps) {
  const getEquippedItem = (slot: string): InventoryItem | null => {
    return inventory.find(item => item.equippedSlot === slot) || null;
  };

  const getItemName = (item: InventoryItem | null): string => {
    if (!item) return 'Vacío';
    // Aquí deberías resolver el nombre del item desde el catálogo
    return item.itemId;
  };

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
      {SLOT_ORDER.map(slot => {
        const item = getEquippedItem(slot);
        const isEmpty = !item;

        return (
          <div
            key={slot}
            onClick={() => !readOnly && onSlotClick?.(slot, item)}
            className={`
              relative p-4 rounded-lg border-2 transition-all
              ${isEmpty
                ? 'border-stone-700 bg-stone-900/30'
                : 'border-arcane-600 bg-arcane-950/40'
              }
              ${!readOnly && 'cursor-pointer hover:border-arcane-500 hover:bg-arcane-900/30'}
            `}
          >
            {/* Nombre del slot */}
            <div className="text-xs text-parchment-500 font-medieval mb-2 text-center">
              {SLOT_NAMES[slot]}
            </div>

            {/* Item equipado o slot vacío */}
            <div className={`
              text-center text-sm font-medium
              ${isEmpty ? 'text-parchment-700 italic' : 'text-parchment-300'}
            `}>
              {getItemName(item)}
            </div>

            {/* Indicador de cantidad si es relevante */}
            {item && item.quantity > 1 && (
              <div className="absolute top-2 right-2 bg-gold-600 text-stone-900 text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center">
                {item.quantity}
              </div>
            )}

            {/* Indicador visual de slot vacío */}
            {isEmpty && (
              <div className="absolute inset-0 flex items-center justify-center opacity-20 pointer-events-none">
                <svg className="w-8 h-8 text-stone-700" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M12 4v16m8-8H4" />
                </svg>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export { SLOT_NAMES, SLOT_ORDER };

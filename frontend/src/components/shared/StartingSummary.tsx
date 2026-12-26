import { STAT_LABELS } from '@/lib/itemStats';
import { localizeName } from '@/lib/stats';
import { StartingState } from '@/lib/types';

/** Con qué empezará el personaje. Los números los calcula el servidor con las mismas reglas que al crearlo. */
export function StartingSummary({ start, resourceName, items }: { start: StartingState; resourceName: string; items: any[] }) {
  const worn = start.inventory.filter((i) => i.equippedSlot);
  const packed = start.inventory.filter((i) => !i.equippedSlot);
  const list = (entries: StartingState['inventory']) =>
    entries.map((i) => `${localizeName(items, i.itemId)}${i.quantity > 1 ? ` ×${i.quantity}` : ''}`).join(', ');

  return (
    <div className="space-y-3 text-sm">
      <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 font-mono text-center">
        {Object.entries(STAT_LABELS).map(([key, label]) => (
          <div key={key} className="bg-stone-800 border border-stone-700 rounded-sm py-1">
            <p className="text-parchment-700 text-xs">{label}</p>
            <p className="text-parchment-100">{start.stats[key as keyof StartingState['stats']]}</p>
          </div>
        ))}
      </div>
      <p className="font-mono text-xs text-arcane-400">
        Vida {start.hp} · {resourceName} {start.mp} · <span className="text-gold-500">{start.gold} oro</span>
      </p>
      {worn.length > 0 && <p className="text-parchment-300"><span className="text-parchment-500">Lleva puesto:</span> {list(worn)}</p>}
      {packed.length > 0 && <p className="text-parchment-300"><span className="text-parchment-500">En la mochila:</span> {list(packed)}</p>}
    </div>
  );
}

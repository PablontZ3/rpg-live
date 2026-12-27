'use client';

import { useQuantity } from '@/components/shared/QuantityInput';
import { useState } from 'react';
import { localizeName } from '@/lib/stats';

export interface ItemReward {
  itemId: string;
  quantity: number;
}

/** Objetos que da una misión: se eligen del catálogo, por categorías */
export function ItemRewards({ rewards, onChange, itemTemplates }: { rewards: ItemReward[]; onChange: (rewards: ItemReward[]) => void; itemTemplates: any[] }) {
  const [itemId, setItemId] = useState('');
  const { quantity, error, input, reset } = useQuantity();
  const categories = [...new Set(itemTemplates.map((i) => i.category ?? 'Otros'))].sort();

  function add() {
    const before = rewards.find((r) => r.itemId === itemId)?.quantity ?? 0;
    onChange([...rewards.filter((r) => r.itemId !== itemId), { itemId, quantity: Math.min(99, before + quantity) }]);
    setItemId('');
    reset();
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Objeto de recompensa" value={itemId} onChange={(e) => setItemId(e.target.value)} className="flex-1 min-w-[10rem] bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm">
          <option value="">Elige un objeto…</option>
          {categories.map((category) => (
            <optgroup key={category} label={category}>
              {itemTemplates.filter((i) => (i.category ?? 'Otros') === category).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </optgroup>
          ))}
        </select>
        {input('Cantidad del objeto de recompensa')}
        <button type="button" onClick={add} disabled={!itemId || !!error} className="btn-secondary text-sm disabled:opacity-40">Añadir objeto</button>
      </div>
      {rewards.map((r) => (
        <button key={r.itemId} type="button" onClick={() => onChange(rewards.filter((x) => x !== r))} aria-label={`Quitar ${localizeName(itemTemplates, r.itemId)}`} className="mr-2 text-xs px-2 py-1 rounded-sm border border-arcane-500 text-arcane-400">
          {r.quantity > 1 && `${r.quantity} × `}{localizeName(itemTemplates, r.itemId)} ×
        </button>
      ))}
    </div>
  );
}

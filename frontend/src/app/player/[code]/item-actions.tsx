'use client';

import { useState } from 'react';
import { useQuantity } from '@/components/shared/QuantityInput';

interface ItemActionsProps {
  name: string;
  owned: number;
  isEquipped: boolean;
  companions: { id: string; name: string }[];
  busy: boolean;
  onGive: (toCharacterId: string, quantity: number) => void;
  onDiscard: (quantity: number) => void;
}

/** Dar un objeto a un compañero de la partida o tirarlo */
export function ItemActions({ name, owned, isEquipped, companions, busy, onGive, onDiscard }: ItemActionsProps) {
  const { quantity, error, input, reset } = useQuantity(owned);
  const [chosen, setChosen] = useState('');
  const to = companions.find((c) => c.id === chosen) ?? companions[0];

  function discard() {
    if (!confirm(`¿Tirar ${name}${quantity > 1 ? ` ×${quantity}` : ''}? No podrás recuperarlo.`)) return;
    onDiscard(quantity);
    reset();
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs mt-3 pt-3 border-t border-stone-700">
      {owned > 1 && input(`Cantidad de ${name}`)}
      {isEquipped ? (
        <span className="text-parchment-700">Quítatelo para poder dárselo a alguien.</span>
      ) : to ? (
        <>
          <select aria-label={`A quién dar ${name}`} value={to.id} onChange={(e) => setChosen(e.target.value)} className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 max-w-[10rem]">
            {companions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button onClick={() => { onGive(to.id, quantity); reset(); }} disabled={busy || !!error} className="btn-secondary px-2 py-1 disabled:opacity-40">Dar</button>
        </>
      ) : (
        <span className="text-parchment-700">No hay compañeros a quienes dárselo.</span>
      )}
      <button onClick={discard} disabled={busy || !!error} className="px-2 py-1 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20 disabled:opacity-40 ml-auto">Tirar</button>
    </div>
  );
}

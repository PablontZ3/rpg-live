'use client';

import { useState } from 'react';
import { useQuantity } from '@/components/shared/QuantityInput';

interface GiveGoldProps {
  gold: number;
  companions: { id: string; name: string }[];
  busy: boolean;
  onGive: (toCharacterId: string, amount: number) => void;
}

/** Pasar oro a un compañero de la partida */
export function GiveGold({ gold, companions, busy, onGive }: GiveGoldProps) {
  const { quantity, error, input, reset } = useQuantity(Math.max(1, gold));
  const [chosen, setChosen] = useState('');
  const to = companions.find((c) => c.id === chosen) ?? companions[0];
  if (!to || gold < 1) return null;

  return (
    <div data-tour="give-gold" className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-parchment-500">Tienes <span className="text-gold-500">{gold} de oro</span>. Dar</span>
      {input('Cuánto oro dar', 'w-20')}
      <span className="text-parchment-500">a</span>
      <select aria-label="A quién dar oro" value={to.id} onChange={(e) => setChosen(e.target.value)} className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 max-w-[10rem]">
        {companions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      <button onClick={() => { onGive(to.id, quantity); reset(); }} disabled={busy || !!error} className="btn-secondary px-2 py-1 text-xs disabled:opacity-40">Dar oro</button>
    </div>
  );
}

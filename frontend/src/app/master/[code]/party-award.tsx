'use client';

import { useState } from 'react';
import { useAction } from '@/hooks/useAction';
import { api } from '@/lib/api';

interface PartyAwardProps {
  campaignId: string;
  disabled: boolean; // campaña terminada o sin personajes
  token: string;
  onChanged: () => void;
}

/** Experiencia y oro para todos los que están, sin abrir la ficha de cada uno */
export function PartyAward({ campaignId, disabled, token, onChanged }: PartyAwardProps) {
  const [xp, setXp] = useState('');
  const [gold, setGold] = useState('');
  const { run, busy, notice } = useAction(onChanged);

  const give = () => run(async () => {
    const result = await api.awardParty(campaignId, { xp: Number(xp) || 0, gold: Number(gold) || 0 }, token);
    setXp('');
    setGold('');
    return result;
  });

  return (
    <div data-tour="m-award" className="mt-4 pt-3 border-t border-stone-700 space-y-2">
      <p className="text-sm text-parchment-500">Dar a todo el grupo</p>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {([['Experiencia', xp, setXp, 50000], ['Oro', gold, setGold, 10000]] as const).map(([label, value, set, max]) => (
          <input
            key={label}
            type="number"
            min={0}
            max={max}
            aria-label={`${label} para cada uno`}
            placeholder={label}
            value={value}
            onChange={(e) => set(e.target.value)}
            disabled={disabled}
            className="w-28 bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 disabled:opacity-40"
          />
        ))}
        <button onClick={give} disabled={disabled || busy || !(Number(xp) > 0 || Number(gold) > 0)} className="btn-secondary text-sm disabled:opacity-40">Dar a cada uno</button>
      </div>
      <p className="text-xs text-parchment-700">Lo reciben quienes están conectados o se han ido hace menos de un minuto.</p>
      {notice}
    </div>
  );
}

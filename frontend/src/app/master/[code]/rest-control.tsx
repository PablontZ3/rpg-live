'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { useAction } from '@/hooks/useAction';

interface RestControlProps {
  campaignId: string;
  disabled: boolean; // en combate o sin nadie que descanse
  token: string;
  onChanged: () => void;
}

const DAYS = [1, 2, 3, 5, 7, 10, 15, 30, 60, 90];

/** Descanso de todo el grupo. Las cantidades las decide el servidor (backend/src/characters/rest.rules.ts) */
export function RestControl({ campaignId, disabled, token, onChanged }: RestControlProps) {
  const { run, busy, notice } = useAction(onChanged);
  const [days, setDays] = useState(1);
  return (
    <div className="mt-4 pt-3 border-t border-stone-700 space-y-2">
      <p className="text-sm text-parchment-500">Descanso del grupo</p>
      <div className="flex flex-wrap gap-2">
        <button disabled={disabled || busy} onClick={() => run(() => api.rest(campaignId, 'short', token))} className="btn-secondary text-sm disabled:opacity-40">Corto</button>
        <button disabled={disabled || busy} onClick={() => run(() => api.rest(campaignId, 'long', token, days))} className="btn-secondary text-sm disabled:opacity-40">Largo</button>
        <label className="flex items-center gap-2 text-sm text-parchment-500">de
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Días de descanso largo" className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1">
            {DAYS.map((d) => <option key={d} value={d}>{d === 1 ? '1 día' : `${d} días`}</option>)}
          </select>
        </label>
      </div>
      <p className="text-xs text-parchment-700">Corto: la mitad de la vida y del recurso, sin levantar a los caídos. Largo: todo, los levanta y pasan esos días.</p>
      {notice}
    </div>
  );
}

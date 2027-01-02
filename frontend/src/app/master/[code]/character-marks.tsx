'use client';

import { useState } from 'react';
import { useAction } from '@/hooks/useAction';
import { api } from '@/lib/api';
import { CharacterMark } from '@/lib/types';

/** Réplica de backend/src/campaigns/dto/mark.dto.ts */
const MAX_MARK = 60;

/** El máster apunta en la ficha lo que la historia le ha hecho a un personaje */
export function CharacterMarks({ campaignId, character, marks, token, onChanged }: { campaignId: string; character: { id: string; name: string }; marks: CharacterMark[]; token: string; onChanged: () => void }) {
  const { run, busy, notice } = useAction(onChanged);
  const [text, setText] = useState('');
  const add = () => run(async () => {
    await api.addMark(campaignId, character.id, text, token);
    setText('');
  });

  return (
    <div data-tour="p-marks">
      <p className="text-sm text-parchment-500 mb-2">Marcas: lo que le ha pasado en la historia</p>
      {marks.length > 0 && (
        <ul className="flex flex-wrap gap-2 mb-2 text-xs">
          {marks.map((m) => (
            <li key={m.id} className="flex items-center gap-2 border border-gold-600 text-gold-400 rounded-sm px-2 py-0.5 min-w-0">
              <span className="break-words min-w-0">{m.text}</span>
              <button onClick={() => run(() => api.removeMark(campaignId, m.id, token))} disabled={busy} aria-label={`Quitar la marca ${m.text}`} className="text-parchment-500 hover:text-ember-400">×</button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={(e) => { e.preventDefault(); add(); }} className="flex gap-2">
        <input aria-label={`Marca nueva para ${character.name}`} placeholder="Maldita por la bruja, vuelto niño…" maxLength={MAX_MARK} value={text} onChange={(e) => setText(e.target.value)} className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm min-w-0 flex-1" />
        <button type="submit" disabled={busy || !text.trim()} className="btn-secondary text-sm disabled:opacity-40">Poner</button>
      </form>
      <p className="text-xs text-parchment-700 mt-1">La ve todo el grupo, junto a su nombre. No cambia ninguna regla.</p>
      {notice}
    </div>
  );
}

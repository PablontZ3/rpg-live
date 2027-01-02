'use client';

import { useState } from 'react';
import { useAction } from '@/hooks/useAction';
import { api } from '@/lib/api';
import { otherScene } from '@/lib/scenes';
import { CampaignMember } from '@/lib/types';

interface SplitPartyProps {
  campaignId: string;
  members: CampaignMember[];
  fighting: string[]; // personajes en el combate en curso: no pueden irse a otro sitio
  disabled: boolean;
  token: string;
  onChanged: () => void;
}

/** El grupo, en dos sitios a la vez: cada escena oye solo lo suyo */
export function SplitParty({ campaignId, members, fighting, disabled, token, onChanged }: SplitPartyProps) {
  const [leaving, setLeaving] = useState<string[]>([]);
  const [scene, setScene] = useState('');
  const { run, busy, notice } = useAction(onChanged);
  const players = members.filter((m) => m.character);
  const apart = otherScene(members);
  const isFighting = (m: CampaignMember) => !!m.character && fighting.includes(m.character.id);
  if (players.length < 2 && !apart) return null;
  const names = (list: CampaignMember[]) => list.map((m) => m.character?.name ?? m.user?.displayName).join(', ');

  return (
    <div data-tour="m-split" className="mt-4 pt-3 border-t border-stone-700 space-y-2">
      <p className="text-sm text-parchment-500">Separar al grupo</p>
      {apart ? (
        <>
          <p className="text-sm text-parchment-300">En «{apart}»: {names(members.filter((m) => m.scene))}.</p>
          <p className="text-sm text-parchment-300">Escena principal: {names(members.filter((m) => !m.scene))}.</p>
          <button disabled={disabled || busy} onClick={() => run(() => api.splitParty(campaignId, [], undefined, token))} className="btn-secondary text-sm disabled:opacity-40">Reunir al grupo</button>
        </>
      ) : (
        <details>
          <summary className="cursor-pointer text-sm text-parchment-300">Mandar a algunos a otro sitio</summary>
          <div className="mt-2 space-y-2">
            <div className="flex flex-wrap gap-2">
              {players.map((m) => (
                <label key={m.userId} className={`text-xs px-2 py-1 rounded-sm border ${isFighting(m) ? 'opacity-40' : 'cursor-pointer'} ${leaving.includes(m.userId) ? 'border-gold-500 bg-stone-800' : 'border-stone-700 text-parchment-700'}`}>
                  <input type="checkbox" disabled={isFighting(m)} checked={leaving.includes(m.userId)} onChange={() => setLeaving(leaving.includes(m.userId) ? leaving.filter((id) => id !== m.userId) : [...leaving, m.userId])} className="mr-1" />{m.character!.name}
                </label>
              ))}
            </div>
            {players.some(isFighting) && <p className="text-xs text-parchment-500">Quien está en el combate no puede irse hasta que acabe.</p>}
            <input aria-label="Dónde van" placeholder="Dónde van: la cripta, el mercado…" maxLength={60} value={scene} onChange={(e) => setScene(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm" />
            <button
              disabled={disabled || busy || !scene.trim() || leaving.length === 0 || leaving.length >= members.length}
              onClick={() => run(async () => {
                const result = await api.splitParty(campaignId, leaving, scene.trim(), token);
                setLeaving([]);
                setScene('');
                return result;
              })}
              className="btn-secondary text-sm disabled:opacity-40"
            >Separar</button>
          </div>
        </details>
      )}
      <p className="text-xs text-parchment-700">Al narrar o escribir al grupo eliges a qué escena. Quien no esté en un combate puede comprar, fabricar o curarse mientras los otros luchan.</p>
      {notice}
    </div>
  );
}

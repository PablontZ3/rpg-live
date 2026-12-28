'use client';

import { useState } from 'react';
import { CheckResults, checkTitle } from '@/components/shared/CheckResults';
import { ErrorNotice } from '@/components/shared/Notices';
import { STAT_LABELS } from '@/lib/itemStats';
import { recipientNames } from '@/lib/scenes';
import { AbilityCheck, CampaignMember, CheckRequest } from '@/lib/types';

const FIELD = 'bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm';

interface CheckPanelProps {
  checks: AbilityCheck[];
  characters: { id: string; name: string }[];
  members: CampaignMember[];
  error: string | null;
  onClearError: () => void;
  onRequest: (check: CheckRequest) => boolean;
  onClose: (checkId: string) => void;
}

/** El máster pide una tirada de atributo contra una dificultad y ve cómo le va a cada uno */
export function CheckPanel({ checks, characters, members, error, onClearError, onRequest, onClose }: CheckPanelProps) {
  const [label, setLabel] = useState('');
  const [stat, setStat] = useState('str');
  const [difficulty, setDifficulty] = useState('12');
  const [hidden, setHidden] = useState(false);
  const [secret, setSecret] = useState(false);
  const [excluded, setExcluded] = useState<string[]>([]); // de entrada tiran todos
  const chosen = characters.filter((c) => !excluded.includes(c.id));
  const dc = Number(difficulty);
  const ready = !!label.trim() && chosen.length > 0 && Number.isInteger(dc) && dc >= 1 && dc <= 40;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (ready && onRequest({ label, stat, difficulty: dc, hidden, secret, characterIds: chosen.map((c) => c.id) })) setLabel('');
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <input aria-label="Para qué es la tirada" placeholder="Saltar el foso, mentir al guardia…" maxLength={100} value={label} onChange={(e) => setLabel(e.target.value)} className={`${FIELD} flex-1 min-w-[12rem]`} />
          <select aria-label="Atributo" value={stat} onChange={(e) => setStat(e.target.value)} className={FIELD}>
            {Object.entries(STAT_LABELS).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm">Dificultad <input type="number" min={1} max={40} value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className={`${FIELD} w-16 text-center`} /></label>
        </div>
        <p className="text-xs text-parchment-700">Cada uno tira 1d20 y suma su atributo. Orientación: 8 fácil, 12 normal, 16 difícil, 20 muy difícil.</p>
        <div className="flex flex-wrap gap-2">
          {characters.map((c) => (
            <label key={c.id} className={`text-xs px-2 py-1 rounded-sm border cursor-pointer ${chosen.includes(c) ? 'border-gold-500 bg-stone-800' : 'border-stone-700 text-parchment-700'}`}>
              <input type="checkbox" checked={chosen.includes(c)} onChange={() => setExcluded(chosen.includes(c) ? [...excluded, c.id] : excluded.filter((id) => id !== c.id))} className="mr-1" />{c.name}
            </label>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />No enseñar la dificultad</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} />Que solo la vean quienes tiran</label>
        <button type="submit" disabled={!ready} className="btn-primary text-sm disabled:opacity-40">Pedir tirada</button>
      </form>
      <ErrorNotice message={error} onClose={onClearError} />
      {[...checks].reverse().map((c) => {
        const waiting = c.isOpen ? characters.filter((p) => c.characterIds.includes(p.id) && !c.rolls.some((r) => r.characterId === p.id)) : [];
        const seenBy = recipientNames(c.recipientIds, members);
        return (
          <section key={c.id} aria-label={`Tirada: ${c.label}`} className="border-t border-stone-700 pt-3 space-y-1">
            <div className="flex justify-between gap-2 text-sm">
              <p className="break-words min-w-0">{c.label} <span className="font-mono text-xs text-parchment-500">{checkTitle(c)}{c.hidden && ' (dificultad oculta)'}</span></p>
              {c.isOpen && <button onClick={() => onClose(c.id)} className="text-xs text-ember-400 hover:underline">Cerrar</button>}
            </div>
            {seenBy && <p className="text-xs text-parchment-700">Solo la ve {seenBy}</p>}
            <CheckResults check={c} />
            {waiting.length > 0 && <p className="text-xs text-parchment-700">Faltan: {waiting.map((p) => p.name).join(', ')}</p>}
          </section>
        );
      })}
    </div>
  );
}

'use client';

import { useState } from 'react';
import { useScrollToLatest } from '@/hooks/useScrollToLatest';
import { CombatLogEntry } from '@/lib/combatLog';
import { CombatParticipant } from '@/lib/types';
import { CombatBadge, CombatText, concerns, nameColor } from './CombatText';
import { ParticipantIcon } from './ParticipantIcon';

interface CombatFeedProps {
  entries: CombatLogEntry[];
  participants?: CombatParticipant[];
  /** Quien lo mira, si lucha: resalta lo suyo y puede quedarse solo con eso */
  me?: CombatParticipant;
}

/** Lo que ha pasado en el combate, por rondas y con lo último abajo, como el chat. Igual para jugadores y máster. */
export function CombatFeed({ entries, participants = [], me }: CombatFeedProps) {
  const [onlyMine, setOnlyMine] = useState(false);
  const { scroll, behind, toLatest } = useScrollToLatest<HTMLDivElement>(`${entries.length} ${entries[entries.length - 1]?.id}`);
  if (entries.length === 0) return null;

  // Un ataque de oportunidad no dice su ronda: es la de lo anterior
  const rounds: { round?: number; entries: CombatLogEntry[] }[] = [];
  for (const entry of entries) {
    const current = rounds[rounds.length - 1];
    if (!current || (entry.round !== undefined && entry.round !== current.round)) rounds.push({ round: entry.round ?? current?.round, entries: [] });
    if (!onlyMine || concerns(entry, me)) rounds[rounds.length - 1].entries.push(entry);
  }

  return (
    <section data-tour="combat-feed" aria-label="Registro del combate" className="relative bg-stone-800 border border-stone-700 rounded-sm">
      <header className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-stone-700 text-xs text-parchment-500">
        <span>Registro del combate</span>
        {me && (
          <label className="flex items-center gap-2 py-1 cursor-pointer">
            <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} className="accent-gold-500" /> Solo lo mío
          </label>
        )}
      </header>
      <div {...scroll} className="max-h-72 overflow-y-auto pb-2">
        {rounds.filter((r) => r.entries.length > 0).map((r) => (
          <div key={r.entries[0].id}>
            {r.round !== undefined && <h4 className="sticky top-0 z-10 bg-stone-800 px-3 py-1 font-mono text-xs text-gold-500">Ronda {r.round}</h4>}
            <ul>{r.entries.map((e) => <FeedLine key={e.id} entry={e} participants={participants} me={me} />)}</ul>
          </div>
        ))}
      </div>
      {behind && <button type="button" onClick={toLatest} className="absolute bottom-2 left-1/2 -translate-x-1/2 btn-secondary px-3 py-1 text-xs shadow-lg">▼ Ver lo último</button>}
    </section>
  );
}

function FeedLine({ entry: e, participants, me }: { entry: CombatLogEntry; participants: CombatParticipant[]; me?: CombatParticipant }) {
  const actor = participants.find((p) => p.id === e.actorId);
  const line = (
    <>
      <span className="w-5 shrink-0">{actor && <ParticipantIcon participant={actor} className={`w-5 h-5 ${nameColor(actor, me)}`} />}</span>
      <span className={`flex-1 min-w-0 break-words ${e.tone === 'miss' ? 'text-parchment-700' : 'text-parchment-300'}`}><CombatText text={e.text} participants={participants} me={me} /></span>
      <CombatBadge entry={e} />
    </>
  );
  const row = 'flex items-start gap-2 px-3 py-1.5';
  return (
    <li className={`text-sm border-l-2 ${concerns(e, me) ? 'border-gold-500 bg-gold-500/5' : 'border-transparent'}`}>
      {e.detail ? (
        <details>
          <summary title="Ver la tirada" className={`${row} cursor-pointer list-none hover:bg-stone-700/40 [&::-webkit-details-marker]:hidden`}>{line}</summary>
          <p className="pl-10 pr-3 pb-2 font-mono text-xs text-parchment-500 break-words">🎲 {e.detail}</p>
        </details>
      ) : <div className={row}>{line}</div>}
    </li>
  );
}

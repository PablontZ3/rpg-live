'use client';

import { useState } from 'react';
import { canInstall, useVoice } from '@/hooks/useVoice';
import { VoiceControls } from '@/components/shared/VoiceButton';
import { StoryBook } from '@/components/shared/StoryBook';
import { OlderButton } from '@/components/shared/OlderButton';
import { isPendingDecision, optionLabel, votersOf } from '@/lib/votes';
import { CampaignMember, GameEvent } from '@/lib/types';

interface StoryPanelProps {
  campaignId: string;
  campaignName: string;
  token: string;
  events: GameEvent[];
  members: CampaignMember[];
  userId: string;
  className?: string;
  /** Falta si no se puede votar, como en una campaña terminada */
  onVote?: (eventId: string, option: string) => void;
  onLoadOlder?: () => Promise<void>;
}

/** Lo que narra el máster: el último evento siempre a la vista y los anteriores plegados. */
export function StoryPanel({ campaignId, campaignName, token, events, members, userId, className = '', onVote, onLoadOlder }: StoryPanelProps) {
  const [showAll, setShowAll] = useState(false);
  const { on, engine, speaking, paused, toggle, sample, showSettings } = useVoice();
  if (events.length === 0) return null;
  const visible = showAll ? events : events.slice(0, 1);

  return (
    <section id="historia" aria-label="Historia" className={`panel mx-4 mb-4 p-4 border-gold-500 ${className}`}>
      <ul className="space-y-3 max-h-72 overflow-y-auto">
        {visible.map((event) => <StoryEvent key={event.id} event={event} members={members} userId={userId} onVote={onVote} />)}
        {showAll && onLoadOlder && <li><OlderButton label="Ver lo anterior a esto" onLoad={onLoadOlder} /></li>}
      </ul>
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs text-parchment-700">
        {events.length > 1 && (
          <button onClick={() => setShowAll(!showAll)} className="hover:text-parchment-300">
            {showAll ? '▼ Ver solo lo último' : onLoadOlder ? '▶ Ver toda la historia' : `▶ Ver lo anterior (${events.length - 1})`}
          </button>
        )}
        <StoryBook campaignId={campaignId} campaignName={campaignName} token={token} className="hover:text-parchment-300" />
        <VoiceControls className="hover:text-parchment-300" />
        {!speaking && !paused && <button onClick={() => sample({ text: events[0].text })} className="hover:text-parchment-300">🔊 Escuchar lo último</button>}
        {!on && <button onClick={toggle} className="text-gold-500 hover:text-parchment-300">Leérmelo siempre</button>}
        {on && engine === 'device' && canInstall() && <button onClick={() => showSettings(true)} className="hover:text-parchment-300">¿Quieres una mejora en la voz?</button>}
      </div>
    </section>
  );
}

function StoryEvent({ event, members, userId, onVote }: { event: GameEvent } & Pick<StoryPanelProps, 'members' | 'userId' | 'onVote'>) {
  const options: any[] = Array.isArray(event.options) ? event.options : [];
  const isPending = isPendingDecision(event);
  const mine = event.votes?.[userId];
  return (
    <li>
      <p className="text-parchment-100 whitespace-pre-line">{event.text}</p>
      {isPending && (
        <>
          <ul className="flex gap-2 flex-wrap mt-2">
            {options.map((opt, i) => {
              const label = optionLabel(opt);
              const voters = votersOf(event, label, members);
              return (
                <li key={i}>
                  <button
                    onClick={() => onVote?.(event.id, label)}
                    disabled={!onVote}
                    aria-pressed={mine === label}
                    className={`text-left px-3 py-2 rounded-sm border text-sm ${mine === label ? 'border-gold-500 bg-gold-500/10 text-gold-500' : 'border-stone-600 bg-stone-800 text-parchment-300 hover:border-gold-500'}`}
                  >
                    {mine === label && '✓ '}{label}
                    {voters.length > 0 && <span className="block text-xs text-parchment-500">{voters.join(', ')}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-parchment-700 mt-2">Toca la que prefieras; puedes cambiarla. El resultado lo decide el Máster.</p>
        </>
      )}
      {event.resolution && <p className="text-sm text-arcane-400 mt-1">Resultado: {event.resolution}</p>}
      {event.cancelled && <p className="text-sm text-parchment-700 mt-1">El Máster ha retirado esta decisión.</p>}
    </li>
  );
}

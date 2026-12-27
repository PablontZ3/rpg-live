'use client';

import { useState } from 'react';
import { OlderButton } from '@/components/shared/OlderButton';
import { GameEvent } from '@/lib/types';

/** Lo que narra el máster: el último evento siempre a la vista y los anteriores plegados. */
export function StoryPanel({ events, onLoadOlder }: { events: GameEvent[]; onLoadOlder?: () => Promise<void> }) {
  const [showAll, setShowAll] = useState(false);
  if (events.length === 0) return null;
  const visible = showAll ? events : events.slice(0, 1);

  return (
    <section aria-label="Historia" className="panel mx-4 mb-4 p-4 border-gold-500">
      <ul className="space-y-3 max-h-72 overflow-y-auto">
        {visible.map((event) => <StoryEvent key={event.id} event={event} />)}
        {showAll && onLoadOlder && <li><OlderButton label="Ver lo anterior a esto" onLoad={onLoadOlder} /></li>}
      </ul>
      {events.length > 1 && (
        <button onClick={() => setShowAll(!showAll)} className="text-xs text-parchment-700 hover:text-parchment-300 mt-2">
          {showAll ? '▼ Ver solo lo último' : onLoadOlder ? '▶ Ver toda la historia' : `▶ Ver lo anterior (${events.length - 1})`}
        </button>
      )}
    </section>
  );
}

function StoryEvent({ event }: { event: GameEvent }) {
  const options: any[] = Array.isArray(event.options) ? event.options : [];
  const isPending = event.type === 'DECISION' && !event.resolution;
  return (
    <li>
      <p className="text-parchment-100 whitespace-pre-line">{event.text}</p>
      {isPending && (
        <>
          <div className="flex gap-2 flex-wrap mt-2">
            {options.map((opt, i) => (
              <span key={i} className="px-3 py-1 bg-stone-800 rounded-sm text-sm text-parchment-500">
                {typeof opt === 'string' ? opt : opt.label}
              </span>
            ))}
          </div>
          <p className="text-xs text-parchment-700 mt-2">El resultado lo decide el Máster.</p>
        </>
      )}
      {event.resolution && <p className="text-sm text-arcane-400 mt-1">Resultado: {event.resolution}</p>}
    </li>
  );
}

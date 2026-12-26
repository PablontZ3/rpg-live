'use client';

import { useState } from 'react';
import { ChatMessage, DiceRollResult } from '@/lib/types';

type Channel = ChatMessage['channel'];

const CHANNEL_NAMES: Record<Channel, string> = {
  GLOBAL: 'Global',
  GROUP: 'Grupo',
  COMBAT: 'Combate',
  MASTER_PRIVATE: 'Privado',
};

interface ChatPanelProps {
  messages: ChatMessage[];
  rolls?: DiceRollResult[];
  channels: Channel[]; // canales en los que puede escribir quien lo usa
  error?: string | null; // p. ej. un comando de dados mal escrito
  // `false` si no se ha podido enviar: el texto se queda escrito
  onSend: (channel: Channel, text: string) => boolean;
  onRoll: (command: string) => boolean;
}

/** Chat de la campaña, compartido por jugador y máster. "/d20" tira un dado en vez de enviar texto. */
export function ChatPanel({ messages, rolls = [], channels, error, onSend, onRoll }: ChatPanelProps) {
  const [draft, setDraft] = useState('');
  const [channel, setChannel] = useState<Channel>('GROUP');

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    const sent = text.startsWith('/') ? onRoll(text) : onSend(channel, text);
    if (sent) setDraft('');
  }

  return (
    <div className="flex flex-col">
      {/* column-reverse deja a la vista lo último que se ha dicho */}
      <div className="overflow-y-auto mb-3 max-h-72 flex flex-col-reverse">
        <div className="space-y-2">
          {messages.map((m) => (
            <p key={m.id} className={`text-sm break-words ${m.channel === 'MASTER_PRIVATE' ? 'text-gold-400' : 'text-parchment-300'}`}>
              <span className="text-parchment-700">[{CHANNEL_NAMES[m.channel]}]</span>{' '}
              <strong className="text-parchment-100">{m.character?.name ?? m.author?.displayName ?? 'Alguien'}:</strong> {m.text}
            </p>
          ))}
          {rolls.map((r, i) => (
            <p key={i} className="text-sm text-gold-500 font-mono">
              🎲 {r.expression}: {r.result} {r.rolledBy ? (String(r.rolledBy).startsWith('→') ? r.rolledBy : `(${r.rolledBy})`) : ''}
            </p>
          ))}
          {messages.length === 0 && rolls.length === 0 && <p className="text-sm text-parchment-700">Todavía no hay mensajes.</p>}
        </div>
      </div>
      {error && <p className="text-ember-400 text-xs mb-2">{error}</p>}
      <form onSubmit={submit} className="flex gap-2 flex-wrap">
        <select
          aria-label="Canal"
          value={channel}
          onChange={(e) => setChannel(e.target.value as Channel)}
          className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-2 text-sm"
        >
          {channels.map((c) => <option key={c} value={c}>{c === 'MASTER_PRIVATE' ? 'Privado al máster' : CHANNEL_NAMES[c]}</option>)}
        </select>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Mensaje o /d20…"
          className="flex-1 min-w-[11rem] bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-sm"
        />
        <button type="submit" className="btn-secondary text-sm">Enviar</button>
      </form>
    </div>
  );
}

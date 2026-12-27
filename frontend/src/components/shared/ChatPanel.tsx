'use client';

import { useState } from 'react';
import { useScrollToLatest } from '@/hooks/useScrollToLatest';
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
  /** Solo el máster: a qué jugadores puede contestar en privado */
  privateTo?: { userId: string; name: string }[];
  /** Ocupa todo el alto de su sección, que debe ser `flex flex-col` */
  fill?: boolean;
  error?: string | null; // p. ej. un comando de dados mal escrito
  // `false` si no se ha podido enviar: el texto se queda escrito
  onSend: (channel: Channel, text: string, recipientId?: string) => boolean;
  onRoll: (command: string) => boolean;
}

/** Chat de la campaña, compartido por jugador y máster. "/d20" tira un dado en vez de enviar texto. */
export function ChatPanel({ messages, rolls = [], channels, privateTo, fill = false, error, onSend, onRoll }: ChatPanelProps) {
  const [draft, setDraft] = useState('');
  const [channel, setChannel] = useState<Channel>('GROUP');
  const [recipientId, setRecipientId] = useState('');
  // Si se va el elegido, no se cambia por otro: el mensaje privado acabaría en manos de quien no toca
  const recipient = privateTo?.find((p) => p.userId === recipientId);
  const needsRecipient = channel === 'MASTER_PRIVATE' && !!privateTo && !recipient && !draft.trim().startsWith('/');

  // Mensajes y tiradas, en el orden en que ocurrieron
  const entries = [
    ...messages.map((m) => ({ at: m.createdAt, node: <MessageLine key={m.id} message={m} /> })),
    ...rolls.map((r, i) => ({ at: r.createdAt, node: <RollLine key={r.id ?? `${r.createdAt}-${i}`} roll={r} /> })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  const last = entries[entries.length - 1];
  const scroll = useScrollToLatest<HTMLDivElement>(`${entries.length} ${last?.at}`);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || needsRecipient) return;
    const sent = text.startsWith('/') ? onRoll(text) : onSend(channel, text, channel === 'MASTER_PRIVATE' ? recipient?.userId : undefined);
    if (sent) setDraft('');
  }

  return (
    <div className={`flex flex-col ${fill ? 'grow min-h-0' : ''}`}>
      <div {...scroll} aria-label="Mensajes" className={`overflow-y-auto mb-3 max-h-72 space-y-2 ${fill ? 'lg:max-h-none lg:basis-72 lg:grow lg:min-h-0' : ''}`}>
        {entries.map((e) => e.node)}
        {entries.length === 0 && <p className="text-sm text-parchment-700">Todavía no hay mensajes.</p>}
      </div>
      {error && <p role="alert" className="text-ember-400 text-xs mb-2">{error}</p>}
      <form onSubmit={submit} className="flex gap-2 flex-wrap">
        <select
          aria-label="Canal"
          value={channel}
          onChange={(e) => setChannel(e.target.value as Channel)}
          className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-2 text-sm"
        >
          {channels.map((c) => <option key={c} value={c}>{c === 'MASTER_PRIVATE' ? (privateTo ? 'Privado a un jugador' : 'Privado al máster') : CHANNEL_NAMES[c]}</option>)}
        </select>
        {channel === 'MASTER_PRIVATE' && privateTo && (
          <select aria-label="Para quién" value={recipient?.userId ?? ''} onChange={(e) => setRecipientId(e.target.value)} className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-2 text-sm max-w-[10rem]">
            <option value="">¿A quién?</option>
            {privateTo.map((p) => <option key={p.userId} value={p.userId}>{p.name}</option>)}
          </select>
        )}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={2000}
          placeholder="Mensaje o /d20…"
          className="flex-1 min-w-[11rem] bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-sm"
        />
        <button type="submit" disabled={needsRecipient} className="btn-secondary text-sm disabled:opacity-40">Enviar</button>
      </form>
    </div>
  );
}

function MessageLine({ message: m }: { message: ChatMessage }) {
  return (
    <p className={`text-sm break-words ${m.channel === 'MASTER_PRIVATE' ? 'text-gold-400' : 'text-parchment-300'}`}>
      <span className="text-parchment-700">[{CHANNEL_NAMES[m.channel]}{m.recipient ? ` a ${m.recipient.displayName}` : ''}]</span>{' '}
      <strong className="text-parchment-100">{m.character?.name ?? m.author?.displayName ?? 'Alguien'}:</strong> {m.text}
    </p>
  );
}

function RollLine({ roll }: { roll: DiceRollResult }) {
  return <p className="text-sm text-gold-500 font-mono break-words">🎲 {roll.expression}: {roll.result} {rollAuthor(roll)}</p>;
}

/** Quién ha tirado y, si no es para todos, quién lo ve */
export function rollAuthor(r: DiceRollResult): string {
  const secret = r.visibility === 'master_only' ? ', solo máster' : r.targetName ? `, solo para ${r.targetName}` : r.visibility === 'player_only' ? ', privada' : '';
  if (!r.rolledBy) return '';
  return r.rolledBy.startsWith('→') ? r.rolledBy : `(${r.rolledBy}${secret})`;
}

'use client';

import { Fragment, useState } from 'react';
import { useScrollToLatest } from '@/hooks/useScrollToLatest';
import { OlderButton } from './OlderButton';
import { CharacterPortrait } from './CharacterPortrait';
import { colorOf, useCustomization } from '@/lib/customization';
import { AudienceSelect } from './AudienceSelect';
import { Audience } from '@/lib/scenes';
import type { TypingTo } from '@/lib/masterTyping';
import { ChatMessage, DiceRollResult } from '@/lib/types';

type Channel = ChatMessage['channel'];

const CHANNEL_NAMES: Record<Channel, string> = {
  GLOBAL: 'Global',
  GROUP: 'Grupo',
  COMBAT: 'Combate',
  MASTER_PRIVATE: 'Privado',
};

/** Qué tiradas se mezclan con los mensajes. Las de combate no tienen `id`: ya salen en su registro */
type RollFilter = 'all' | 'manual' | 'none';
const ROLL_FILTER_KEY = 'rpg_chat_rolls';

/** Lo que acompaña a un mensaje. Los jugadores no mandan nada de esto */
export interface MessageOptions {
  recipientId?: string;
  speaker?: string;
  audience?: Audience;
}

const OTHER_SPEAKER = '…'; // en la lista: escribir otro nombre

interface ChatPanelProps {
  messages: ChatMessage[];
  /** Quien lo lee: lo suyo sale a la derecha */
  userId?: string | null;
  rolls?: DiceRollResult[];
  channels: Channel[]; // canales en los que puede escribir quien lo usa
  /** Solo el máster: a qué jugadores puede contestar en privado */
  privateTo?: { userId: string; name: string }[];
  /** Solo el máster: los personajes por los que puede hablar */
  speakers?: string[];
  /** Solo el máster, con el grupo separado: cómo se llama la otra escena */
  scene?: string | null;
  /** Solo el máster: quiénes recibieron un mensaje que no era para todos */
  describeRecipients?: (message: ChatMessage) => string | null;
  /** Ocupa todo el alto de su sección, que debe ser `flex flex-col` */
  fill?: boolean;
  error?: string | null; // p. ej. un comando de dados mal escrito
  // `false` si no se ha podido enviar: el texto se queda escrito
  /** Si queda algo anterior, cómo pedirlo */
  onLoadOlder?: () => Promise<void>;
  onSend: (channel: Channel, text: string, options: MessageOptions) => boolean;
  onRoll: (command: string) => boolean;
  /** Solo el máster: avisa a quien vaya a leerlo de que está escribiendo; `false` si lo ha borrado */
  onTyping?: (writing: boolean, to?: TypingTo) => void;
}

/** Chat de la campaña, compartido por jugador y máster. "/d20" o "/3d8+2" tiran dados en vez de enviar texto. */
export function ChatPanel({ messages, userId, rolls = [], channels, privateTo, speakers, scene, describeRecipients, fill = false, error, onLoadOlder, onSend, onRoll, onTyping }: ChatPanelProps) {
  const [draft, setDraft] = useState('');
  const [channel, setChannel] = useState<Channel>('GROUP');
  const [recipientId, setRecipientId] = useState('');
  // Si se va el elegido, no se cambia por otro: el mensaje privado acabaría en manos de quien no toca
  const recipient = privateTo?.find((p) => p.userId === recipientId);
  const needsRecipient = channel === 'MASTER_PRIVATE' && !!privateTo && !recipient && !draft.trim().startsWith('/');

  const [speaker, setSpeaker] = useState(''); // '' = habla él mismo
  const [customSpeaker, setCustomSpeaker] = useState('');
  const speaksAs = (speaker === OTHER_SPEAKER ? customSpeaker : speaker).trim();
  const needsSpeaker = speaker === OTHER_SPEAKER && !speaksAs && !draft.trim().startsWith('/');
  const [audience, setAudience] = useState<Audience>('all');

  const [rollFilter, setRollFilter] = useState<RollFilter>(() => (localStorage.getItem(ROLL_FILTER_KEY) as RollFilter | null) ?? 'manual');
  function filterRolls(value: RollFilter) {
    setRollFilter(value);
    localStorage.setItem(ROLL_FILTER_KEY, value);
  }
  const shownRolls = rollFilter === 'none' ? [] : rolls.filter((r) => rollFilter === 'all' || r.id);

  // Mensajes y tiradas, en el orden en que ocurrieron
  const entries = [
    ...messages.map((message) => ({ at: message.createdAt, message, roll: undefined })),
    ...shownRolls.map((roll) => ({ at: roll.createdAt, roll, message: undefined })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  const last = entries[entries.length - 1];
  const { scroll, behind, toLatest } = useScrollToLatest<HTMLDivElement>(`${entries.length} ${last?.at}`);

  function write(text: string) {
    setDraft(text);
    const isMessage = !!text.trim() && !text.trim().startsWith('/') && (channel !== 'MASTER_PRIVATE' || !!recipient);
    onTyping?.(isMessage, channel === 'MASTER_PRIVATE' ? { recipientId: recipient?.userId } : channel === 'GROUP' && scene ? { audience } : undefined);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || needsRecipient || needsSpeaker) return;
    const sent = text.startsWith('/') ? onRoll(text) : onSend(channel, text, {
      recipientId: channel === 'MASTER_PRIVATE' ? recipient?.userId : undefined,
      speaker: speaksAs || undefined,
      audience: channel === 'GROUP' && scene ? audience : undefined,
    });
    if (!sent) return;
    setDraft('');
    if (text.startsWith('/') && rollFilter === 'none') filterRolls('manual'); // quien tira quiere ver qué ha salido
  }

  return (
    <div data-tour="chat" className={`flex flex-col ${fill ? 'grow min-h-0' : ''}`}>
      {rolls.length > 0 && (
        <label className="mb-2 flex items-center justify-end gap-2 text-xs text-parchment-500">
          Tiradas
          <select value={rollFilter} onChange={(e) => filterRolls(e.target.value as RollFilter)} className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1">
            <option value="all">Ver todas</option>
            <option value="manual">Ocultar las de combate</option>
            <option value="none">Ocultar todas</option>
          </select>
        </label>
      )}
      <div className={`relative mb-3 flex flex-col ${fill ? 'lg:basis-72 lg:grow lg:min-h-0' : ''}`}>
      <div {...scroll} aria-label="Mensajes" className={`overflow-y-auto pr-1 ${fill ? 'max-h-96 lg:max-h-none lg:h-0 lg:grow' : 'max-h-[28rem]'}`}>
        {onLoadOlder && <OlderButton label="▲ Ver mensajes anteriores" onLoad={onLoadOlder} />}
        {entries.map((e, i) => {
          const before = entries[i - 1];
          const newDay = !!before && dayOf(before.at) !== dayOf(e.at);
          return (
            <Fragment key={e.message?.id ?? e.roll?.id ?? `${e.at}-${i}`}>
              {newDay && <p className="my-3 text-center text-xs text-parchment-700">{dayOf(e.at)}</p>}
              {e.roll && <RollLine roll={e.roll} />}
              {e.message && <MessageBubble message={e.message} own={!!userId && e.message.authorId === userId} follows={!newDay && !!before?.message && continues(before.message, e.message)} recipients={describeRecipients?.(e.message)} />}
            </Fragment>
          );
        })}
        {entries.length === 0 && <p className="text-sm text-parchment-700">Todavía no hay mensajes.</p>}
      </div>
      {behind && <button type="button" onClick={toLatest} className="absolute bottom-2 left-1/2 -translate-x-1/2 btn-secondary px-3 py-1 text-xs shadow-lg">▼ Mensajes nuevos</button>}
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
        {channel === 'GROUP' && scene && <AudienceSelect scene={scene} value={audience} onChange={setAudience} />}
        {speakers && (
          <select aria-label="Hablas como" value={speaker} onChange={(e) => setSpeaker(e.target.value)} className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-2 text-sm max-w-[11rem]">
            <option value="">Hablas tú</option>
            {/* El elegido sigue en la lista aunque ya no esté: si no, hablaría otro sin avisar */}
            {[...new Set([...speakers, ...(speaker && speaker !== OTHER_SPEAKER ? [speaker] : [])])].map((name) => <option key={name} value={name}>Como {name}</option>)}
            <option value={OTHER_SPEAKER}>Con otro nombre…</option>
          </select>
        )}
        {speaker === OTHER_SPEAKER && <input aria-label="Nombre de quien habla" placeholder="¿Quién habla?" maxLength={60} value={customSpeaker} onChange={(e) => setCustomSpeaker(e.target.value)} className="w-36 bg-stone-800 border border-stone-600 rounded-sm px-2 py-2 text-sm" />}
        {/* Juntos: si no caben en la fila, bajan los dos */}
        <div className="flex flex-1 gap-2 min-w-[16.5rem] 2xl:min-w-[14rem]">
        <input
          value={draft}
          onChange={(e) => write(e.target.value)}
          maxLength={2000}
          placeholder="Mensaje o /d20…"
          className="flex-1 min-w-0 bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-sm"
        />
        <button type="submit" disabled={needsRecipient || needsSpeaker} className="btn-secondary text-sm disabled:opacity-40">Enviar</button>
        </div>
      </form>
    </div>
  );
}

const dayOf = (at: string) => new Date(at).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const hourOf = (at: string) => new Date(at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

const SAME_TALK_MS = 5 * 60_000;

/** Sigue hablando el mismo y a los mismos: no hace falta repetir quién es */
function continues(before: ChatMessage, m: ChatMessage): boolean {
  const key = (x: ChatMessage) => [x.authorId, x.characterId, x.speaker, x.channel, x.recipient?.displayName, ...(x.recipientIds ?? [])].join('|');
  return key(before) === key(m) && Date.parse(m.createdAt) - Date.parse(before.createdAt) < SAME_TALK_MS;
}

function MessageBubble({ message: m, own, follows, recipients }: { message: ChatMessage; own: boolean; follows: boolean; recipients?: string | null }) {
  const options = useCustomization();
  const name = m.speaker ?? m.character?.name ?? m.author?.displayName ?? 'Alguien';
  const isPrivate = m.channel === 'MASTER_PRIVATE';
  // «Grupo» es lo normal: solo se dice el canal cuando es otro
  const channel = isPrivate ? `🔒 Privado${m.recipient ? ` a ${m.recipient.displayName}` : ' al máster'}` : [m.channel === 'GROUP' ? null : CHANNEL_NAMES[m.channel], recipients && `solo ${recipients}`].filter(Boolean).join(' · ');
  // Un personaje del máster habla dentro de la historia: se distingue de lo que dice la gente
  const look = isPrivate ? 'border-gold-600 bg-gold-900/40' : m.speaker ? 'border-ember-600 bg-ember-900/30' : own ? 'border-arcane-700 bg-arcane-900/70' : 'border-stone-700 bg-stone-800';
  return (
    <div className={`flex gap-2 ${follows ? 'mt-1' : 'mt-3 first:mt-0'} ${own ? 'flex-row-reverse' : ''}`}>
      <div className="w-8 shrink-0">{!follows && <CharacterPortrait character={m.character ?? { name }} className="w-8 h-8" />}</div>
      <div className={`min-w-0 max-w-[82%] flex flex-col ${own ? 'items-end' : 'items-start'}`}>
        {!follows && (
          <p className={`mb-0.5 flex flex-wrap items-baseline gap-x-2 text-xs text-parchment-700 ${own ? 'justify-end' : ''}`}>
            <strong className="text-sm text-parchment-100" style={m.character ? { color: colorOf(options, m.character) } : undefined}>{name}</strong>
            {channel && <span className={isPrivate ? 'text-gold-400' : ''}>{channel}</span>}
            <time dateTime={m.createdAt}>{hourOf(m.createdAt)}</time>
          </p>
        )}
        <p className={`max-w-full whitespace-pre-wrap break-words rounded-md border px-3 py-1.5 text-sm leading-relaxed text-parchment-100 ${look}`}>{m.speaker ? `«${m.text}»` : m.text}</p>
      </div>
    </div>
  );
}

function RollLine({ roll }: { roll: DiceRollResult }) {
  return (
    <p className="my-2 mx-auto w-fit max-w-full rounded-sm border border-stone-700 px-3 py-1 text-center text-xs text-parchment-500 break-words">
      🎲 {roll.expression}: <strong className="font-mono text-sm text-gold-500">{roll.result}</strong> {rollAuthor(roll)}
    </p>
  );
}

/** Quién ha tirado y, si no es para todos, quién lo ve */
export function rollAuthor(r: DiceRollResult): string {
  const secret = r.visibility === 'master_only' ? ', solo máster' : r.targetName ? `, solo para ${r.targetName}` : r.visibility === 'player_only' ? ', privada' : '';
  if (!r.rolledBy) return '';
  return r.rolledBy.startsWith('→') ? r.rolledBy : `(${r.rolledBy}${secret})`;
}

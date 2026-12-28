'use client';

import { useEffect, useRef, useState } from 'react';
import { participantEntity, participantName } from '@/lib/combat';
import { CombatLogEntry } from '@/lib/combatLog';
import { PACES, Pace, savePace, savedPace } from '@/lib/combatPace';
import { CombatParticipant } from '@/lib/types';
import { CombatBadge, CombatText, concerns, nameColor } from './CombatText';
import { ParticipantIcon } from './ParticipantIcon';

interface CombatNowProps {
  entries: CombatLogEntry[];
  participants: CombatParticipant[];
  current?: CombatParticipant;
  me?: CombatParticipant;
  /** Se están enseñando turnos que llegaron juntos */
  replay: { turn: number; of: number } | null;
  onSkip: () => void;
}

/** Lo que acaba de pasar, en grande. Los turnos de los enemigos pasan por aquí de uno en uno */
export function CombatNow({ entries, participants, current, me, replay, onSkip }: CombatNowProps) {
  const [pace, setPace] = useState<Pace>(savedPace);
  const myTurn = !!me && !replay && current?.id === me.id;
  const beat = entries[entries.length - 1]?.beat;
  const latest = beat ? entries.filter((e) => e.beat === beat) : [];
  const main = [...latest].reverse().find((e) => e.badge) ?? latest[latest.length - 1];
  const actor = participants.find((p) => p.id === main?.actorId);

  return (
    <div className="space-y-2">
      <div data-tour="combat-now" className="border border-stone-600 rounded-sm bg-stone-800 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-1.5 border-b border-stone-700 text-xs text-parchment-500">
          <span aria-live="polite">{replay ? `Turno ${replay.turn} de ${replay.of}` : 'Lo último'}</span>
          {replay
            ? <button type="button" onClick={onSkip} className="btn-secondary px-3 py-1 text-xs">Saltar ▸▸</button>
            : (
              <label className="flex items-center gap-2">
                Ritmo
                <select value={pace} onChange={(e) => { setPace(e.target.value as Pace); savePace(e.target.value as Pace); }} className="bg-stone-900 border border-stone-600 rounded-sm px-2 py-1">
                  {PACES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </label>
            )}
        </div>
        {/* Alto fijo para lo habitual: si cambiara con cada turno, el mapa de debajo daría saltos */}
        <div role="status" className="flex items-center gap-3 px-3 py-2 min-h-[5.5rem]">
          {actor && <ParticipantIcon participant={actor} className={`w-10 h-10 shrink-0 ${nameColor(actor, me)}`} />}
          <div className="flex-1 min-w-0 space-y-0.5 leading-snug">
            {latest.length === 0 && <p className="text-parchment-500">Turno de {participantName(current)}.</p>}
            {latest.map((e) => <p key={e.id} className={e === main ? 'text-base text-parchment-100 line-clamp-4' : 'text-xs text-parchment-500'}><CombatText text={e.text} participants={participants} me={me} /></p>)}
          </div>
          {main && <CombatBadge entry={main} big />}
        </div>
      </div>
      {me && <Meanwhile entries={entries} me={me} myTurn={myTurn} />}
    </div>
  );
}

/** Al llegarle el turno: qué le ha pasado a él, y quién ha caído, desde el anterior */
function Meanwhile({ entries, me, myTurn }: { entries: CombatLogEntry[]; me: CombatParticipant; myTurn: boolean }) {
  const hp = participantEntity(me)?.currentHp ?? 0;
  const before = useRef<{ id: number; hp: number } | null>(null); // cómo acabó su último turno
  const [recap, setRecap] = useState<{ hits: CombatLogEntry[]; fallen: string[]; from: number | null; to: number } | null>(null);

  useEffect(() => {
    if (!myTurn) return setRecap(null);
    // Recién entrado no se sabe cómo acabó: desde lo último que hizo
    const since = before.current?.id ?? [...entries].reverse().find((e) => e.actorId === me.id)?.id ?? 0;
    const missed = entries.filter((e) => e.id > since);
    if (missed.length === 0) return;
    setRecap({
      hits: missed.filter((e) => e.actorId !== me.id && concerns(e, me)),
      fallen: [...new Set(missed.flatMap((e) => e.down ?? []))],
      from: before.current?.hp ?? null,
      to: hp,
    });
  }, [myTurn]);
  useEffect(() => {
    if (myTurn) before.current = { id: entries[entries.length - 1]?.id ?? 0, hp };
  }, [myTurn, entries, hp]);

  if (!recap) return null;
  const { hits, fallen, from, to } = recap;
  return (
    <div className="border-l-2 border-gold-500 bg-gold-500/5 rounded-sm px-3 py-2 text-sm text-parchment-300">
      <p className="text-gold-500">Desde tu último turno{from !== null && from !== to && <span className="font-mono"> · Vida {from} → {to}</span>}</p>
      {hits.length === 0 && <p>Nadie ha ido a por ti.</p>}
      <ul>{hits.map((e) => <li key={e.id} className="flex items-start justify-between gap-2 py-0.5"><span className="min-w-0 line-clamp-2">{e.text}</span><CombatBadge entry={e} /></li>)}</ul>
      {fallen.length > 0 && <p>Han caído: {fallen.join(', ')}.</p>}
    </div>
  );
}

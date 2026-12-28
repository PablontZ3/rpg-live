'use client';

import { useState } from 'react';
import { isStanding, participantName, sameSide } from '@/lib/combat';
import { CombatParticipant } from '@/lib/types';

interface CheerControlsProps {
  actor: CombatParticipant;
  participants: CombatParticipant[];
  round: number;
  onCheer: (allyId: string) => void;
}

/** Lo que le queda a quien ya no tira para levantarse: animar a un compañero, una vez por ronda */
export function CheerControls({ actor, participants, round, onCheer }: CheerControlsProps) {
  const allies = participants.filter((p) => p.id !== actor.id && sameSide(actor, p) && isStanding(p));
  const [allyId, setAllyId] = useState('');
  const ally = allies.find((p) => p.id === allyId) ?? allies[0];
  if (!ally) return null;
  const used = actor.cheeredRound === round;
  return (
    <div className="border border-arcane-600 rounded-sm p-3 space-y-2">
      <p className="text-sm text-parchment-300">Ya no puedes levantarte solo, pero aún te oyen: anima a un compañero y acertará mejor en su próximo turno.</p>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="A quién animar" disabled={used} value={ally.id} onChange={(e) => setAllyId(e.target.value)} className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm">
          {allies.map((p) => <option key={p.id} value={p.id}>{participantName(p)}</option>)}
        </select>
        <button disabled={used} onClick={() => onCheer(ally.id)} className="btn-primary text-sm disabled:opacity-40">Animar</button>
        {used && <span className="text-xs text-parchment-700">Podrás otra vez en la próxima ronda.</span>}
      </div>
    </div>
  );
}

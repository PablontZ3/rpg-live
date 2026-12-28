'use client';

import { useState } from 'react';
import { isStanding, participantName, sameSide } from '@/lib/combat';
import { CombatParticipant } from '@/lib/types';

interface GuardControlsProps {
  actor: CombatParticipant;
  participants: CombatParticipant[];
  onGuard: (allyId?: string) => void;
}

/** La acción principal sin atacar: defenderse o proteger a un aliado */
export function GuardControls({ actor, participants, onGuard }: GuardControlsProps) {
  const allies = participants.filter((p) => p.id !== actor.id && sameSide(actor, p) && isStanding(p));
  const [allyId, setAllyId] = useState('');
  const ally = allies.find((p) => p.id === allyId) ?? allies[0];
  const used = actor.usedMainAction;

  return (
    <div data-tour="guard" className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <button disabled={used} onClick={() => onGuard()} className="btn-secondary text-xs disabled:opacity-40">🛡 Defenderse</button>
        {ally && (
          <>
            <button disabled={used} onClick={() => onGuard(ally.id)} className="btn-secondary text-xs disabled:opacity-40">Proteger a</button>
            <select aria-label="A quién proteger" disabled={used} value={ally.id} onChange={(e) => setAllyId(e.target.value)} className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-xs">
              {allies.map((p) => <option key={p.id} value={p.id}>{participantName(p)}</option>)}
            </select>
          </>
        )}
      </div>
      <p className="text-xs text-parchment-700">Gastan tu acción principal. Defenderse: mitad de daño. Proteger: te colocas a su lado y recibes los golpes que le dirijan, salvo los de área. Hasta tu próximo turno.</p>
    </div>
  );
}

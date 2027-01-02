'use client';

import { useState } from 'react';
import { distanceBetween, isStanding, participantName, sameSide } from '@/lib/combat';
import { CombatParticipant } from '@/lib/types';

interface RetreatControlProps {
  me: CombatParticipant;
  participants: CombatParticipant[];
  onRetreat: () => void;
}

/** Dejar el combate en tu turno. Las condiciones son las de backend/src/combat/combat-objectives.service.ts:assertCanRetreat */
export function RetreatControl({ me, participants, onRetreat }: RetreatControlProps) {
  const [asking, setAsking] = useState(false);
  const beside = participants.find((p) => isStanding(p) && !sameSide(me, p) && p.posX !== null && distanceBetween(me, p) <= 1);
  const others = participants.filter((p) => p.character && p.id !== me.id);
  const reason = me.usedMainAction ? 'Para retirarte hace falta tu acción principal.' : beside ? `Para retirarte, aléjate antes de ${participantName(beside)}.` : null;

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button onClick={() => setAsking(true)} disabled={!!reason} className="btn-secondary text-xs disabled:opacity-40">Retirarte del combate</button>
      {reason && <span className="text-xs text-parchment-700">{reason}</span>}
      {asking && !reason && (
        <div role="dialog" aria-modal="true" aria-label="Retirarte del combate" className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="panel w-full max-w-sm p-6 space-y-4">
            <h3 className="text-lg text-gold-500">¿Dejas el combate?</h3>
            <p className="text-sm text-parchment-300">Sales con la vida que tienes y no ganas la experiencia de este combate. Solo el máster puede volver a meterte.</p>
            {others.length === 0
              ? <p className="text-sm text-ember-400">No queda nadie más del grupo luchando: el combate termina sin vencedor.</p>
              : !others.some(isStanding) && <p className="text-sm text-ember-400">Tus compañeros han caído y se quedan ahí: contará como derrota.</p>}
            <div className="flex gap-2">
              <button onClick={() => setAsking(false)} className="flex-1 btn-secondary">Seguir luchando</button>
              <button onClick={() => { setAsking(false); onRetreat(); }} className="flex-1 px-3 py-2 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20">Retirarme</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

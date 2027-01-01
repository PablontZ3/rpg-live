'use client';

import { useEffect, useState } from 'react';
import { CheckResults, CheckTitle } from '@/components/shared/CheckResults';
import { ErrorNotice } from '@/components/shared/Notices';
import { EdgeNote } from '@/components/shared/Proficiencies';
import { edgeOn, useEdgeSources } from '@/lib/proficiencies';
import { AbilityCheck, Character } from '@/lib/types';

interface CheckNoticeProps {
  checks: AbilityCheck[];
  character: Character;
  combatId?: string; // el combate en el que lucha
  error: string | null;
  onClearError: () => void;
  onRoll: (checkId: string) => void;
}

/** Las tiradas que el máster pide a este personaje, en todas las pestañas. El modificador lo suma el servidor */
export function CheckNotice({ checks, character, combatId, error, onClearError, onRoll }: CheckNoticeProps) {
  const characterId = character.id;
  const sources = useEdgeSources()(character);
  const [closed, setClosed] = useState<string[]>([]);
  // Al empezar a luchar, los resultados de antes se retiran solos: empujaban hacia abajo los botones del turno
  useEffect(() => {
    if (combatId) setClosed((ids) => [...ids, ...checks.filter((c) => !c.isOpen).map((c) => c.id)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al empezar: las tiradas que se pidan luchando sí se ven
  }, [combatId]);
  const mine = checks.filter((c) => c.characterIds.includes(characterId) && !closed.includes(c.id));
  if (mine.length === 0) return null;

  return (
    <div className="mx-4 mb-4 space-y-3">
      {mine.map((c) => {
        const rolled = c.rolls.some((r) => r.characterId === characterId);
        const canRoll = c.isOpen && !rolled;
        return (
          <section key={c.id} aria-label={`Tirada: ${c.label}`} className={`panel p-4 space-y-3 ${canRoll ? 'border-gold-500' : ''}`}>
            <div className="flex justify-between gap-3">
              <p className="break-words min-w-0">{c.label} <span className="font-mono text-xs text-parchment-500"><CheckTitle check={c} /></span></p>
              {!canRoll && <button onClick={() => setClosed([...closed, c.id])} aria-label="Cerrar" className="text-parchment-500 hover:text-parchment-300 text-xl leading-none">×</button>}
            </div>
            {canRoll && <p className="empty:hidden"><EdgeNote result={edgeOn(sources, c.proficiencyId, c.edges?.[characterId])} /></p>}
            {canRoll && <button onClick={() => onRoll(c.id)} className="btn-primary">🎲 Tirar</button>}
            {!c.isOpen && !rolled && <p className="text-sm text-parchment-500">El máster la ha cerrado sin tu tirada.</p>}
            <CheckResults check={c} />
          </section>
        );
      })}
      <ErrorNotice message={error} onClose={onClearError} />
    </div>
  );
}

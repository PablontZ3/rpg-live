'use client';

import { useEffect, useState } from 'react';
import { CheckResults, CheckTitle } from '@/components/shared/CheckResults';
import { ErrorNotice } from '@/components/shared/Notices';
import { EdgeNote } from '@/components/shared/Proficiencies';
import { edgeOn, useEdgeSources } from '@/lib/proficiencies';
import { AbilityCheck, Character } from '@/lib/types';

const RESULT_MS = 8000; // lo que se queda arriba el resultado de lo que se acaba de tirar

interface CheckNoticeProps {
  className: string;
  checks: AbilityCheck[];
  character: Character;
  combatId?: string; // el combate en el que lucha
  error: string | null;
  onClearError: () => void;
  onRoll: (checkId: string) => void;
}

/** Las tiradas que el máster pide a este personaje, en todas las pestañas. El modificador lo suma el servidor */
export function CheckNotice({ className, checks, character, combatId, error, onClearError, onRoll }: CheckNoticeProps) {
  const characterId = character.id;
  const sources = useEdgeSources()(character);
  const [closed, setClosed] = useState<string[]>([]);
  const [fresh, setFresh] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setFresh(null), RESULT_MS);
    return () => clearTimeout(timer);
  }, [fresh]);
  const hasRolled = (c: AbilityCheck) => c.rolls.some((r) => r.characterId === characterId);
  const isPending = (c: AbilityCheck) => c.isOpen && !hasRolled(c);
  // Al empezar a luchar, lo que ya no le espera se retira solo: empujaba hacia abajo los botones del turno
  useEffect(() => {
    if (combatId) setClosed((ids) => [...ids, ...checks.filter((c) => !isPending(c)).map((c) => c.id)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al empezar: las tiradas que se pidan luchando sí se ven
  }, [combatId]);
  const mine = checks.filter((c) => c.characterIds.includes(characterId) && !closed.includes(c.id));
  if (mine.length === 0) return null;

  const show = (c: AbilityCheck) => {
    const rolled = hasRolled(c);
    const canRoll = isPending(c);
    return (
      <section key={c.id} aria-label={`Tirada: ${c.label}`} className={`panel p-4 space-y-3 ${canRoll ? 'border-gold-500' : ''}`}>
        <div className="flex justify-between gap-3">
          <p className="break-words min-w-0">{c.label} <span className="font-mono text-xs text-parchment-500"><CheckTitle check={c} /></span></p>
          {!canRoll && <button onClick={() => setClosed([...closed, c.id])} aria-label="Cerrar" className="text-parchment-500 hover:text-parchment-300 text-xl leading-none">×</button>}
        </div>
        {canRoll && <p className="empty:hidden"><EdgeNote result={edgeOn(sources, c.proficiencyId, c.edges?.[characterId])} /></p>}
        {canRoll && <button onClick={() => { setFresh(c.id); onRoll(c.id); }} className="btn-primary">🎲 Tirar</button>}
        {!c.isOpen && !rolled && <p className="text-sm text-parchment-500">El máster la ha cerrado sin tu tirada.</p>}
        <CheckResults check={c} />
      </section>
    );
  };
  const onTop = (c: AbilityCheck) => isPending(c) || c.id === fresh;
  const pending = mine.filter(onTop);
  const done = mine.filter((c) => !onTop(c));

  return (
    <>
      {/* Las que le esperan se quedan arriba aunque haya bajado por la ficha: si no, no se entera de que se la han pedido */}
      {pending.length > 0 && <div className={`sticky top-2 z-20 bg-stone-950 mx-4 mb-4 space-y-3 ${className}`}>{pending.map(show)}<ErrorNotice message={error} onClose={onClearError} /></div>}
      {done.length > 0 && <div className={`mx-4 mb-4 space-y-3 ${className}`}>{done.map(show)}{pending.length === 0 && <ErrorNotice message={error} onClose={onClearError} />}</div>}
    </>
  );
}

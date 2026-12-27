'use client';

import { LoadingText } from '@/components/shared/Working';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { STAT_LABELS } from '@/lib/itemStats';
import { PointHistoryData } from '@/lib/types';

interface PointHistoryProps {
  characterId: string;
  token: string;
  version: string; // cambia cuando se gasta un punto o cambia el nivel
}

/** "INT +2" en vez de repetir el atributo o la habilidad una vez por punto */
function grouped(names: string[], times: (name: string, count: number) => string): string[] {
  return [...new Set(names)].map((name) => times(name, names.filter((n) => n === name).length));
}

/** Qué se eligió con los puntos de cada nivel: es lo que se pierde si se baja de él */
export function PointHistory({ characterId, token, version }: PointHistoryProps) {
  const [history, setHistory] = useState<PointHistoryData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    api.getPointHistory(characterId, token)
      .then((data) => { if (current) { setHistory(data); setError(null); } })
      .catch((err) => { if (current) setError(err.message); });
    return () => { current = false; };
  }, [characterId, token, version]);

  if (error) return <p role="alert" className="text-sm text-ember-400">{error}</p>;
  if (!history) return <LoadingText text="Cargando…" className="text-sm" />;
  if (history.levels.length === 0) return <p className="text-sm text-parchment-700">Todavía no hay nada: los puntos llegan a partir del nivel 2.</p>;

  return (
    <div className="space-y-2">
      <ul aria-label="Decisiones por nivel" className="text-sm divide-y divide-stone-700">
        {history.levels.map((l) => {
          const chosen = [
            ...grouped(l.attributes, (stat, n) => `${STAT_LABELS[stat] ?? stat} +${n}`),
            ...grouped(l.skills, (name, n) => (n > 1 ? `${name} (${n} rangos)` : name)),
          ];
          const pending = [
            l.pendingAttributes > 0 && `${l.pendingAttributes} de atributo`,
            l.pendingSkills > 0 && `${l.pendingSkills} de habilidad`,
          ].filter(Boolean);
          return (
            <li key={l.level} className="flex gap-3 py-1">
              <span className="w-20 shrink-0 font-mono text-xs text-parchment-500 leading-5">{l.level > 1 ? `Nivel ${l.level}` : 'Sin nivel'}</span>
              <span className="min-w-0 break-words text-parchment-300">
                {chosen.join(', ')}
                {pending.length > 0 && <span className="text-gold-500">{chosen.length > 0 && ' · '}Por gastar: {pending.join(' y ')}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      {history.guessed && <p className="text-xs text-parchment-700">Este personaje ya había gastado puntos antes de que se apuntaran por nivel. Ese reparto es aproximado.</p>}
    </div>
  );
}

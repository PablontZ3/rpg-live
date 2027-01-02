'use client';

import { useState } from 'react';
import { useAction } from '@/hooks/useAction';
import { api } from '@/lib/api';
import { PROFICIENCY_LEVELS, STAT_FULL_NAMES, edgeOn, pendingProficiencies, useEdgeSources, useProficiencies } from '@/lib/proficiencies';
import { Character } from '@/lib/types';

/** La pericia que se gana a nivel 5, 10 y 15: se elige una vez y no se cambia */
export function LearnProficiency({ character, token, onChanged }: { character: Character; token: string; onChanged: () => void }) {
  const proficiencies = useProficiencies();
  const sources = useEdgeSources()(character);
  const [picked, setPicked] = useState('');
  const { run, busy, notice } = useAction(onChanged);
  const learned = character.learnedProficiencies ?? [];
  const pending = pendingProficiencies(character);
  const options = proficiencies.filter((p) => !learned.includes(p.id) && !sources.some((s) => s.advantages?.includes(p.id)));
  const choice = options.find((p) => p.id === picked);
  const name = (id: string) => proficiencies.find((p) => p.id === id)?.name;

  return (
    <div data-tour="learn-proficiency" className="bg-stone-800 border border-stone-700 rounded-sm p-4 space-y-3">
      <div>
        <p className="text-parchment-300 mb-1">Pericias ganadas</p>
        <p className="text-xs text-parchment-700">A nivel {PROFICIENCY_LEVELS.join(', ').replace(/, (\d+)$/, ' y $1')} ganas ventaja en una pericia más, la que quieras.</p>
      </div>
      <ul className="text-sm space-y-1">
        {PROFICIENCY_LEVELS.map((level, i) => (
          <li key={level} className={character.level >= level ? 'text-parchment-300' : 'text-parchment-700'}>
            <span className="font-mono text-xs text-parchment-700">Nivel {level}:</span>{' '}
            {learned[i] ? <>{name(learned[i])}{character.level < level && ' (no cuenta hasta que recuperes el nivel)'}</> : character.level >= level ? <span className="text-gold-500">por elegir</span> : '—'}
          </li>
        ))}
      </ul>
      {pending > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <select aria-label="En qué pericia ganas ventaja" value={picked} onChange={(e) => setPicked(e.target.value)} className="bg-stone-900 border border-stone-600 rounded-sm px-2 py-2 text-sm">
              <option value="">Elige una…</option>
              {options.map((p) => <option key={p.id} value={p.id}>{p.name} ({STAT_FULL_NAMES[p.stat]})</option>)}
            </select>
            <button type="button" disabled={!choice || busy} onClick={() => { if (confirm(`¿Ganar ventaja en ${choice!.name}? No podrás cambiarla después.`)) run(async () => { const done = await api.learnProficiency(character.id, choice!.id, token); setPicked(''); return done; }); }} className="btn-primary text-sm disabled:opacity-40">Ganar ventaja</button>
          </div>
          {choice && <p className="text-xs text-parchment-500">{choice.description}{edgeOn(sources, choice.id).edge === 'disadvantage' && ' Ahora tiras con desventaja: se anularán y tirarás normal.'}</p>}
        </div>
      )}
      {notice}
    </div>
  );
}

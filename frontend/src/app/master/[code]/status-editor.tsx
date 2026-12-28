'use client';

import { useState } from 'react';
import { useQuantity } from '@/components/shared/QuantityInput';
import { CombatParticipant } from '@/lib/types';

interface StatusEditorProps {
  participant: CombatParticipant;
  name: string;
  statusTemplates: { id: string; name: string; defaultDuration: number }[];
  onSetStatus: (participantId: string, statusId: string, duration: number) => void; // 0 turnos lo quita
}

/** El máster pone o quita estados a un combatiente */
export function StatusEditor({ participant, name, statusTemplates, onSetStatus }: StatusEditorProps) {
  const [statusId, setStatusId] = useState('');
  const turns = useQuantity(50, 2);
  const options = [...statusTemplates].sort((a, b) => a.name.localeCompare(b.name, 'es'));

  return (
    <div className="basis-full space-y-2 border-l-2 border-stone-700 pl-3 py-1">
      {(participant.statuses ?? []).length > 0 && (
        <div className="flex flex-wrap gap-1">
          {participant.statuses!.map((s) => (
            <button key={s.id} onClick={() => onSetStatus(participant.id, s.id, 0)} aria-label={`Quitar ${s.name} a ${name}`} className="text-xs px-2 py-0.5 rounded-sm border border-arcane-500 text-arcane-400 hover:border-ember-600 hover:text-ember-400">
              {s.name} ({s.remainingTurns > 0 ? s.remainingTurns : 'último turno'}) ×
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <select aria-label={`Estado para ${name}`} value={statusId} onChange={(e) => setStatusId(e.target.value)} className="min-w-0 flex-1 basis-32 bg-stone-800 border border-stone-600 rounded-sm px-2 py-1">
          <option value="">Elige un estado…</option>
          {options.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        {turns.input(`Turnos del estado para ${name}`)}
        <span className="text-parchment-700">turnos</span>
        <button disabled={!statusId || !!turns.error} onClick={() => { onSetStatus(participant.id, statusId, turns.quantity); setStatusId(''); }} className="btn-secondary px-2 py-1 disabled:opacity-40">Poner</button>
      </div>
    </div>
  );
}

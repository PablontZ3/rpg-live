'use client';

import { useState } from 'react';
import { CheckOptions } from '@/components/shared/Proficiencies';
import { checkTarget, useProficiencies } from '@/lib/proficiencies';
import { CombatObjective } from '@/lib/types';

const FIELD = 'bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm';
const upTo = (length: number) => Array.from({ length }, (_, i) => i);

/** Algo que conseguir en este combate. Los límites los pone backend/src/combat/combat.objectives.ts */
export function ObjectiveForm({ onAdd, rows }: { onAdd: (objective: Omit<CombatObjective, 'id' | 'done'>) => void; rows: string[] }) {
  const [name, setName] = useState('');
  const [needed, setNeeded] = useState('1');
  const [target, setTarget] = useState(''); // una pericia, un atributo solo o nada
  const proficiencies = useProficiencies();
  const [difficulty, setDifficulty] = useState('12');
  const [column, setColumn] = useState('');
  const [row, setRow] = useState('0');

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const placed = column !== '';
    onAdd({
      name: name.trim(),
      needed: Number(needed),
      ...(target ? checkTarget(target, proficiencies) : { stat: null }),
      difficulty: target ? Number(difficulty) : null,
      posX: placed ? Number(column) : null,
      posY: placed ? Number(row) : null,
    });
    setName('');
  }

  return (
    <details data-tour="c-objective">
      <summary className="cursor-pointer text-sm text-parchment-500">Añadir un objetivo</summary>
      <form onSubmit={submit} className="mt-2 space-y-2">
        <input aria-label="Qué hay que hacer" required maxLength={100} placeholder="Golpear la campana, cerrar el portal…" value={name} onChange={(e) => setName(e.target.value)} className={`${FIELD} w-full`} />
        <div className="flex flex-wrap gap-2 items-center text-sm text-parchment-500">
          <label className="flex items-center gap-2">Veces <input required type="number" min={1} max={10} value={needed} onChange={(e) => setNeeded(e.target.value)} className={`${FIELD} w-14 text-center`} /></label>
          <select aria-label="Tirada" value={target} onChange={(e) => setTarget(e.target.value)} className={FIELD}>
            <option value="">Sale siempre</option>
            <CheckOptions />
          </select>
          {target && <label className="flex items-center gap-2">Dificultad <input required type="number" min={1} max={40} value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className={`${FIELD} w-16 text-center`} /></label>}
          <label className="flex items-center gap-2">Dónde
            <select aria-label="Columna" value={column} onChange={(e) => setColumn(e.target.value)} className={FIELD}>
              <option value="">En cualquier sitio</option>
              {upTo(rows[0].length).map((n) => <option key={n} value={n}>Columna {n}</option>)}
            </select>
          </label>
          {column !== '' && (
            <select aria-label="Fila" value={row} onChange={(e) => setRow(e.target.value)} className={FIELD}>
              {upTo(rows.length).map((n) => <option key={n} value={n}>Fila {n}</option>)}
            </select>
          )}
        </div>
        <p className="text-xs text-parchment-700">Cada intento gasta la acción principal. Las columnas van de izquierda a derecha y las filas de arriba abajo, desde 0; vale estar en la casilla o al lado.</p>
        <button type="submit" disabled={!name.trim()} className="btn-secondary text-sm disabled:opacity-40">Añadir objetivo</button>
      </form>
    </details>
  );
}

'use client';

import { useState } from 'react';

const FIELD = 'bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm';
const MAX_ROUNDS = 20; // el límite lo pone backend/src/combat/combat.objectives.ts

/** Algo que va a ocurrir dentro de unas rondas. Solo avisa: lo que pase lo hace el máster */
export function CountdownForm({ onSet, replaces }: { onSet: (event: string, rounds: number) => void; replaces: boolean }) {
  const [event, setEvent] = useState('');
  const [rounds, setRounds] = useState('3');

  function submit(e: React.FormEvent) {
    e.preventDefault();
    onSet(event.trim(), Number(rounds));
    setEvent('');
  }

  return (
    <details data-tour="c-countdown">
      <summary className="cursor-pointer text-sm text-parchment-500">Poner una cuenta atrás</summary>
      <form onSubmit={submit} className="mt-2 space-y-2">
        <div className="flex flex-wrap gap-2 items-center text-sm text-parchment-500">
          <input aria-label="Qué va a ocurrir" required maxLength={100} placeholder="El hielo se rompe, llega la guardia…" value={event} onChange={(e) => setEvent(e.target.value)} className={`${FIELD} flex-1 min-w-[12rem]`} />
          <label className="flex items-center gap-2">dentro de <input aria-label="Cuántas rondas" required type="number" min={1} max={MAX_ROUNDS} value={rounds} onChange={(e) => setRounds(e.target.value)} className={`${FIELD} w-14 text-center`} /> {rounds === '1' ? 'ronda' : 'rondas'}</label>
        </div>
        <p className="text-xs text-parchment-700">La ven todos y avisa al llegar a cero. Lo que ocurra lo haces tú: cambiar el terreno, traer refuerzos, quitar vida…{replaces && ' Sustituye a la que hay.'}</p>
        <button type="submit" disabled={!event.trim()} className="btn-secondary text-sm disabled:opacity-40">Poner la cuenta atrás</button>
      </form>
    </details>
  );
}

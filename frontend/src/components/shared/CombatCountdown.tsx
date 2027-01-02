import { CombatState } from '@/lib/types';

/** «El hielo se rompe en 3 rondas»: lo pone el máster y lo ven todos. Al acabar, sigue hasta que él lo quita */
export function CombatCountdown({ combatState: { countdown, round }, onClear }: { combatState: CombatState; onClear?: () => void }) {
  if (!countdown) return null;
  const left = countdown.round - round;
  return (
    <div role="status" aria-label="Cuenta atrás" className={`flex flex-wrap items-center justify-between gap-2 text-sm border rounded-sm px-3 py-2 ${left <= 1 ? 'border-ember-600 text-ember-400' : 'border-gold-600 text-gold-500'}`}>
      <p className="min-w-0 break-words">⏳ {countdown.event}: <strong>{left <= 0 ? 'ya' : left === 1 ? 'al acabar esta ronda' : `en ${left} rondas`}</strong></p>
      {onClear && <button onClick={onClear} className="text-xs text-ember-400 hover:underline">Quitar</button>}
    </div>
  );
}

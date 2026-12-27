import { STAT_LABELS } from '@/lib/itemStats';
import { AbilityCheck } from '@/lib/types';

export const checkTitle = (c: AbilityCheck) => `${STAT_LABELS[c.stat] ?? c.stat}${c.difficulty === null ? '' : ` contra ${c.difficulty}`}`;

/** Quién ha tirado y cómo le ha ido */
export function CheckResults({ check }: { check: AbilityCheck }) {
  return (
    <ul className="space-y-1 text-sm">
      {check.rolls.map((r) => (
        <li key={r.id} className="break-words">
          {r.characterName}: <span className={r.success ? 'text-arcane-400' : 'text-ember-400'}>{r.success ? 'superada' : 'fallada'}</span>{' '}
          <span className="font-mono text-xs text-parchment-700">{r.die} {r.modifier < 0 ? '−' : '+'} {Math.abs(r.modifier)} = {r.die + r.modifier}</span>
        </li>
      ))}
    </ul>
  );
}

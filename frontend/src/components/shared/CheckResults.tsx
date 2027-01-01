import { EdgeNote } from '@/components/shared/Proficiencies';
import { checkName, diceText, useProficiencies } from '@/lib/proficiencies';
import { AbilityCheck } from '@/lib/types';

/** «Persuasión (CAR) contra 13» */
export function CheckTitle({ check }: { check: AbilityCheck }) {
  return <>{checkName(check, useProficiencies())}{check.difficulty !== null && ` contra ${check.difficulty}`}</>;
}

/** Quién ha tirado y cómo le ha ido */
export function CheckResults({ check }: { check: AbilityCheck }) {
  return (
    <ul className="space-y-1 text-sm">
      {check.rolls.map((r) => (
        <li key={r.id} className="break-words">
          {r.characterName}: <span className={r.success ? 'text-arcane-400' : 'text-ember-400'}>{r.success ? 'superada' : 'fallada'}</span>{' '}
          <span className="font-mono text-xs text-parchment-700">{diceText(r)} {r.modifier < 0 ? '−' : '+'} {Math.abs(r.modifier)} = {r.die + r.modifier}</span>{' '}
          <EdgeNote result={{ edge: r.edge ?? null, reason: r.reason ?? null }} />
        </li>
      ))}
    </ul>
  );
}

import { EdgeNote } from '@/components/shared/Proficiencies';
import { EDGE_COLORS, EDGE_LABELS, checkName, diceText, useProficiencies } from '@/lib/proficiencies';
import { AbilityCheck } from '@/lib/types';

/** «Persuasión (CAR) contra 13», o «Sigilo (DES) contra Percepción de Guardia» */
export function CheckTitle({ check }: { check: AbilityCheck }) {
  const proficiencies = useProficiencies();
  const { opponent, difficulty } = check;
  const theirs = opponent && proficiencies.find((p) => p.id === opponent.proficiencyId)?.name;
  return <>{checkName(check, proficiencies)}{opponent ? ` contra ${theirs ? `${theirs} de ` : ''}${opponent.name}` : difficulty !== null && ` contra ${difficulty}`}</>;
}

/** Quién ha tirado y cómo le ha ido */
export function CheckResults({ check }: { check: AbilityCheck }) {
  return (
    <ul className="space-y-1 text-sm">
      {check.opponent?.die !== undefined && check.difficulty !== null && (
        <li className="break-words">
          {check.opponent.name} saca <span className="text-gold-500">{check.difficulty}</span>{' '}
          <span className="font-mono text-xs text-parchment-700">{diceText({ die: check.opponent.die, otherDie: check.opponent.otherDie })} {(check.opponent.modifier ?? 0) < 0 ? '−' : '+'} {Math.abs(check.opponent.modifier ?? 0)}</span>
          {check.opponent.edge && <span className={`ml-1 text-xs ${EDGE_COLORS[check.opponent.edge]}`}>{EDGE_LABELS[check.opponent.edge]}</span>}
        </li>
      )}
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

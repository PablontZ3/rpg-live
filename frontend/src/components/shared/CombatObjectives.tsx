import { isStanding, isWithinReach } from '@/lib/combat';
import { checkName, useProficiencies } from '@/lib/proficiencies';
import { CombatObjective, CombatParticipant } from '@/lib/types';

interface CombatObjectivesProps {
  objectives?: CombatObjective[] | null;
  /** Quien puede intentarlos ahora, en su turno */
  actor?: CombatParticipant | null;
  onAttempt?: (objectiveId: string) => void;
  /** Solo el máster */
  onRemove?: (objective: CombatObjective) => void;
}

/** Lo que hay que conseguir en este combate, además de pelear */
export function CombatObjectives({ objectives, actor, onAttempt, onRemove }: CombatObjectivesProps) {
  const proficiencies = useProficiencies();
  if (!objectives?.length) return null;
  return (
    <ul aria-label="Objetivos del combate" className="space-y-2">
      {objectives.map((o) => {
        const isDone = o.done >= o.needed;
        const details = [
          o.stat ? `tirada de ${checkName({ stat: o.stat, proficiencyId: o.proficiencyId }, proficiencies)}, dificultad ${o.difficulty}` : 'sin tirada',
          ...(o.posX !== null ? [`junto a la casilla (${o.posX}, ${o.posY})`] : []),
        ];
        const isNear = !!actor && isWithinReach(o, actor);
        return (
          <li key={o.id} className={`border rounded-sm p-2 flex flex-wrap items-center justify-between gap-2 text-sm ${isDone ? 'border-stone-700' : 'border-gold-600'}`}>
            <div className="min-w-0 flex-1 basis-40">
              <p className={`break-words ${isDone ? 'text-parchment-700' : 'text-parchment-100'}`}>⚑ {o.name} <span className="font-mono text-xs text-gold-500">{isDone ? '✓ cumplido' : `${o.done}/${o.needed}`}</span></p>
              {!isDone && <p className="text-xs text-parchment-700">{details.join(' · ')}</p>}
            </div>
            {!isDone && actor && isStanding(actor) && onAttempt && (
              <button disabled={actor.usedMainAction || !isNear} onClick={() => onAttempt(o.id)} title="Gasta tu acción principal" className="btn-secondary text-xs disabled:opacity-40">{isNear ? 'Intentarlo' : 'Acércate'}</button>
            )}
            {onRemove && <button onClick={() => onRemove(o)} aria-label={`Quitar el objetivo ${o.name}`} className="text-xs text-ember-400 hover:underline">Quitar</button>}
          </li>
        );
      })}
    </ul>
  );
}

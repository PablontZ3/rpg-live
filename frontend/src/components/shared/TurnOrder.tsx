import { isStanding, participantName, upcoming } from '@/lib/combat';
import { CombatState } from '@/lib/types';
import { ParticipantIcon, sideColor } from './ParticipantIcon';

interface TurnOrderProps {
  combatState: CombatState;
  ownParticipantId?: string;
}

/** «· Después, Lino», para la línea que dice de quién es el turno */
export function NextTurn({ combatState, ownParticipantId }: TurnOrderProps) {
  const next = upcoming(combatState)[1]?.participant;
  return next ? <> · Después, {participantName(next)}{next.id === ownParticipantId && ' (tú)'}</> : null;
}

/** Quién va después, empezando por quien tiene el turno. La raya separa esta ronda de la siguiente */
export function TurnOrder({ combatState, ownParticipantId }: TurnOrderProps) {
  const order = upcoming(combatState);
  if (order.length < 2) return null;
  return (
    <ol data-tour="turn-order" aria-label="Orden de turnos" className="flex flex-wrap justify-center gap-1">
      {order.map(({ participant: p, nextRound }, i) => {
        const name = participantName(p);
        const number = name.match(/ (\d+)$/)?.[1];
        const label = `${i === 0 ? 'Ahora' : `${i + 1}.º`}: ${name}${p.id === ownParticipantId ? ' (tú)' : ''}${nextRound ? ', en la ronda siguiente' : ''}`;
        return (
          <li key={p.id} title={label} aria-label={label} className={`relative flex ${nextRound && !order[i - 1]?.nextRound ? 'pl-1.5 ml-0.5 border-l-2 border-stone-500' : ''}`}>
            <span className={`relative w-7 h-7 flex items-center justify-center rounded-sm border bg-stone-900 ${i === 0 ? 'border-gold-500' : p.id === ownParticipantId ? 'border-parchment-300' : 'border-stone-700'} ${isStanding(p) ? sideColor(p) : 'text-parchment-700 grayscale opacity-50'}`}>
              <ParticipantIcon participant={p} className="w-5 h-5" />
              {number && <span className="absolute bottom-0 right-0 px-px text-[9px] leading-none font-mono bg-stone-950/80">{number}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

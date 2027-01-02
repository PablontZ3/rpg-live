'use client';

import { canSee, distanceBetween, sameSide, isStanding, participantName } from '@/lib/combat';
import { useHealthText } from '@/hooks/useHealthText';
import { Ground } from '@/lib/terrain';
import { CombatParticipant } from '@/lib/types';

/** Los posibles objetivos de `actor`, con los enemigos delante y los más cercanos primero */
export function sortTargets(actor: CombatParticipant, participants: CombatParticipant[]): CombatParticipant[] {
  return participants
    .filter((p) => p.id !== actor.id)
    .sort((a, b) => Number(sameSide(actor, a)) - Number(sameSide(actor, b)) || distanceBetween(actor, a) - distanceBetween(actor, b));
}

interface TargetSelectProps {
  actor: CombatParticipant;
  /** Ya ordenados con `sortTargets` */
  targets: CombatParticipant[];
  value: string;
  ground: Ground;
  onChange: (participantId: string) => void;
}

/** Desplegable para elegir a quién se dirige una acción de combate */
export function TargetSelect({ actor, targets, value, ground, onChange }: TargetSelectProps) {
  const healthOf = useHealthText();
  const groups = [
    { label: actor.team ? 'Rivales' : 'Enemigos', members: targets.filter((p) => !sameSide(actor, p)) },
    { label: 'Aliados', members: targets.filter((p) => sameSide(actor, p)) },
  ];
  function describe(p: CombatParticipant) {
    const distance = distanceBetween(actor, p);
    const health = isStanding(p) ? healthOf(p) : 'caído';
    return `${participantName(p)} · ${health} · a ${distance} ${distance === 1 ? 'casilla' : 'casillas'}${canSee(ground, actor, p) ? '' : ' · con algo en medio'}`;
  }
  return (
    <label className="block text-sm text-parchment-500">
      Objetivo
      <select value={value} onChange={(e) => onChange(e.target.value)} className="mt-1 block w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-parchment-100">
        {groups.map(({ label, members }) => members.length > 0 && (
          <optgroup key={label} label={`${label} (${members.length})`}>
            {members.map((p) => <option key={p.id} value={p.id}>{describe(p)}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

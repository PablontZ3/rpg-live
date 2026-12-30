'use client';

import { CombatParticipant } from '@/lib/types';
import { alsoStruck, participantName, sameSide } from '@/lib/combat';
import { cellsAround } from '@/lib/grid';
import { Ground } from '@/lib/terrain';
import { CombatGrid } from './CombatGrid';

interface AreaPreviewDialogProps {
  actor: CombatParticipant;
  target: CombatParticipant;
  participants: CombatParticipant[];
  skillName: string;
  area: number;
  ground: Ground;
  disabled: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/** Antes de usar una habilidad de área: qué casillas alcanza y a quién golpea */
export function AreaPreviewDialog({ actor, target, participants, skillName, area, ground, disabled, onConfirm, onClose }: AreaPreviewDialogProps) {
  const others = alsoStruck(actor, target, area, participants, ground);
  const cells = target.posX === null || target.posY === null ? new Set<string>() : cellsAround(target.posX, target.posY, area, ground);
  const isMate = sameSide(actor, target);
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="area-preview" className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
      <div className="panel w-full max-w-md max-h-full overflow-y-auto p-4 space-y-3">
        <h3 id="area-preview" className="text-lg text-gold-500">{skillName} · área {area}</h3>
        <p className="text-sm text-parchment-300">
          Objetivo: <strong>{participantName(target)}</strong>.{' '}
          {others.length > 0 ? <>También golpea a <strong>{new Intl.ListFormat('es').format(others.map(participantName))}</strong>.</> : 'No alcanza a nadie más.'}
        </p>
        {isMate && <p className="text-sm text-ember-400">⚠ {participantName(target)} es de tu bando: le harás daño de verdad y puede caer.</p>}
        <CombatGrid
          participants={participants}
          ground={ground}
          ownParticipantId={actor.id}
          area={{ cells, struck: new Set([target, ...others].map((p) => p.id)) }}
        />
        <p className="text-xs text-parchment-500 text-center">En rojo, lo que alcanza. Con borde dorado, quien recibe el golpe; se tira aparte contra cada uno.</p>
        <div className="flex gap-2">
          <button autoFocus onClick={onClose} className="flex-1 btn-secondary">Cancelar</button>
          <button
            disabled={disabled}
            onClick={() => { onConfirm(); onClose(); }}
            className={isMate ? 'flex-1 px-3 py-2 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20 disabled:opacity-40' : 'flex-1 btn-primary disabled:opacity-40'}
          >
            {isMate ? 'Atacar igualmente' : 'Usar'}
          </button>
        </div>
      </div>
    </div>
  );
}

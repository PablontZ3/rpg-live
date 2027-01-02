import { CombatLogEntry } from '@/lib/combatLog';
import { CombatOutcome, CombatParticipant } from '@/lib/types';
import { CombatFeed } from './CombatFeed';
import { Fold } from './Fold';

const OUTCOME: Record<CombatOutcome, { text: string; className: string }> = {
  victory: { text: '⚔ Victoria: no queda ningún enemigo en el combate.', className: 'border-arcane-500 text-arcane-400' },
  defeat: { text: '💀 Derrota: no queda en pie ningún personaje. La historia sigue: el máster decide cómo.', className: 'border-ember-500 text-ember-400' },
  pvp: { text: '⚔ Fin del combate entre jugadores.', className: 'border-gold-500 text-gold-500' },
  ended: { text: 'El combate ha terminado.', className: 'border-stone-600 text-parchment-500' },
};

/** Cómo acabó el combate y quién gana experiencia, con su registro: el golpe final llega a la vez que el cierre */
export function CombatOutcomeBanner({ outcome, summary, entries, participants, onClose }: { outcome: CombatOutcome; summary?: string | null; entries: CombatLogEntry[]; participants?: CombatParticipant[]; onClose: () => void }) {
  const { text, className } = OUTCOME[outcome];
  return (
    <div role="status" className={`border rounded-sm bg-stone-900 p-3 space-y-2 ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <p className="font-display">{text}</p>
        <button onClick={onClose} aria-label="Cerrar aviso" className="text-parchment-700 hover:text-parchment-300 text-xl leading-none">×</button>
      </div>
      {summary && <p className="text-sm text-parchment-300">{summary}</p>}
      {/* Plegado: abierto ocupa media pantalla y empuja la historia hacia abajo */}
      {entries.length > 0 && <Fold title="Ver lo que ha pasado"><CombatFeed entries={entries} participants={participants} /></Fold>}
    </div>
  );
}

import { CombatLogEntry } from '@/lib/combatLog';

const TONE: Record<CombatLogEntry['tone'], string> = {
  hit: 'text-ember-400',
  crit: 'text-gold-500 font-semibold',
  miss: 'text-parchment-700',
  heal: 'text-arcane-400',
  info: 'text-parchment-500',
};

/** Lo que ha pasado en el combate, lo más reciente arriba. Igual para jugadores y máster. */
export function CombatFeed({ entries }: { entries: CombatLogEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <ul data-tour="combat-feed" aria-label="Registro del combate" aria-live="polite" className="bg-stone-800 border border-stone-700 rounded-sm p-2 space-y-1 text-xs max-h-40 overflow-y-auto">
      {[...entries].reverse().map((e) => (
        <li key={e.id}>
          <p className={TONE[e.tone]}>{e.text}</p>
          {e.detail && <p className="font-mono text-[10px] text-parchment-700 break-words">🎲 {e.detail}</p>}
        </li>
      ))}
    </ul>
  );
}

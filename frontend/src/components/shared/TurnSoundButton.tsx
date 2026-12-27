/** Silenciar el aviso de turno (`useTurnAlert`); se recuerda en este navegador */
export function TurnSoundButton({ muted, onToggle }: { muted: boolean; onToggle: () => void }) {
  return (
    <button
      data-tour="turn-sound"
      onClick={onToggle}
      aria-pressed={!muted}
      title={muted ? 'El aviso de tu turno está en silencio' : 'Suena y vibra cuando te toca'}
      className="text-xs text-parchment-700 hover:text-gold-500 hover:border-gold-500 transition-colors px-3 py-1 border border-stone-700 rounded-sm whitespace-nowrap"
    >
      {muted ? '🔕 Turno en silencio' : '🔔 Aviso de turno'}
    </button>
  );
}

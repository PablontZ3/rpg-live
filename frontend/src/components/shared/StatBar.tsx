interface StatBarProps {
  label: string;
  current: number;
  max: number;
  color: 'ember' | 'arcane' | 'gold';
}

const COLOR_MAP: Record<StatBarProps['color'], string> = {
  ember: 'bg-ember-500',
  arcane: 'bg-arcane-500',
  gold: 'bg-gold-500',
};

/** Barra de vida/maná/experiencia reutilizada en las 3 interfaces */
export function StatBar({ label, current, max, color }: StatBarProps) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (current / max) * 100)) : 0;
  return (
    <div>
      <div className="flex justify-between text-xs font-mono text-parchment-500 mb-1">
        <span>{label}</span>
        <span>{Math.round(current)} / {max}</span>
      </div>
      <div className="stat-bar-track">
        <div className={`h-full ${COLOR_MAP[color]} transition-all duration-500`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

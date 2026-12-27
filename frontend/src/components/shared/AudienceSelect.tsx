import { Audience } from '@/lib/scenes';

interface AudienceSelectProps {
  /** Nombre de la otra escena */
  scene: string;
  value: Audience;
  onChange: (audience: Audience) => void;
  className?: string;
}

/** Con el grupo separado, a qué escena habla el máster */
export function AudienceSelect({ scene, value, onChange, className = '' }: AudienceSelectProps) {
  return (
    <select aria-label="A qué escena" value={value} onChange={(e) => onChange(e.target.value as Audience)} className={`bg-stone-800 border border-stone-600 rounded-sm px-2 py-2 text-sm max-w-full ${className}`}>
      <option value="all">A todos</option>
      <option value="main">Solo a la escena principal</option>
      <option value="apart">Solo a «{scene}»</option>
    </select>
  );
}

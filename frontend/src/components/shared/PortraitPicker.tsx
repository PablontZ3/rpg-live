import { CustomizationOption, byCategory, useCustomization } from '@/lib/customization';

interface PortraitPickerProps {
  value: string | null;
  onChange: (portraitId: string | null) => void;
  /** Color del elegido */
  color: string;
  /** Ids de clase o de raza: sus retratos salen los primeros */
  suggestedFor?: string[];
}

/** Lista de retratos por categorías. Tocar el elegido lo quita */
export function PortraitPicker({ value, onChange, color, suggestedFor = [] }: PortraitPickerProps) {
  const portraits = useCustomization().filter((o) => o.type === 'portrait');
  const suggested = portraits.filter((o) => o.suggestedFor?.some((id) => suggestedFor.includes(id)));

  const button = (portrait: CustomizationOption) => (
    <button
      key={portrait.id}
      type="button"
      title={portrait.name}
      aria-label={portrait.name}
      aria-pressed={value === portrait.id}
      onClick={() => onChange(value === portrait.id ? null : portrait.id)}
      className={`w-11 h-11 p-1 rounded-sm border bg-stone-950 ${value === portrait.id ? 'border-gold-500 ring-1 ring-gold-500' : 'border-stone-700 hover:border-gold-600'}`}
    >
      <svg viewBox="0 0 512 512" aria-hidden className="w-full h-full" fill={value === portrait.id ? color : '#a89774'}><path d={portrait.path} /></svg>
    </button>
  );

  return (
    <fieldset>
      <legend className="text-sm text-parchment-300 mb-2">Retrato</legend>
      <div className="max-h-52 overflow-y-auto space-y-3 pr-1">
        {[...(suggested.length > 0 ? [['Sugeridos para ti', suggested] as const] : []), ...byCategory(portraits)].map(([category, group]) => (
          <div key={category}>
            <p className="text-xs text-parchment-700 mb-1">{category}</p>
            <div className="flex flex-wrap gap-1.5 p-px">{group.map(button)}</div>
          </div>
        ))}
      </div>
      <p className="text-[10px] text-parchment-700 mt-1">
        Iconos de <a href="https://game-icons.net" target="_blank" rel="noreferrer" className="underline">game-icons.net</a> (<a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer" className="underline">CC BY 3.0</a>)
      </p>
    </fieldset>
  );
}

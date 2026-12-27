import { CharacterPortrait } from './CharacterPortrait';
import { CustomizationOption, MAX_TRAITS, byCategory, colorOf, titleOf, useCustomization } from '@/lib/customization';
import { CharacterStyle } from '@/lib/types';

interface StyleFieldsProps {
  /** Quién es, para enseñar el resultado y sugerir retratos */
  character: { name: string; classId: string; raceId: string; level: number };
  style: CharacterStyle;
  onChange: (style: CharacterStyle) => void;
}

const FIELD = 'w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-sm';

/** Retrato, color, título y apariencia */
export function LookFields({ character, style, onChange }: StyleFieldsProps) {
  const options = useCustomization();
  const portraits = options.filter((o) => o.type === 'portrait');
  const suggested = portraits.filter((o) => o.suggestedFor?.some((id) => id === character.classId || id === character.raceId));
  const color = colorOf(options, style);
  const title = titleOf(options, style);
  const set = (change: Partial<CharacterStyle>) => onChange({ ...style, ...change });

  const portraitButton = (portrait: CustomizationOption) => (
    <button
      key={portrait.id}
      type="button"
      title={portrait.name}
      aria-label={portrait.name}
      aria-pressed={style.portraitId === portrait.id}
      onClick={() => set({ portraitId: style.portraitId === portrait.id ? null : portrait.id })}
      className={`w-11 h-11 p-1 rounded-sm border bg-stone-950 ${style.portraitId === portrait.id ? 'border-gold-500 ring-1 ring-gold-500' : 'border-stone-700 hover:border-gold-600'}`}
    >
      <svg viewBox="0 0 512 512" aria-hidden className="w-full h-full" fill={style.portraitId === portrait.id ? color : '#a89774'}><path d={portrait.path} /></svg>
    </button>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <CharacterPortrait character={{ ...character, ...style }} className="w-20 h-20" />
        <div className="min-w-0">
          <p className="text-xl font-display break-words" style={{ color }}>{character.name}</p>
          {title && <p className="text-sm italic text-gold-400">{title}</p>}
        </div>
      </div>

      <fieldset>
        <legend className="text-sm text-parchment-300 mb-2">Retrato</legend>
        <div className="max-h-52 overflow-y-auto space-y-3 pr-1">
          {[...(suggested.length > 0 ? [['Sugeridos para ti', suggested] as const] : []), ...byCategory(portraits)].map(([category, group]) => (
            <div key={category}>
              <p className="text-xs text-parchment-700 mb-1">{category}</p>
              <div className="flex flex-wrap gap-1.5 p-px">{group.map(portraitButton)}</div>
            </div>
          ))}
        </div>
        <p className="text-[10px] text-parchment-700 mt-1">
          Iconos de <a href="https://game-icons.net" target="_blank" rel="noreferrer" className="underline">game-icons.net</a> (<a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer" className="underline">CC BY 3.0</a>)
        </p>
      </fieldset>

      <fieldset>
        <legend className="text-sm text-parchment-300 mb-2">Color <span className="text-xs text-parchment-700">(también en el mapa y en el chat)</span></legend>
        <div className="flex flex-wrap gap-2">
          {options.filter((o) => o.type === 'color').map((option) => (
            <button
              key={option.id}
              type="button"
              title={option.name}
              aria-label={option.name}
              aria-pressed={style.colorId === option.id}
              onClick={() => set({ colorId: style.colorId === option.id ? null : option.id })}
              className={`w-9 h-9 rounded-full border-2 ${style.colorId === option.id ? 'border-parchment-100 ring-2 ring-gold-500' : 'border-stone-900'}`}
              style={{ backgroundColor: option.hex }}
            />
          ))}
        </div>
      </fieldset>

      <label className="block">
        <span className="block text-sm text-parchment-300 mb-2">Título</span>
        <select value={style.titleId ?? ''} onChange={(e) => set({ titleId: e.target.value || null })} className={FIELD}>
          <option value="">Sin título</option>
          {options.filter((o) => o.type === 'title').map(({ id, name, minLevel = 1 }) => (
            <option key={id} value={id} disabled={minLevel > character.level}>{name}{minLevel > character.level ? ` (nivel ${minLevel})` : ''}</option>
          ))}
        </select>
      </label>

      <label className="block">
        <span className="block text-sm text-parchment-300 mb-2">Apariencia</span>
        <textarea
          placeholder="Ej: Elfo alto de pelo plateado, con una cicatriz sobre el ojo izquierdo..."
          value={style.appearance}
          maxLength={2000}
          onChange={(e) => set({ appearance: e.target.value })}
          className={`${FIELD} h-20`}
        />
      </label>
    </div>
  );
}

/** Rasgos e historia */
export function PersonalityFields({ style, onChange }: Omit<StyleFieldsProps, 'character'>) {
  const options = useCustomization();
  const full = style.traitIds.length >= MAX_TRAITS;
  const toggle = (id: string) =>
    onChange({ ...style, traitIds: style.traitIds.includes(id) ? style.traitIds.filter((t) => t !== id) : [...style.traitIds, id] });

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="text-sm text-parchment-300 mb-1">Rasgos ({style.traitIds.length}/{MAX_TRAITS})</legend>
        <p className="text-xs text-parchment-700 mb-2">Dicen cómo es tu personaje. No cambian las tiradas.</p>
        <div className="max-h-60 overflow-y-auto space-y-3 pr-1">
          {byCategory(options.filter((o) => o.type === 'trait')).map(([category, traits]) => (
            <div key={category}>
              <p className="text-xs text-parchment-700 mb-1">{category}</p>
              <div className="grid sm:grid-cols-2 gap-1.5">
                {traits.map((trait) => {
                  const chosen = style.traitIds.includes(trait.id);
                  return (
                    <button
                      key={trait.id}
                      type="button"
                      aria-pressed={chosen}
                      disabled={full && !chosen}
                      onClick={() => toggle(trait.id)}
                      className={`text-left rounded-sm border p-2 disabled:opacity-40 ${chosen ? 'border-gold-500 bg-gold-900/30' : 'border-stone-700 bg-stone-800 enabled:hover:border-gold-600'}`}
                    >
                      <span className="block text-sm text-gold-500">{trait.name}</span>
                      <span className="block text-xs text-parchment-500">{trait.description}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </fieldset>

      <label className="block">
        <span className="block text-sm text-parchment-300 mb-1">Historia</span>
        <span className="block text-xs text-parchment-700 mb-2">La leen el máster y tu grupo.</span>
        <textarea
          placeholder="¿De dónde viene? ¿Qué busca? ¿Quién le espera, o le persigue?"
          value={style.backstory}
          maxLength={2000}
          onChange={(e) => onChange({ ...style, backstory: e.target.value })}
          className={`${FIELD} h-24`}
        />
      </label>
    </div>
  );
}

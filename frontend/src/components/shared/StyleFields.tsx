import { CharacterPortrait } from './CharacterPortrait';
import { PortraitPicker } from './PortraitPicker';
import { EdgeList } from './Proficiencies';
import { TRAIT_KINDS, countedTraits } from '@/lib/proficiencies';
import { CustomizationOption, colorOf, titleOf, useCustomization } from '@/lib/customization';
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
  const color = colorOf(options, style);
  const title = titleOf(options, style);
  const set = (change: Partial<CharacterStyle>) => onChange({ ...style, ...change });

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <CharacterPortrait character={{ ...character, ...style }} className="w-20 h-20" />
        <div className="min-w-0">
          <p className="text-xl font-display break-words" style={{ color }}>{character.name}</p>
          {title && <p className="text-sm italic text-gold-400">{title}</p>}
        </div>
      </div>

      <PortraitPicker value={style.portraitId} onChange={(portraitId) => set({ portraitId })} color={color} suggestedFor={[character.classId, character.raceId]} />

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

/** Rasgos, uno de cada tipo, e historia */
export function PersonalityFields({ style, onChange }: Omit<StyleFieldsProps, 'character'>) {
  const options = useCustomization();
  const chosen = countedTraits(options, style.traitIds);
  const choose = (trait: CustomizationOption) =>
    onChange({ ...style, traitIds: [...chosen.filter((t) => t.category !== trait.category), trait].map((t) => t.id) });

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="text-sm text-parchment-300 mb-1">Rasgos ({chosen.length}/{TRAIT_KINDS.length})</legend>
        <p className="text-xs text-parchment-700 mb-2">Elige uno de cada tipo. Dicen cómo es tu personaje y en qué tira con ventaja (▲) o con desventaja (▼). En una campaña en marcha ya no se cambian.</p>
        <div className="max-h-60 overflow-y-auto space-y-3 pr-1">
          {TRAIT_KINDS.map(([category]) => (
            <div key={category}>
              <p className="text-xs text-parchment-700 mb-1">{category}</p>
              <div className="grid sm:grid-cols-2 gap-1.5">
                {options.filter((o) => o.type === 'trait' && o.category === category).map((trait) => {
                  const isChosen = chosen.includes(trait);
                  return (
                    <button
                      key={trait.id}
                      type="button"
                      aria-pressed={isChosen}
                      onClick={() => choose(trait)}
                      className={`text-left rounded-sm border p-2 ${isChosen ? 'border-gold-500 bg-gold-900/30' : 'border-stone-700 bg-stone-800 hover:border-gold-600'}`}
                    >
                      <span className="block text-sm text-gold-500">{trait.name}</span>
                      <span className="block text-xs text-parchment-500">{trait.description}</span>
                      <EdgeList source={trait} />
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

import { titleOf, useCustomization } from '@/lib/customization';
import { Character } from '@/lib/types';

/** Cómo es y de dónde viene un personaje: rasgos, apariencia e historia. No ocupa nada si no ha contado nada */
export function CharacterBio({ character }: { character: Character }) {
  const options = useCustomization();
  const traits = (character.traitIds ?? []).map((id) => options.find((o) => o.id === id)).filter((t) => !!t);

  if (!hasBio(character)) return null;
  return (
    <div className="space-y-3 text-sm text-parchment-500">
      {traits.length > 0 && (
        <ul aria-label="Rasgos" className="space-y-1">
          {traits.map((trait) => <li key={trait.id}><span className="text-gold-500">{trait.name}.</span> {trait.description}</li>)}
        </ul>
      )}
      {character.appearance && <p className="italic whitespace-pre-line break-words">{character.appearance}</p>}
      {character.backstory && (
        <div>
          <p className="text-xs text-parchment-700">Historia</p>
          <p className="whitespace-pre-line break-words">{character.backstory}</p>
        </div>
      )}
    </div>
  );
}

export const hasBio = (c: Character) => !!(c.traitIds?.length || c.appearance || c.backstory);

/** El título, debajo o al lado del nombre */
export function CharacterTitle({ character, className = 'text-sm' }: { character: Character; className?: string }) {
  const title = titleOf(useCustomization(), character);
  return title ? <span className={`block italic text-gold-400 ${className}`}>{title}</span> : null;
}

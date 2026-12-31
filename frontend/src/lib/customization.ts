import { useCatalog } from '@/hooks/useCatalog';
import { Character, CharacterStyle } from './types';

/** Una opción de content/customization.json */
export interface CustomizationOption {
  id: string;
  type: 'portrait' | 'color' | 'title' | 'trait';
  name: string;
  category?: string;
  path?: string;
  suggestedFor?: string[];
  hex?: string;
  minLevel?: number;
  description?: string;
}

export const EMPTY_STYLE: CharacterStyle = { portraitId: null, colorId: null, titleId: null, traitIds: [], originId: null, faithId: null, appearance: '', backstory: '' };

/** Réplica de backend/src/characters/customization.rules.ts:MAX_TRAITS */
export const MAX_TRAITS = 3;
/** Quien no ha elegido color: el verde azulado con el que siempre han salido los personajes */
const DEFAULT_COLOR = '#4fb3ae';

/** Las opciones de personalización; vacío mientras llegan */
export const useCustomization = () => useCatalog<CustomizationOption>('customization');

type Look = { portraitId?: string | null; colorId?: string | null; classId?: string };

/** El retrato elegido o, si no hay, el que se sugiere para su clase */
export function portraitOf(options: CustomizationOption[], look: Look): CustomizationOption | undefined {
  const portraits = options.filter((o) => o.type === 'portrait');
  return portraits.find((o) => o.id === look.portraitId) ?? portraits.find((o) => !!look.classId && o.suggestedFor?.includes(look.classId));
}

export const colorOf = (options: CustomizationOption[], look: Look): string =>
  options.find((o) => o.type === 'color' && o.id === look.colorId)?.hex ?? DEFAULT_COLOR;

export const titleOf = (options: CustomizationOption[], character: Pick<Character, 'titleId'>): string | undefined =>
  options.find((o) => o.type === 'title' && o.id === character.titleId)?.name;

/** Lo elegido por un personaje, listo para editarlo */
export function styleOf({ portraitId, colorId, titleId, traitIds, originId, faithId, appearance, backstory }: Character): CharacterStyle {
  return { portraitId, colorId, titleId, traitIds: traitIds ?? [], originId, faithId, appearance: appearance ?? '', backstory: backstory ?? '' };
}

/** Solo lo que ha cambiado: así una opción retirada del catálogo no impide guardar el resto */
export function styleChanges(before: CharacterStyle, after: CharacterStyle): Partial<CharacterStyle> {
  return Object.fromEntries(Object.entries(after).filter(([key, value]) => String(value ?? '') !== String(before[key as keyof CharacterStyle] ?? '')));
}

/** Agrupa por `category`, en el orden del JSON */
export function byCategory(options: CustomizationOption[]): [string, CustomizationOption[]][] {
  const groups = new Map<string, CustomizationOption[]>();
  for (const option of options) {
    const category = option.category ?? 'Otros';
    groups.set(category, [...(groups.get(category) ?? []), option]);
  }
  return [...groups];
}

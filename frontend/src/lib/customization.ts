import { useEffect, useState } from 'react';
import { api } from './api';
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

export const EMPTY_STYLE: CharacterStyle = { portraitId: null, colorId: null, titleId: null, traitIds: [], appearance: '', backstory: '' };

/** Réplica de backend/src/characters/customization.rules.ts:MAX_TRAITS */
export const MAX_TRAITS = 3;
/** Quien no ha elegido color: el verde azulado con el que siempre han salido los personajes */
const DEFAULT_COLOR = '#4fb3ae';

// Cada retrato en pantalla pide el catálogo: se descarga una sola vez
let catalog: Promise<CustomizationOption[]> | null = null;
let loaded: CustomizationOption[] = [];

function loadCatalog() {
  catalog ??= (api.getContent('customization') as Promise<CustomizationOption[]>)
    .then((options) => (loaded = options))
    .catch((error) => {
      catalog = null; // que lo reintente el siguiente que lo pida
      throw error;
    });
  return catalog;
}

/** Las opciones de personalización; vacío mientras llegan */
export function useCustomization(): CustomizationOption[] {
  const [options, setOptions] = useState(loaded);
  useEffect(() => {
    let current = true;
    loadCatalog().then((all) => current && setOptions(all)).catch(() => {});
    return () => { current = false; };
  }, []);
  return options;
}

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
export function styleOf({ portraitId, colorId, titleId, traitIds, appearance, backstory }: Character): CharacterStyle {
  return { portraitId, colorId, titleId, traitIds: traitIds ?? [], appearance: appearance ?? '', backstory: backstory ?? '' };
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

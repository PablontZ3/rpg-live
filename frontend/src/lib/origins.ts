import { useCatalog } from '@/hooks/useCatalog';

/** Una entrada de content/faiths.json: solo historia */
export interface Faith {
  id: string;
  name: string;
  region: string;
  description: string;
}

/** Una entrada de content/origins.json. Con el id de un territorio del mapa, es ese */
export interface Origin extends Faith {
  faiths: string[];
  races?: string[];
}

/** Vacíos mientras llegan */
export const useOrigins = () => useCatalog<Origin>('origins');
export const useFaiths = () => useCatalog<Faith>('faiths');

/** Para un desplegable: primero lo que va con el personaje, y el resto por regiones, en el orden del JSON. Nada sale dos veces */
export function optionGroups<T extends Faith>(entries: T[], first: { label: string; fits: (entry: T) => boolean }): [string, T[]][] {
  const groups = new Map<string, T[]>([[first.label, entries.filter(first.fits)]]);
  for (const entry of entries) if (!first.fits(entry)) groups.set(entry.region, [...(groups.get(entry.region) ?? []), entry]);
  return [...groups].filter(([, group]) => group.length > 0);
}

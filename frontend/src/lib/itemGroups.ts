import { EQUIPMENT_SLOTS } from './equipment';

/** Los huecos numerados son el mismo sitio: "Anillo 1" y "Anillo 2" van juntos */
const PLACES = [...new Map(EQUIPMENT_SLOTS.map((s) => [s.key.replace(/\d+$/, ''), s.name.replace(/ \d+$/, '')]))];

/** Con esta cantidad o menos, plegar una lista estorba más que ayuda */
export const SHORT_LIST = 12;

/** Dónde se busca un objeto: por el hueco en el que se lleva o, si no se equipa, por su categoría */
export function itemGroup(def: any): string {
  const place = def?.equipable?.slot?.replace(/\d+$/, '');
  return PLACES.find(([key]) => key === place)?.[1] ?? def?.category ?? 'Otros';
}

/** Reparte una lista en grupos: primero lo que se usa, luego lo demás y al final el equipo, en el orden de la ficha */
export function groupItems<T>(list: T[], defOf: (entry: T) => any): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const entry of list) {
    const group = itemGroup(defOf(entry));
    groups.set(group, [...(groups.get(group) ?? []), entry]);
  }
  const order = ([group, entries]: [string, T[]]) =>
    entries.some((entry) => defOf(entry)?.usable) ? -2 : PLACES.findIndex(([, name]) => name === group);
  return [...groups].sort((a, b) => order(a) - order(b));
}

const withoutNumber = (name: string) => name.replace(/ \d+$/, '');

/** Cómo llamar a cada uno en una lista corta: «Goblin» si hay varios (Goblin, Goblin 2…), y su nombre tal cual si es el único */
export function sharedNames(names: string[]): (name: string) => string {
  const count = new Map<string, number>();
  for (const name of names) count.set(withoutNumber(name), (count.get(withoutNumber(name)) ?? 0) + 1);
  return (name) => ((count.get(withoutNumber(name)) ?? 0) > 1 ? withoutNumber(name) : name);
}

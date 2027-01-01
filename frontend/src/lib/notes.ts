/** El trozo que cambia entre dos textos: desde dónde y hasta dónde de `before`, y qué hay ahora ahí */
function changeIn(before: string, after: string): { from: number; to: number; text: string } {
  const shortest = Math.min(before.length, after.length);
  let from = 0;
  while (from < shortest && before[from] === after[from]) from++;
  let same = 0;
  while (same < shortest - from && before[before.length - 1 - same] === after[after.length - 1 - same]) same++;
  return { from, to: before.length - same, text: after.slice(from, after.length - same) };
}

/**
 * Junta lo escrito a la vez en dos dispositivos a partir del mismo texto. Si los dos han
 * tocado el mismo trozo, se quedan las dos versiones: en un cuaderno no se pierde nada
 */
export function mergeNotes(before: string, mine: string, theirs: string): string {
  if (mine === theirs || mine === before) return theirs;
  if (theirs === before) return mine;
  const a = changeIn(before, theirs);
  const b = changeIn(before, mine);
  if (a.to <= b.from) return before.slice(0, a.from) + a.text + before.slice(a.to, b.from) + b.text + before.slice(b.to);
  if (b.to <= a.from) return before.slice(0, b.from) + b.text + before.slice(b.to, a.from) + a.text + before.slice(a.to);
  return `${theirs}\n\n--- Escrito a la vez en otro dispositivo ---\n${mine}`;
}

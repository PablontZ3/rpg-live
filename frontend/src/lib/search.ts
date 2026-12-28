/** Sin tildes ni mayúsculas, para buscar */
export const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Si alguno de los textos contiene lo buscado. Sin nada escrito, todo vale */
export function matches(query: string, ...texts: (string | undefined)[]): boolean {
  const wanted = plain(query.trim());
  return texts.some((text) => plain(text ?? '').includes(wanted));
}

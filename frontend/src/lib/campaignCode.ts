/**
 * El código de una campaña tal como lo guarda el servidor (`DRAGON-7248`), a
 * partir de lo que alguien escribe o pega: con espacios, sin guion, en
 * minúsculas o con el enlace entero. Si no se parece a uno, sale como estaba.
 */
export function campaignCode(typed: string): string {
  const found = /([a-z]+)[^a-z0-9]*(\d{4})\W*$/i.exec(typed);
  return found ? `${found[1]}-${found[2]}`.toUpperCase() : typed.trim().toUpperCase();
}

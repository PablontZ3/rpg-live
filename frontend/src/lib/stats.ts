/**
 * Modificador de atributo, estilo D&D — réplica deliberada (es una sola
 * línea) de backend/src/combat/combat.formulas.ts:abilityModifier, para no
 * montar una llamada de red solo para calcular esto en pantalla.
 */
export function abilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

export function formatModifier(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`;
}

/**
 * Réplica deliberada de combat.formulas.ts:cumulativeXpForLevel — XP total
 * acumulada necesaria para alcanzar un nivel. Nivel 2 → 100, nivel 3 → 400...
 */
export function cumulativeXpForLevel(level: number): number {
  if (level <= 1) return 0;
  return 100 * (level - 1) * (level - 1);
}

/** Resuelve un id de catálogo (raza, clase...) a su nombre localizado; conserva el id como respaldo */
export function localizeName(catalog: { id: string; name: string }[], id: string): string {
  return catalog.find((c) => c.id === id)?.name ?? id;
}

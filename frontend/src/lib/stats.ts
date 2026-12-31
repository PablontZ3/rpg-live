/**
 * Modificador de atributo, estilo D&D — réplica deliberada de backend/src/combat/combat.formulas.ts:abilityModifier, para no
 * montar una llamada de red solo para calcular esto en pantalla.
 */
export function abilityModifier(score: number): number {
  // Por encima de 20, cada +1 cuesta 4 puntos en vez de 2
  return score <= 20 ? Math.floor((score - 10) / 2) : 5 + Math.floor((score - 20) / 4);
}

/** Casillas por turno según la Velocidad — réplica de backend/src/combat/combat.formulas.ts:movementFor */
export function movementFor(speed: number, extra = 0): number {
  return speed <= 0 ? 0 : Math.max(1, Math.ceil(speed / 2) + extra);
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

/** Réplica de combat.formulas.ts:MAX_XP_AWARD: lo más que se da o se quita de una vez */
export const MAX_XP_AWARD = 50_000;

/** Resuelve un id de catálogo (raza, clase...) a su nombre localizado; conserva el id como respaldo */
export function localizeName(catalog: { id: string; name: string }[], id: string): string {
  return catalog.find((c) => c.id === id)?.name ?? id;
}

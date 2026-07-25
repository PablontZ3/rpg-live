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

/** Los que cuentan para numerar: los vencidos en combates ya acabados no salen en ninguna lista */
export const ON_STAGE = { OR: [{ isAlive: true }, { combatants: { some: { combat: { status: 'ACTIVE' as const } } } }] };

/** El nombre tal cual, o con el siguiente número si ya hay alguno: Goblin, Goblin 2, Goblin 3 */
export function nextEnemyName(taken: string[], name: string): string {
  const numbers = taken.filter((n) => isNumbered(n, name)).map((n) => (n === name ? 1 : Number(n.slice(name.length + 1))));
  return numbers.length === 0 ? name : `${name} ${Math.max(...numbers) + 1}`;
}

/** Si es ese nombre, con número o sin él */
export function isNumbered(displayName: string, name: string): boolean {
  return displayName === name || (displayName.startsWith(`${name} `) && /^\d+$/.test(displayName.slice(name.length + 1)));
}

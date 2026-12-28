/**
 * Réplica deliberada de backend/src/combat/combat.skills.ts:applySkillRank:
 * una habilidad con los valores de un rango (el mayor definido que no lo supere).
 */
export function skillAtRank(skill: any, rank: number): any {
  const applicable = Object.keys(skill.rankBonuses ?? {})
    .map(Number)
    .filter((r) => r <= rank)
    .sort((a, b) => b - a)[0];
  if (applicable === undefined) return skill;
  const { rankDescription, ...bonuses } = skill.rankBonuses[applicable];
  return { ...skill, ...bonuses };
}

/** Se puede usar fuera de combate. Réplica de backend/src/combat/combat.skills.ts:healsOutsideCombat */
export const healsOutsideCombat = (skill: any): boolean =>
  !skill.damageSource && (skill.target ?? 'self') !== 'enemy' && (skill.effects ?? []).some((e: any) => e.type === 'heal' || e.type === 'revive');

export const STAT_NAMES: Record<string, string> = { str: 'FUE', dex: 'DES', con: 'CON', int: 'INT', wis: 'SAB', cha: 'CAR', spd: 'VEL' };

export const signed = (n: number) => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);

/** A quién alcanza además del objetivo. La distancia es Manhattan: en diagonal son 2 casillas */
function areaText(area: number | 'all'): string {
  if (area === 'all') return 'a todos los enemigos';
  if (area === 1) return 'a los enemigos pegados al objetivo, no en diagonal';
  return `a los enemigos a ${area} casillas o menos del objetivo (en diagonal son 2)`;
}

/** Lo que conviene saber antes de abrir la ficha de una habilidad: si falla más y si alcanza a varios */
export function skillWarnings(s: any): string[] {
  const warnings: string[] = [];
  if (s.accuracyBonus < 0) warnings.push(`${signed(s.accuracyBonus)} para acertar`);
  if (s.area) warnings.push(s.area === 'all' ? 'a todos' : `área ${s.area}`);
  return warnings;
}

/** Todo lo que un rango puede cambiar, para que se note qué se gana al mejorar */
export function rankStats(skill: any, rank: number): [string, string][] {
  const s = skillAtRank(skill, rank);
  const rows: [string, string][] = [];
  if (s.damageDie) rows.push(['Dado de daño', String(s.damageDie).includes('d') ? s.damageDie : `1d${s.damageDie}`]);
  if (s.bonusDamageDie) rows.push(['Daño extra', s.bonusDamageDie]);
  if (s.damageMultiplier) rows.push(['Multiplicador de daño', `x${s.damageMultiplier}`]);
  if (s.accuracyBonus) rows.push(['Para acertar', `${signed(s.accuracyBonus)} a la tirada`]);
  if (s.critBonus) rows.push(['Prob. crítico', `+${Math.round(s.critBonus * 100)}%`]);
  for (const heal of (s.effects ?? []).filter((e: any) => e.type === 'heal')) {
    if (heal.maxHpRatio) rows.push(['Cura', `${Math.round(heal.maxHpRatio * 100)}% de la vida máxima`]);
    else if (heal.dice) rows.push(['Cura', `${heal.dice}${heal.stat ? ` + ${STAT_NAMES[heal.stat] ?? heal.stat}` : ''}`]);
    if (heal.multiplier) rows.push(['Multiplicador de cura', `x${heal.multiplier}`]);
  }
  if (s.area) rows.push(['También golpea', areaText(s.area)]);
  if (s.cost !== undefined) rows.push(['Coste', s.cost ? String(s.cost) : 'Gratis']);
  return rows;
}

/** Primer rango por encima de `rank` que cambia alguna cifra (hay rangos que solo son un paso intermedio) */
export function nextImprovedRank(skill: any, rank: number): number | null {
  const now = JSON.stringify(rankStats(skill, rank));
  for (let r = rank + 1; r <= (skill.maxRank ?? 10); r++) {
    if (JSON.stringify(rankStats(skill, r)) !== now) return r;
  }
  return null;
}

/** Réplica de backend/src/combat/combat.skills.ts:skillRequiredLevel: por debajo de ese nivel, lo aprendido queda bloqueado */
export function skillRequiredLevel(klass: any, skillId: string): number {
  if (!klass || klass.startingSkills?.includes(skillId)) return 1;
  const tiers = Object.entries(klass.skillTiers ?? {}).filter(([, ids]) => (ids as string[]).includes(skillId));
  return tiers.length > 0 ? Math.min(...tiers.map(([tier]) => Number(tier))) : 1;
}

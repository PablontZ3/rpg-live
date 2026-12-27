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

/** Todo lo que un rango puede cambiar, para que se note qué se gana al mejorar */
export function rankStats(skill: any, rank: number): [string, string][] {
  const s = skillAtRank(skill, rank);
  const rows: [string, string][] = [];
  if (s.damageDie) rows.push(['Dado de daño', String(s.damageDie).includes('d') ? s.damageDie : `1d${s.damageDie}`]);
  if (s.bonusDamageDie) rows.push(['Daño extra', s.bonusDamageDie]);
  if (s.damageMultiplier) rows.push(['Multiplicador de daño', `x${s.damageMultiplier}`]);
  if (s.accuracyBonus) rows.push(['Precisión', `${s.accuracyBonus > 0 ? '+' : ''}${s.accuracyBonus}`]);
  if (s.critBonus) rows.push(['Prob. crítico', `+${Math.round(s.critBonus * 100)}%`]);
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

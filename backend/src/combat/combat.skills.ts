/**
 * combat.skills.ts — interpretación pura de las habilidades de
 * content/skills.json: rango aprendido y qué hace cada `effect`.
 */

export type SupportKind = 'heal' | 'revive' | 'status';

export interface SupportEffect {
  kind: SupportKind;
  maxHpRatio?: number;
  status?: { statusId: string; duration: number };
}

export interface StatusApplication {
  statusId: string;
  duration: number;
}

/** Habilidad con los valores del rango aprendido (el mayor definido que no lo supere) */
export function applySkillRank<T extends { rankBonuses?: Record<string, any> }>(skill: T, rank: number): T {
  const applicable = Object.keys(skill.rankBonuses ?? {})
    .map(Number)
    .filter((r) => r <= rank)
    .sort((a, b) => b - a)[0];
  if (applicable === undefined) return skill;
  const { rankDescription, ...bonuses } = skill.rankBonuses![String(applicable)];
  return { ...skill, ...bonuses };
}

export function dealsDamage(skill: any): boolean {
  return skill.damageSource === 'weapon' || skill.damageSource === 'stat';
}

/**
 * Efecto de una habilidad de apoyo sobre un aliado, o null si el motor todavía
 * no sabe resolverla (transformaciones, invocaciones, buffs...).
 */
export function supportEffect(skill: any): SupportEffect | null {
  if (dealsDamage(skill)) return null;
  if (skill.healMultiplier) return { kind: 'heal' };
  switch (skill.effect) {
    case 'heal_massive':
      return { kind: 'heal', maxHpRatio: 0.8 };
    case 'revive_ally':
      return { kind: 'revive', maxHpRatio: 0.5 };
    case 'heal_over_time':
      return { kind: 'status', status: { statusId: 'regenerating', duration: 4 } };
    default:
      return null;
  }
}

/** Estado alterado que aplica una habilidad de daño al impactar */
export function statusOnHit(skill: any): StatusApplication | null {
  if (skill.statusEffect) {
    return { statusId: skill.statusEffect.statusId, duration: skill.statusEffect.duration ?? 3 };
  }
  const match = /^(stun|poison)_(\d+)_turns?$/.exec(skill.effect ?? '');
  if (!match) return null;
  return { statusId: match[1] === 'stun' ? 'stunned' : 'poisoned', duration: Number(match[2]) };
}

/** Fracción del daño infligido que recupera el atacante (`life_steal_50` → 0.5) */
export function lifeStealRatio(skill: any): number {
  const match = /^life_steal_(\d+)$/.exec(skill.effect ?? '');
  return match ? Number(match[1]) / 100 : 0;
}

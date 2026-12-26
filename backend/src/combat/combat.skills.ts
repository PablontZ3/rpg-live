/**
 * combat.skills.ts — interpretación pura de las habilidades de
 * content/skills.json: rango aprendido, a quién apuntan y qué efectos tienen.
 * El formato completo está en content/README.md.
 */

/** A quién afecta un efecto: al objetivo elegido, a quien la usa o a un bando entero */
export type EffectScope = 'target' | 'self' | 'allies' | 'enemies';
export type SkillTarget = 'enemy' | 'ally' | 'self';

export type SkillEffect = { on?: EffectScope; chance?: number } & (
  | { type: 'status'; statusId: string; duration: number }
  | { type: 'heal'; dice?: number | string; stat?: string; multiplier?: number; maxHpRatio?: number }
  | { type: 'revive'; maxHpRatio: number }
  | { type: 'lose_hp'; maxHpRatio: number }
  | { type: 'life_steal'; ratio: number }
  | { type: 'movement'; amount: number }
  | { type: 'summon'; enemyId: string; count?: number; duration?: number }
);

export const EFFECT_TYPES = ['status', 'heal', 'revive', 'lose_hp', 'life_steal', 'movement', 'summon'];
const EFFECT_SCOPES = ['target', 'self', 'allies', 'enemies'];
const SKILL_TARGETS = ['enemy', 'ally', 'self'];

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

export function skillEffects(skill: any): SkillEffect[] {
  return skill.effects ?? [];
}

export function skillTarget(skill: any): SkillTarget {
  return skill.target ?? (dealsDamage(skill) ? 'enemy' : 'self');
}

/** Un NPC no guarda estados alterados: solo le sirve (o le perjudica) lo que toque su vida o a otros */
export function canAffectNpc(skill: any): boolean {
  return dealsDamage(skill) || skillEffects(skill).some((e) => e.type !== 'status' || (e.on ?? 'target') !== 'target');
}

/** Hechizos, milagros y magia natural: lo que impide un silencio */
export function isSpell(skill: any): boolean {
  return !!skill.school && skill.school !== 'physical';
}

export function skillRange(skill: any): number {
  return skill.range ?? (skill.damageSource === 'weapon' ? 1 : 3);
}

/**
 * Errores de una habilidad escrita a mano en el JSON (vacío si es correcta).
 * `exists` comprueba si un id está en otro archivo de contenido.
 */
export function skillProblems(skill: any, exists: (type: 'status_effects' | 'enemies', id: string) => boolean): string[] {
  const problems: string[] = [];
  const ranks = Object.values(skill.rankBonuses ?? {}) as any[];
  const allEffects = [skill, ...ranks].flatMap(skillEffects) as any[];

  if (skill.damageSource && !dealsDamage(skill)) problems.push(`damageSource "${skill.damageSource}" desconocido`);
  if (!dealsDamage(skill) && skillEffects(skill).length === 0) problems.push('no hace daño ni tiene "effects"');
  if (skill.target && !SKILL_TARGETS.includes(skill.target)) problems.push(`target "${skill.target}" desconocido`);
  for (const effect of allEffects) {
    if (!EFFECT_TYPES.includes(effect.type)) problems.push(`efecto "${effect.type}" desconocido`);
    if (effect.on && !EFFECT_SCOPES.includes(effect.on)) problems.push(`"on": "${effect.on}" desconocido`);
    if (effect.type === 'status' && !exists('status_effects', effect.statusId)) problems.push(`no existe el estado "${effect.statusId}"`);
    if (effect.type === 'summon' && !exists('enemies', effect.enemyId)) problems.push(`no existe el enemigo "${effect.enemyId}"`);
  }
  return [...new Set(problems)];
}

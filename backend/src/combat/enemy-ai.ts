/**
 * enemy-ai.ts
 * ---------------------------------------------------------------------------
 * IA de combate de los enemigos, diseñada como un REGISTRO de comportamientos
 * en vez de una única función con ifs — así añadir un arquetipo nuevo
 * (tanqueador, agresivo, cobarde, lanzador de hechizos, soporte, jefe de
 * mazmorra, o algo a medida para una criatura concreta) es solo añadir una
 * entrada nueva a ENEMY_BEHAVIORS, sin tocar el motor de combate. Quién pelea de
 * lejos y quién cuida de los suyos está en KEEPS_DISTANCE y HELPS_ALLIES.
 *
 * Cada comportamiento recibe la lista de objetivos POTENCIALMENTE alcanzables
 * (ya filtrados por movimiento+alcance) y devuelve a cuál atacar, o `null` si
 * prefiere huir, como un cobarde malherido.
 */

export interface EnemyTargetCandidate {
  participantId: string;
  currentHp: number;
  distance: number; // casillas hasta el objetivo, ya con Manhattan
  armor: number; // Armadura con todo incluido
  packmates: number; // aliados del atacante que ya están pegados a él
  distanceToWard: number; // casillas entre él y el aliado más malherido del atacante
}

export interface EnemyBehaviorContext {
  selfHpRatio?: number;
}

export type EnemyBehaviorFn = (candidates: EnemyTargetCandidate[], context?: EnemyBehaviorContext) => string | null;

/**
 * Comportamiento por defecto pedido: ataca a cualquier objetivo alcanzable
 * este turno; si hay varios alcanzables, ataca al más débil (vida actual más
 * baja). "Más débil" está aislado aquí a propósito — cambiar el criterio
 * (ej. % de vida en vez de vida absoluta) es tocar una sola línea.
 */
const aggressiveWeakest: EnemyBehaviorFn = (candidates) => {
  if (candidates.length === 0) return null;
  const weakest = [...candidates].sort((a, b) => a.currentHp - b.currentHp)[0];
  return weakest.participantId;
};

const tank: EnemyBehaviorFn = (candidates) => {
  if (candidates.length === 0) return null;
  const closest = [...candidates].sort((a, b) => a.distance - b.distance)[0];
  return closest.participantId;
};

/** Un cobarde con menos de esta fracción de vida huye en vez de atacar */
export const COWARD_FLEES_BELOW = 0.3;

const coward: EnemyBehaviorFn = (candidates, context) => {
  if (candidates.length === 0) return null;
  if ((context?.selfHpRatio ?? 1) < COWARD_FLEES_BELOW) return null;
  const weakest = [...candidates].sort((a, b) => a.currentHp - b.currentHp)[0];
  return weakest.participantId;
};

const boss: EnemyBehaviorFn = (candidates) => {
  if (candidates.length === 0) return null;
  const strongest = [...candidates].sort((a, b) => b.currentHp - a.currentHp)[0];
  return strongest.participantId;
};

const spellcaster: EnemyBehaviorFn = (candidates) => {
  if (candidates.length === 0) return null;
  const weakest = [...candidates].sort((a, b) => a.currentHp - b.currentHp)[0];
  return weakest.participantId;
};

const support: EnemyBehaviorFn = (candidates) => {
  if (candidates.length === 0) return null;
  const weakest = [...candidates].sort((a, b) => a.currentHp - b.currentHp)[0];
  return weakest.participantId;
};

const by = (score: (candidate: EnemyTargetCandidate) => number): EnemyBehaviorFn => (candidates) =>
  [...candidates].sort((a, b) => score(a) - score(b) || a.currentHp - b.currentHp)[0]?.participantId ?? null;

/** Caza en grupo: se echa sobre quien ya tiene encima a otro de los suyos */
const pack = by((c) => -c.packmates);

/** Va a por quien lleva peor armadura: magos y curanderos */
const assassin = by((c) => c.armor);

/** Protege al aliado más malherido: ataca al enemigo que lo tiene más cerca */
const guardian = by((c) => c.distanceToWard);

/** Imprevisible: cualquiera que tenga a tiro */
const erratic: EnemyBehaviorFn = (candidates) => candidates[Math.floor(Math.random() * candidates.length)]?.participantId ?? null;

export const ENEMY_BEHAVIORS: Record<string, EnemyBehaviorFn> = {
  aggressive_weakest: aggressiveWeakest,
  tank,
  coward,
  boss,
  spellcaster,
  support,
  pack,
  assassin,
  guardian,
  berserker: tank, // al más cercano, y cuanto más herido, más habilidades (skillChanceFor)
  erratic,
};

/** Se quedan lo más lejos que les deje el alcance de lo que van a usar */
export const KEEPS_DISTANCE = new Set(['spellcaster', 'support']);
/** Curan y refuerzan a los suyos antes que atacar */
export const HELPS_ALLIES = new Set(['support']);

/** Cuánto sube la probabilidad de usar habilidades de un furioso a punto de caer */
const BERSERKER_FURY = 0.5;

export function skillChanceFor(behavior: string | undefined, base: number, hpRatio: number): number {
  return behavior === 'berserker' ? Math.min(1, base + BERSERKER_FURY * (1 - hpRatio)) : base;
}

export function resolveEnemyBehavior(behaviorKey: string | undefined): EnemyBehaviorFn {
  return ENEMY_BEHAVIORS[behaviorKey ?? 'aggressive_weakest'] ?? aggressiveWeakest;
}

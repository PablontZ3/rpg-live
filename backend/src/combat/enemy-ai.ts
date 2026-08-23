/**
 * enemy-ai.ts
 * ---------------------------------------------------------------------------
 * IA de combate de los enemigos, diseñada como un REGISTRO de comportamientos
 * en vez de una única función con ifs — así añadir un arquetipo nuevo
 * (tanqueador, agresivo, cobarde, lanzador de hechizos, soporte, jefe de
 * mazmorra, o algo a medida para una criatura concreta) es solo añadir una
 * entrada nueva a ENEMY_BEHAVIORS, sin tocar el motor de combate.
 *
 * Cada comportamiento recibe la lista de objetivos POTENCIALMENTE alcanzables
 * (ya filtrados por movimiento+alcance) y devuelve a cuál atacar, o `null` si
 * decide no actuar (por ahora eso nunca pasa con el comportamiento por
 * defecto, pero un "cobarde" que huye en vez de atacar sí podría devolver null).
 */

export interface EnemyTargetCandidate {
  participantId: string;
  currentHp: number;
  distance: number; // casillas hasta el objetivo, ya con Manhattan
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

const coward: EnemyBehaviorFn = (candidates, context?: { selfHpRatio: number }) => {
  if (candidates.length === 0) return null;
  if (context && context.selfHpRatio < 0.3) return null;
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

export const ENEMY_BEHAVIORS: Record<string, EnemyBehaviorFn> = {
  aggressive_weakest: aggressiveWeakest,
  tank,
  coward,
  boss,
  spellcaster,
  support,
};

export function resolveEnemyBehavior(behaviorKey: string | undefined): EnemyBehaviorFn {
  return ENEMY_BEHAVIORS[behaviorKey ?? 'aggressive_weakest'] ?? aggressiveWeakest;
}

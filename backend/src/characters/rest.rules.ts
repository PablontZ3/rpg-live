/** Reglas puras de los descansos del grupo (sin NestJS ni Prisma) */

export const REST_TYPES = ['short', 'long'] as const;
export type RestType = (typeof REST_TYPES)[number];

/** Parte de la vida y del recurso máximos que devuelve un descanso corto */
const SHORT_REST_RECOVERY = 0.5;

interface Vitals {
  hp: number;
  mp: number;
}

/** Cómo queda un personaje: el largo lo devuelve todo y levanta a los caídos; el corto, la mitad y solo a quien sigue en pie */
export function restedVitals(type: RestType, current: Vitals, max: Vitals): Vitals {
  if (type === 'long') return { ...max };
  const recover = (now: number, top: number) => Math.max(now, Math.min(top, now + Math.ceil(top * SHORT_REST_RECOVERY)));
  return { hp: current.hp <= 0 ? 0 : recover(current.hp, max.hp), mp: recover(current.mp, max.mp) };
}

/** Con qué queda quien vuelve en sí tras una derrota. Nunca quita: si ya lo han curado de otra forma, sigue como estaba */
export const recovered = (now: number, max: number, share: number) => Math.max(now, Math.ceil(max * share));

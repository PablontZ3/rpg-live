import type { MainStatKey } from '../combat/combat.formulas';

/**
 * Reglas puras de las pericias (content/proficiencies.json): Acrobacias, Historia… cada una con su
 * atributo. El trasfondo y los rasgos dan ventaja o desventaja en algunas. En pantalla se llaman
 * «pericias» porque «Habilidades» son las de combate (skills.json).
 * Réplica en frontend/src/lib/proficiencies.ts: si cambia una, cambia la otra.
 */

export type Edge = 'advantage' | 'disadvantage';

export interface Proficiency {
  id: string;
  name: string;
  stat: MainStatKey;
  description?: string;
  /** La que se le propone al otro en una tirada enfrentada: al Sigilo, Percepción */
  opposedBy?: string;
}

/** Lo que da ventajas: un trasfondo o un rasgo. Las listas son ids de pericias */
export interface EdgeSource {
  name: string;
  category?: string;
  advantages?: string[];
  disadvantages?: string[];
}

/** Cómo se tira y por qué: «Ventaja por Mercader». Sin nada que lo cambie, los dos son `null` */
export interface EdgeResult {
  edge: Edge | null;
  reason: string | null;
}

/** De los rasgos solo cuenta el primero de cada tipo: los personajes anteriores podían repetirlos */
export function countedTraits<T extends EdgeSource>(traits: T[]): T[] {
  return traits.filter((t, i) => traits.findIndex((other) => other.category === t.category) === i);
}

/** En estos niveles gana ventaja en una pericia más, a su elección */
export const PROFICIENCY_LEVELS = [5, 10, 15];

export const proficiencySlots = (level: number) => PROFICIENCY_LEVELS.filter((l) => level >= l).length;

/** Lo ganado al subir de nivel. Quien baja deja de contar con las últimas, y las recupera al volver a subir */
export function learnedSource(level: number, learned: string[] = []): EdgeSource {
  return { name: 'experiencia', advantages: learned.slice(0, proficiencySlots(level)) };
}

/** Por qué no puede ganar ventaja en esa pericia, o `null` si puede */
export function learnProblem(level: number, learned: string[], sources: EdgeSource[], proficiency: Proficiency): string | null {
  if (learned.length >= proficiencySlots(level)) {
    const next = PROFICIENCY_LEVELS[learned.length];
    return next ? `La próxima pericia se elige en el nivel ${next}.` : 'Ya has elegido todas las pericias que dan los niveles.';
  }
  return sources.some((s) => s.advantages?.includes(proficiency.id)) ? `Ya tienes ventaja en ${proficiency.name}.` : null;
}

const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`);

/** No se acumulan, y una de cada se anulan, haya las que haya */
export function edgeOn(sources: EdgeSource[], proficiencyId: string | null | undefined, fromMaster?: Edge | null): EdgeResult {
  const giving = (key: 'advantages' | 'disadvantages', edge: Edge) => [
    ...sources.filter((s) => !!proficiencyId && s[key]?.includes(proficiencyId)).map((s) => s.name),
    ...(fromMaster === edge ? ['el máster'] : []),
  ];
  const good = giving('advantages', 'advantage');
  const bad = giving('disadvantages', 'disadvantage');
  if (good.length > 0 && bad.length > 0) return { edge: null, reason: `Se anulan: ventaja por ${list(good)} y desventaja por ${list(bad)}` };
  if (good.length > 0) return { edge: 'advantage', reason: `Ventaja por ${list(good)}` };
  if (bad.length > 0) return { edge: 'disadvantage', reason: `Desventaja por ${list(bad)}` };
  return { edge: null, reason: null };
}

/** Errores típicos en las ventajas de un trasfondo o un rasgo */
export function edgeProblems({ advantages = [], disadvantages = [] }: EdgeSource, isProficiency: (id: string) => boolean): string[] {
  return [
    ...[...advantages, ...disadvantages].filter((id) => !isProficiency(id)).map((id) => `no existe la pericia "${id}"`),
    ...advantages.filter((id) => disadvantages.includes(id)).map((id) => `da ventaja y desventaja en "${id}"`),
  ];
}

/** Una tirada ya escrita (aventuras, viajes, derrotas) lleva una pericia de su mismo atributo */
export function contentCheckProblem(check: { label: string; stat: string; proficiency?: string }, proficiencies: Proficiency[]): string | null {
  const proficiency = proficiencies.find((p) => p.id === check.proficiency);
  if (!proficiency) return `la tirada «${check.label}» no tiene una pericia que exista`;
  return proficiency.stat === check.stat ? null : `la tirada «${check.label}» es de "${check.stat}" y su pericia, de "${proficiency.stat}"`;
}

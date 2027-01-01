/**
 * Reglas puras de la personalización (sin NestJS ni Prisma). Las opciones viven
 * en content/customization.json; el formato está en content/README.md. Son solo
 * narrativas, menos los rasgos, que dan ventaja o desventaja en algunas pericias.
 */

import { SVG_PATH } from '../content/icons.rules';

export type StyleField = 'portrait' | 'color' | 'title' | 'trait';

export interface CustomizationOption {
  id: string;
  type: StyleField;
  name: string;
  category?: string; // agrupa retratos y rasgos en pantalla
  path?: string; // retrato: el atributo `d` de un SVG de 512×512
  suggestedFor?: string[]; // retrato: ids de clase, de raza o NPC_PORTRAIT
  hex?: string; // color
  minLevel?: number; // título: desde qué nivel se puede elegir
  description?: string; // rasgo
  advantages?: string[]; // rasgo: ids de proficiencies.json
  disadvantages?: string[];
}

/** Uno de cada: los tres son obligatorios */
export const TRAIT_KINDS: [category: string, one: string][] = [['Virtudes', 'una virtud'], ['Defectos', 'un defecto'], ['Manías', 'una manía']];
export const MAX_TRAITS = TRAIT_KINDS.length;
/** En `suggestedFor`, el retrato de un NPC al que el máster no le ha puesto otro */
export const NPC_PORTRAIT = 'npc';

const FIELD_NAMES: Record<StyleField, string> = { portrait: 'retrato', color: 'color', title: 'título', trait: 'rasgo' };

/** Por qué no se puede elegir, o `null` si se puede */
export function styleError(type: StyleField, option: CustomizationOption | undefined, level: number): string | null {
  if (option?.type !== type) return `Ese ${FIELD_NAMES[type]} no existe.`;
  if (level < (option.minLevel ?? 1)) return `El título «${option.name}» se consigue en el nivel ${option.minLevel}.`;
  return null;
}

/** Por qué no vale esa elección de rasgos, o `null` si vale */
export function traitsError(traits: Pick<CustomizationOption, 'category'>[]): string | null {
  const missing = TRAIT_KINDS.filter(([category]) => !traits.some((t) => t.category === category)).map(([, one]) => one);
  if (missing.length > 0) return `Elige un rasgo de cada tipo. Falta ${missing.join(', ').replace(/, ([^,]*)$/, ' y $1')}.`;
  return traits.length > TRAIT_KINDS.length ? 'Solo se elige un rasgo de cada tipo.' : null;
}

/** Errores típicos al editar customization.json a mano. `isOwner` dice si un id es de una clase o de una raza */
export function customizationProblems(option: CustomizationOption, isOwner: (id: string) => boolean): string[] {
  const problems: string[] = [];
  if (!(option.type in FIELD_NAMES)) problems.push(`el tipo "${option.type}" no existe`);
  if (!option.name) problems.push('le falta `name`');
  if (option.type === 'portrait') {
    if (!SVG_PATH.test(option.path ?? '')) problems.push('`path` debe ser el atributo `d` de un SVG');
    for (const id of option.suggestedFor ?? []) if (!isOwner(id)) problems.push(`no existe la clase o raza "${id}"`);
  }
  if (option.type === 'color' && !/^#[0-9a-f]{6}$/i.test(option.hex ?? '')) problems.push('`hex` debe ser como "#4fb3ae"');
  if (option.type === 'trait' && !TRAIT_KINDS.some(([category]) => category === option.category)) problems.push(`\`category\` debe ser ${TRAIT_KINDS.map(([c]) => c).join(', ')}`);
  if (option.minLevel !== undefined) {
    if (option.type !== 'title') problems.push('`minLevel` solo vale en los títulos');
    else if (!(Number.isInteger(option.minLevel) && option.minLevel >= 1)) problems.push('`minLevel` debe ser un entero positivo');
  }
  return problems;
}

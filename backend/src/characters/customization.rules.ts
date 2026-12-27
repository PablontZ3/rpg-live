/**
 * Reglas puras de la personalización (sin NestJS ni Prisma). Las opciones viven
 * en content/customization.json; el formato está en content/README.md. Son solo
 * narrativas: nada de esto cambia una tirada.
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
}

export const MAX_TRAITS = 3;
/** En `suggestedFor`, el retrato de un NPC al que el máster no le ha puesto otro */
export const NPC_PORTRAIT = 'npc';

const FIELD_NAMES: Record<StyleField, string> = { portrait: 'retrato', color: 'color', title: 'título', trait: 'rasgo' };

/** Por qué no se puede elegir, o `null` si se puede */
export function styleError(type: StyleField, option: CustomizationOption | undefined, level: number): string | null {
  if (option?.type !== type) return `Ese ${FIELD_NAMES[type]} no existe.`;
  if (level < (option.minLevel ?? 1)) return `El título «${option.name}» se consigue en el nivel ${option.minLevel}.`;
  return null;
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
  if (option.minLevel !== undefined) {
    if (option.type !== 'title') problems.push('`minLevel` solo vale en los títulos');
    else if (!(Number.isInteger(option.minLevel) && option.minLevel >= 1)) problems.push('`minLevel` debe ser un entero positivo');
  }
  return problems;
}

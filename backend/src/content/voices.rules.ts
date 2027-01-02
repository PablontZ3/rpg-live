/**
 * Reglas puras de las voces (sin NestJS ni Prisma). Viven en content/voices.json;
 * el formato está en content/README.md. Solo cambian cómo suena lo que se lee.
 */

import { isNumbered } from '../campaigns/enemy-names';

export interface Voice {
  id: string;
  name: string;
  gender: 'female' | 'male'; // qué voz del dispositivo se busca
  pitch: number; // 1 = la suya; menos, más grave
  rate: number; // 1 = la suya; menos, más lenta
  neural: number[]; // cuáles valen de la voz descargable
  enemyCategories?: string[]; // los enemigos de esas categorías hablan así
}

/** Cuántas trae la voz descargable (frontend/src/lib/voice/files.ts) */
export const NEURAL_VOICES = 10;

/** Cómo suena quien habla: la del NPC con ese nombre o, si es un enemigo, la de su categoría. `null` = que la elija cada pantalla */
export function voiceOfSpeaker(
  speaker: string,
  npcs: { name: string; voiceId: string | null }[],
  enemies: { displayName: string | null; category?: string }[],
  voices: Voice[],
): string | null {
  const npc = npcs.find((n) => n.name === speaker);
  if (npc) return npc.voiceId;
  // El máster elige «Goblin» aunque en pie solo queden Goblin 2 y Goblin 3
  const category = (enemies.find((e) => e.displayName === speaker) ?? enemies.find((e) => e.displayName && isNumbered(e.displayName, speaker)))?.category;
  return voices.find((v) => !!category && v.enemyCategories?.includes(category))?.id ?? null;
}

/** Errores típicos al editar voices.json a mano */
export function voiceProblems(voices: Voice[], categories: string[]): string[] {
  const inRange = (n: unknown) => typeof n === 'number' && n >= 0.5 && n <= 2;
  return voices.flatMap(({ id, name, gender, pitch, rate, neural, enemyCategories = [] }) => [
    ...(name ? [] : ['le falta `name`']),
    ...(['female', 'male'].includes(gender) ? [] : ['`gender` es `female` o `male`']),
    ...(inRange(pitch) && inRange(rate) ? [] : ['`pitch` y `rate` van de 0.5 a 2']),
    ...(neural?.length && neural.every((n) => Number.isInteger(n) && n >= 0 && n < NEURAL_VOICES) ? [] : [`\`neural\` necesita números del 0 al ${NEURAL_VOICES - 1}`]),
    ...enemyCategories.filter((c) => !categories.includes(c)).map((c) => `no hay enemigos de la categoría "${c}"`),
  ].map((problem) => `voices.json, "${id}": ${problem}`));
}

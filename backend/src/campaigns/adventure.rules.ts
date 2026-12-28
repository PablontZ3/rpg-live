/** Por dónde va el máster en una aventura preparada (content/adventures.json) y qué ha pasado en cada escena */
export interface AdventureProgress {
  adventureId: string;
  rev: number; // sube con cada cambio: gana el más nuevo si hay dos pantallas abiertas
  scene: number;
  done: string[]; // "escena:paso"
  since: string; // cuándo se empezó: lo narrado antes es de otra vez
  questId?: string;
  placed?: { scene: number; enemyInstanceIds: string[]; combatId?: string }; // los enemigos del último combate preparado
  results: Record<string, SceneResult>;
}

export interface SceneResult {
  choice?: string;
  check?: boolean;
  combat?: 'victory' | 'defeat';
  defeats?: number;
}

const isText = (value: unknown, max = 200): value is string => typeof value === 'string' && value.length > 0 && value.length <= max;
const textList = (value: unknown, max: number): string[] => (Array.isArray(value) ? value.filter((v) => isText(v)).slice(0, max) : []);

function readResult(raw: any): SceneResult {
  return {
    ...(isText(raw?.choice) ? { choice: raw.choice } : {}),
    ...(typeof raw?.check === 'boolean' ? { check: raw.check } : {}),
    ...(raw?.combat === 'victory' || raw?.combat === 'defeat' ? { combat: raw.combat } : {}),
    ...(Number.isInteger(raw?.defeats) && raw.defeats > 0 ? { defeats: Math.min(raw.defeats, 99) } : {}),
  };
}

/** Se queda solo con lo que se conoce. `null` si no es el progreso de una aventura que exista */
export function readProgress(raw: any, adventures: { id: string; scenes: unknown[] }[]): AdventureProgress | null {
  const adventure = adventures.find((a) => a.id === raw?.adventureId);
  if (!adventure) return null;
  const isScene = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < adventure.scenes.length;
  const { placed } = raw;
  return {
    adventureId: adventure.id,
    rev: Number.isSafeInteger(raw.rev) && raw.rev > 0 ? raw.rev : 1,
    scene: isScene(raw.scene) ? raw.scene : 0,
    done: textList(raw.done, 200),
    since: isText(raw.since, 40) ? raw.since : '',
    ...(isText(raw.questId) ? { questId: raw.questId } : {}),
    ...(isScene(placed?.scene)
      ? { placed: { scene: placed.scene, enemyInstanceIds: textList(placed.enemyInstanceIds, 100), ...(isText(placed.combatId) ? { combatId: placed.combatId } : {}) } }
      : {}),
    results: Object.fromEntries(adventure.scenes.flatMap((_, i) => (raw.results?.[i] ? [[String(i), readResult(raw.results[i])]] : []))),
  };
}

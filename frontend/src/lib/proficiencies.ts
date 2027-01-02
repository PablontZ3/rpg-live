import { useCatalog } from '@/hooks/useCatalog';
import { CustomizationOption, useCustomization } from './customization';
import { STAT_NAMES } from './skills';
import { AbilityCheck, Character } from './types';

/** Una entrada de content/proficiencies.json. «Pericias», porque «Habilidades» son las de combate */
export interface Proficiency {
  id: string;
  name: string;
  stat: string;
  description?: string;
  opposedBy?: string; // la que se propone al otro en una enfrentada
}

export type Edge = 'advantage' | 'disadvantage';
export interface EdgeSource {
  name: string;
  category?: string;
  advantages?: string[];
  disadvantages?: string[];
}
export interface EdgeResult {
  edge: Edge | null;
  reason: string | null;
}

export const STAT_FULL_NAMES: Record<string, string> = { str: 'Fuerza', dex: 'Destreza', con: 'Constitución', int: 'Inteligencia', wis: 'Sabiduría', cha: 'Carisma', spd: 'Velocidad' };
export const EDGE_LABELS: Record<Edge, string> = { advantage: '▲ ventaja', disadvantage: '▼ desventaja' };
export const EDGE_COLORS: Record<Edge, string> = { advantage: 'text-arcane-400', disadvantage: 'text-ember-400' };

/** Réplica de backend/src/characters/customization.rules.ts:TRAIT_KINDS */
export const TRAIT_KINDS: [category: string, one: string][] = [['Virtudes', 'una virtud'], ['Defectos', 'un defecto'], ['Manías', 'una manía']];

export const useProficiencies = () => useCatalog<Proficiency>('proficiencies');

/** Réplica de backend/src/dice/proficiency.rules.ts: en estos niveles gana ventaja en una pericia más */
export const PROFICIENCY_LEVELS = [5, 10, 15];
const proficiencySlots = (level: number) => PROFICIENCY_LEVELS.filter((l) => level >= l).length;
export const pendingProficiencies = ({ level, learnedProficiencies = [] }: Pick<Character, 'level' | 'learnedProficiencies'>) => Math.max(0, proficiencySlots(level) - learnedProficiencies.length);

const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`);

/** Réplica de backend/src/dice/proficiency.rules.ts:edgeOn */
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

/** Los rasgos que cuentan: el primero de cada tipo. Los personajes anteriores podían repetirlos */
export function countedTraits(options: CustomizationOption[], traitIds: string[] = []): CustomizationOption[] {
  const traits = traitIds.map((id) => options.find((o) => o.type === 'trait' && o.id === id)).filter((t) => !!t);
  return traits.filter((t, i) => traits.findIndex((other) => other.category === t.category) === i);
}

/** «una virtud y una manía», o vacío si no le falta ninguno (o aún no ha llegado el catálogo) */
export function missingTraits(options: CustomizationOption[], traitIds?: string[]): string {
  if (options.length === 0) return '';
  const has = countedTraits(options, traitIds).map((t) => t.category);
  return list(TRAIT_KINDS.filter(([category]) => !has.includes(category)).map(([, one]) => one));
}

/** Lo que da ventaja o desventaja a cada personaje */
export function useEdgeSources(): (character: Partial<Pick<Character, 'backgroundId' | 'traitIds' | 'level' | 'learnedProficiencies'>>) => EdgeSource[] {
  const backgrounds = useCatalog<EdgeSource & { id: string }>('backgrounds');
  const options = useCustomization();
  return ({ backgroundId, traitIds, level = 1, learnedProficiencies = [] }) => [
    ...backgrounds.filter((b) => b.id === backgroundId),
    ...countedTraits(options, traitIds),
    { name: 'experiencia', advantages: learnedProficiencies.slice(0, proficiencySlots(level)) },
  ];
}

/** Lo que elige el desplegable: una pericia o, sin ella, un atributo */
export function checkTarget(value: string, proficiencies: Proficiency[]): { stat: string; proficiencyId: string | null } {
  const proficiency = proficiencies.find((p) => p.id === value);
  return proficiency ? { stat: proficiency.stat, proficiencyId: proficiency.id } : { stat: value, proficiencyId: null };
}

/** «Persuasión (CAR)», o «CAR» si es solo del atributo */
export function checkName({ stat, proficiencyId }: { stat: string; proficiencyId?: string | null }, proficiencies: Proficiency[]): string {
  const name = proficiencies.find((p) => p.id === proficiencyId)?.name;
  return name ? `${name} (${STAT_NAMES[stat]})` : STAT_NAMES[stat] ?? stat;
}

/** La probabilidad de conseguirlo, de 0 a 1 */
export function chanceOf(modifier: number, difficulty: number, edge: Edge | null): number {
  const once = Math.min(1, Math.max(0, (21 - (difficulty - modifier)) / 20));
  if (!edge) return once;
  return edge === 'advantage' ? 1 - (1 - once) ** 2 : once ** 2;
}

/** «17», o «17 y 6, cuenta el 17» */
export const diceText = ({ die, otherDie }: Pick<AbilityCheck['rolls'][number], 'die' | 'otherDie'>) => (otherDie == null ? `${die}` : `${die} y ${otherDie}, cuenta el ${die}: ${die}`);

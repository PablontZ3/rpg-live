import { AbilityCheck, Adventure, AdventureProgress, AdventureScene, Character, ChronicleEntry, CoreStats, GameEvent, SceneChange, SceneResult } from './types';
import { Edge, chanceOf } from './proficiencies';
import { optionLabel } from './votes';

const EMPTY = { rev: 1, scene: 0, done: [], since: '', results: {} };

/** Lo último que ha pasado en la campaña, para no confundirlo con lo que pase en la aventura que empieza ahora */
export function startAdventure(adventureId: string, happened: { createdAt: string }[]): AdventureProgress {
  return { ...EMPTY, adventureId, since: happened.reduce((last, { createdAt }) => (createdAt > last ? createdAt : last), '') };
}

/** Antes se guardaba en el navegador del máster. Se recoge una vez y se borra */
export function takeSavedInBrowser(campaignId: string): AdventureProgress | null {
  const key = `rpg_adventure_${campaignId}`;
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
    localStorage.removeItem(key);
    return typeof saved?.adventureId === 'string' ? { ...EMPTY, ...saved } : null;
  } catch {
    return null;
  }
}

/** La hazaña que deja en la crónica al completar su misión */
export const deedOf = (adventure: Adventure) => adventure.scenes.find((s) => s.quest?.deed)?.quest?.deed;

/**
 * Lo que dice la crónica si esa historia ya ha terminado en el mundo de la partida. `world` trae lo último que le ha
 * pasado a cada uno: si después volvió, o en esta rama no ocurrió, no cuenta. Lo que otros hacen a la vez, tampoco.
 */
export function alreadyHappened(adventure: Adventure, world: ChronicleEntry[]): ChronicleEntry | undefined {
  const deed = deedOf(adventure);
  return world.find((e) => !e.isParallel && e.subjectId === deed?.subjectId && e.outcomeId === deed.outcome);
}

/** Si el grupo ha completado su misión en esta campaña */
export const isFinished = (adventure: Adventure, quests: { title: string; completed: boolean }[]) =>
  adventure.scenes.some((s) => s.quest && quests.some((q) => q.completed && q.title === s.quest!.title));

const latest = <T extends { createdAt: string }>(list: T[]): T | undefined =>
  list.reduce<T | undefined>((last, item) => (!last || item.createdAt > last.createdAt ? item : last), undefined);

/** La última vez que se planteó esa decisión en esta aventura. El máster ha podido añadirle opciones, que van detrás */
export const decisionOf = (options: AdventureScene['options'], events: GameEvent[], since: string) =>
  options && latest(events.filter((e) => e.type === 'DECISION' && !e.cancelled && e.createdAt > since && options.every((o, i) => !!e.options?.[i] && optionLabel(e.options[i]) === optionLabel(o))));

/** La última vez que se pidió esa tirada en esta aventura */
export const checkOf = (label: string | undefined, checks: AbilityCheck[], since: string) =>
  label ? latest(checks.filter((c) => c.label === label && c.createdAt > since)) : undefined;

type Roller = Pick<Character, 'id' | 'currentHp' | 'maxHp' | 'modifiers'>;

/** Quién tira de entrada: todos, si a todos les toca, o quien mejor lo hace de los que están en pie */
export function usualRollers<T extends Roller>({ stat, difficulty, everyone }: NonNullable<AdventureScene['check']>, characters: T[], edgeOf: (character: T) => Edge | null = () => null): T[] {
  if (everyone) return characters;
  const standing = characters.filter((c) => c.currentHp > 0);
  const modifier = (c: T) => c.modifiers?.[stat as keyof CoreStats] ?? 0;
  const score = (c: T) => chanceOf(modifier(c), difficulty, edgeOf(c)) * 100 + modifier(c) / 100; // a igual probabilidad, quien más suma
  return (standing.length > 0 ? standing : characters).reduce<T[]>((best, c) => (best.length === 0 || score(c) > score(best[0]) ? [c] : best), []);
}

/** Lo que pierde cada uno de los que han fallado. Una trampa no tumba a nadie */
export const lifeLostBy = <T extends Roller>({ rolls }: AbilityCheck, part: number, characters: T[]): { character: T; amount: number }[] =>
  characters
    .filter((c) => rolls.some((r) => r.characterId === c.id && !r.success))
    .map((character) => ({ character, amount: Math.min(Math.floor((character.maxHp ?? character.currentHp) * part), character.currentHp - 1) }))
    .filter(({ amount }) => amount > 0);

/** Si tiran varios, sale bien cuando lo consigue al menos la mitad */
export const isCheckPassed = ({ rolls }: AbilityCheck) => rolls.filter((r) => r.success).length * 2 >= rolls.length;

/** Lo que han dado de sí las decisiones y las tiradas ya cerradas de cada escena */
export function settledResults(adventure: Adventure, { since, results }: AdventureProgress, events: GameEvent[], checks: AbilityCheck[]): Record<string, SceneResult> {
  const settled = { ...results };
  adventure.scenes.forEach((scene, i) => {
    const choice = decisionOf(scene.options, events, since)?.resolution;
    if (choice) settled[i] = { ...settled[i], choice };
    const check = checkOf(scene.check?.label, checks, since);
    if (check && !check.isOpen && check.rolls.length > 0) settled[i] = { ...settled[i], check: isCheckPassed(check) };
  });
  return settled;
}

/** Lo que ha cambiado en una escena por lo que decidieron o consiguieron antes, o en ella misma */
export const changesIn = (adventure: Adventure, { results }: AdventureProgress, scene: number): SceneChange[] =>
  adventure.scenes
    .flatMap(({ options, check }, i) => {
      const result = results[i] ?? {};
      return [
        ...(options?.find((o) => o.label === result.choice)?.changes ?? []),
        ...((result.check === undefined ? undefined : result.check ? check?.onSuccess : check?.onFailure) ?? []),
      ];
    })
    .filter((change) => change.scene === scene + 1);

/** Quién sale con ventaja en el combate de la escena. Si se la han ganado los dos bandos, se anula (`null`) */
export function advantageIn(changes: SceneChange[]): SceneChange['initiative'] | null {
  const sides = new Set(changes.flatMap((change) => change.initiative ?? []));
  return sides.size > 1 ? null : [...sides][0];
}

/** Lo que se cuenta a los jugadores al acabar */
export function adventureSummary(adventure: Adventure, { results }: AdventureProgress, characters: { name: string; level: number }[]): string {
  const scenes = adventure.scenes.map((scene, i) => ({ scene, result: results[i] ?? {} }));
  const choices = scenes.flatMap(({ result }) => (result.choice ? [`· ${result.choice}`] : []));
  const checks = scenes.flatMap(({ scene, result }) => (scene.check && result.check !== undefined ? [`· ${scene.check.label}: ${result.check ? 'lo conseguisteis' : 'no salió'}`] : []));
  const won = scenes.filter(({ result }) => result.combat === 'victory').map(({ scene }) => scene.title);
  const defeats = scenes.reduce((sum, { result }) => sum + (result.defeats ?? 0), 0);
  const fights = [
    ...(won.length > 0 ? [`Combates ganados: ${won.join(', ')}.`] : []),
    ...(defeats > 0 ? [`Caísteis ${defeats === 1 ? 'una vez' : `${defeats} veces`}, y aun así seguisteis.`] : []),
  ];
  return [
    `Fin de «${adventure.name}».`,
    ...(choices.length > 0 ? [`Lo que decidisteis:\n${choices.join('\n')}`] : []),
    ...(checks.length > 0 ? [`Lo que intentasteis:\n${checks.join('\n')}`] : []),
    ...(fights.length > 0 ? [fights.join(' ')] : []),
    `La historia la escribisteis: ${characters.map((c) => `${c.name} (nivel ${c.level})`).join(', ')}.`,
  ].join('\n\n');
}

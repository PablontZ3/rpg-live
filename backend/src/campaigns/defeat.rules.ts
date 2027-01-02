/**
 * defeat.rules.ts — qué pasa cuando el grupo pierde un combate (sin NestJS ni
 * Prisma). Las salidas están en content/defeats.json; el máster elige una y
 * puede cambiar el texto, los días y el oro antes de contarla.
 */
const STATS = ['str', 'dex', 'con', 'int', 'wis', 'cha', 'spd'];
export const MAX_DEFEAT_DAYS = 90;

export interface Defeat {
  id: string;
  name: string;
  description: string;
  /** Lo que se lee a los jugadores */
  text: string;
  hint?: string;
  /** Tras quiénes encaja: categorías de enemies.json. Si falta, tras cualquiera */
  foes?: string[];
  /** Solo encaja si se luchó ahí: ids de zones.json o de places.json */
  zones?: string[];
  places?: string[];
  check?: { label: string; stat: string; difficulty: number; success: string; failure: string };
  /** Con qué parte de la vida y del recurso vuelven en sí, de 0 a 1 */
  recovery: number;
  days: number;
  /** Qué parte de su oro pierde cada uno, de 0 a 1 */
  goldLoss: number;
  /** Despiertan en el pueblo o la ciudad más cercana, si están en el mapa del mundo */
  refuge?: boolean;
}

/** La última derrota, hasta que el máster la da por resuelta o empieza otro combate (`Campaign.defeat`) */
export interface OpenDefeat {
  combatId: string;
  /** De qué categorías eran los enemigos */
  foes: string[];
  /** Dónde se luchó, si se sabe (`Combat.mapZone` y `mapPlace`) */
  zone?: string | null;
  place?: string | null;
  /** Lo que ha elegido el máster; null = aún nada */
  defeatId: string | null;
  /** Cuándo de verdad, para no confundir su tirada con otra anterior */
  since: string;
}

/** Lo que pierde cada uno. Quien no tiene nada no sale */
export const goldTaken = (party: { id: string; gold: number }[], share: number) =>
  party.map(({ id, gold }) => ({ characterId: id, gold: Math.floor(gold * share) })).filter((t) => t.gold > 0);

const vitalsText = (share: number) =>
  share >= 1 ? 'Recuperáis toda la vida y el recurso.' : `Volvéis en sí con ${share === 0.5 ? 'la mitad' : `un ${Math.round(share * 100)} %`} de la vida y del recurso.`;

/** Lo que cambia de verdad, que se añade a lo narrado para que nadie tenga que adivinarlo */
export function consequencesText({ recovery, days, taken, place }: { recovery: number; days: number; taken: { name: string; gold: number }[]; place: string | null }): string {
  return [
    vitalsText(recovery),
    ...(days > 0 ? [days === 1 ? 'Ha pasado un día.' : `Han pasado ${days} días.`] : []),
    ...(place ? [`Estáis en ${place}.`] : []),
    ...(taken.length > 0 ? [`Perdéis oro: ${taken.map((t) => `${t.name}, ${t.gold}`).join('; ')}.`] : []),
  ].join(' ');
}

/** Errores típicos al editar defeats.json a mano */
export function defeatProblems(defeats: Defeat[], categories: string[], zoneIds: string[], placeIds: string[]): string[] {
  const isShare = (n: unknown) => typeof n === 'number' && n >= 0 && n <= 1;
  return [
    ...defeats.flatMap(({ id, name, description, text, foes, zones, places, check, recovery, days, goldLoss }) => [
      ...(name && description && text ? [] : ['necesita `name`, `description` y `text`']),
      ...(isShare(recovery) && recovery > 0 ? [] : ['`recovery` tiene que ser mayor que 0 y como mucho 1']),
      ...(isShare(goldLoss) ? [] : ['`goldLoss` va de 0 a 1']),
      ...(Number.isInteger(days) && days >= 0 && days <= MAX_DEFEAT_DAYS ? [] : [`\`days\` tiene que ser un entero de 0 a ${MAX_DEFEAT_DAYS}`]),
      ...(foes ?? []).filter((c) => !categories.includes(c)).map((c) => `no hay enemigos de la categoría "${c}"`),
      ...(zones ?? []).filter((z) => !zoneIds.includes(z)).map((z) => `no existe la zona "${z}"`),
      ...(places ?? []).filter((p) => !placeIds.includes(p)).map((p) => `no existe el sitio "${p}"`),
      ...(check && !(check.label && STATS.includes(check.stat) && check.difficulty >= 1 && check.difficulty <= 30 && check.success && check.failure) ? ['a `check` le falta algo: `label`, `stat`, `difficulty`, `success` y `failure`'] : []),
    ].map((problem) => `defeats.json, "${id}": ${problem}`)),
    ...(defeats.some((d) => !d.foes && !d.zones && !d.places) ? [] : ['defeats.json: hace falta alguna salida sin `foes`, `zones` ni `places`, que valga siempre']),
  ];
}

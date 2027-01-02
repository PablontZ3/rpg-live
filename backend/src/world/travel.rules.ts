/**
 * travel.rules.ts — lo que puede pasar por el camino (sin NestJS ni Prisma). Los
 * sucesos están en content/travel_events.json. Aquí solo se decide si pasa algo,
 * qué día y cuál: qué se hace con ello lo lleva el máster.
 */
import { DIFFICULTIES, Difficulty } from '../campaigns/encounter.rules';
import { MEANS, Journey, Means } from './world.rules';

const STATS = ['str', 'dex', 'con', 'int', 'wis', 'cha', 'spd'];

export interface TravelEvent {
  id: string;
  name: string;
  /** Lo que se lee a los jugadores */
  text: string;
  /** Solo para el máster */
  hint?: string;
  /** Por dónde se va; si falta, por tierra */
  by?: Means[];
  /** Ids de zones.json en las que puede salir; si falta, en todas */
  zones?: string[];
  check?: { label: string; stat: string; difficulty: number; success: string; failure: string };
  /** Hay pelea, con los enemigos de esa zona */
  fight?: Difficulty;
  /** De qué categorías de enemies.json, si el texto lo da a entender */
  foes?: string[];
  /** O solo de estos, por id: lo que sale de debajo del mar. Se usa en lugar de `foes` */
  enemies?: string[];
  /** Dónde se pelea si no es donde dice el mapa del mundo: ids de places.json y zones.json */
  site?: { place: string; zone?: string };
}

/** El viaje que un grupo tiene a medias (`Campaign.journey`) */
export interface OpenJourney {
  to: { x: number; y: number };
  /** «Arcos (Valtoria)» */
  name: string;
  /** Días que quedan; 0 = ya han llegado, y solo falta lo que les ha salido al paso */
  daysLeft: number;
  onFoot: boolean;
  rests: boolean;
  encounters: boolean;
  /** Lo que les ha salido al paso, o null */
  eventId: string | null;
  /** Cuándo de verdad, para no confundir su tirada con la de otro viaje */
  since: string;
  /** Para no repetir en el mismo viaje */
  seen: string[];
}

/** Probabilidad de que pase algo en un día de viaje */
const DAILY: Record<Means, number> = { road: 0.1, field: 0.16, sea: 0.08 };
const LAND: Means[] = ['road', 'field'];

/** Paradas como mucho en un mismo viaje, y días tranquilos después de cada una: con más, los largos no se acaban nunca */
export const MAX_INCIDENTS = 3;
const QUIET_DAYS = 2;

/** Qué día del viaje pasa algo y por dónde iban, o null si llegan sin novedad. Solo mira hasta `limit`. `before`: cuántas veces han parado ya */
export function nextIncident({ legs, days }: Pick<Journey, 'legs' | 'days'>, limit = days, before = 0, random: () => number = Math.random): { day: number; by: Means } | null {
  if (before >= MAX_INCIDENTS) return null;
  const end = Math.min(limit, days);
  for (let day = before > 0 ? QUIET_DAYS : 0; day < end; day++) {
    const share = Math.min(1, end - day);
    const at = day + share * (0.2 + 0.6 * random());
    let reached = 0;
    const by = legs.find((leg) => (reached += leg.days) >= at)?.by ?? legs[legs.length - 1].by;
    if (random() < DAILY[by] * share) return { day: at, by };
  }
  return null;
}

/** Uno de los que pueden salir ahí. Los ya vistos en este viaje, solo si no queda otro */
export function pickEvent(events: TravelEvent[], by: Means, zone: string, seen: string[], random: () => number = Math.random): TravelEvent | null {
  const fits = events.filter((e) => (e.by ?? LAND).includes(by) && (!e.zones || e.zones.includes(zone)));
  const fresh = fits.filter((e) => !seen.includes(e.id));
  const list = fresh.length > 0 ? fresh : fits;
  // Mitad y mitad: que haya más sucesos de un tipo escritos no debe cambiar cuánto se pelea
  const isFight = random() < 0.5;
  const wanted = list.filter((e) => !!e.fight === isFight);
  const from = wanted.length > 0 ? wanted : list;
  return from[Math.floor(random() * from.length)] ?? null;
}

/** Errores típicos al editar travel_events.json a mano */
export function travelProblems(events: TravelEvent[], zoneIds: string[], categories: string[], placeIds: string[], enemyIds: string[]): string[] {
  return [
    ...events.flatMap(({ id, name, text, by, zones, check, fight, foes, enemies, site }) => [
      ...(name && text ? [] : ['necesita `name` y `text`']),
      ...((by ?? []).filter((b) => !MEANS.includes(b)).map((b) => `\`by\` no puede ser "${b}": ${MEANS.join(', ')}`)),
      ...((zones ?? []).filter((z) => !zoneIds.includes(z)).map((z) => `no existe la zona "${z}"`)),
      ...(fight && !DIFFICULTIES.includes(fight) ? [`\`fight\` tiene que ser ${DIFFICULTIES.join(', ')}`] : []),
      ...((foes ?? []).filter((c) => !categories.includes(c)).map((c) => `no hay enemigos de la categoría "${c}"`)),
      ...((enemies ?? []).filter((e) => !enemyIds.includes(e)).map((e) => `no existe el enemigo "${e}"`)),
      ...(site && !placeIds.includes(site.place) ? [`no existe el sitio "${site.place}"`] : []),
      ...(site?.zone && !zoneIds.includes(site.zone) ? [`no existe la zona "${site.zone}"`] : []),
      ...(check && !(check.label && STATS.includes(check.stat) && check.difficulty >= 1 && check.difficulty <= 30 && check.success && check.failure) ? ['a `check` le falta algo: `label`, `stat`, `difficulty`, `success` y `failure`'] : []),
    ].map((problem) => `travel_events.json, "${id}": ${problem}`)),
    ...zoneIds.flatMap((zone) => MEANS.filter((by) => !pickEvent(events, by, zone, [])).map((by) => `travel_events.json: no hay nada que pueda pasar en "${zone}" yendo por "${by}"`)),
  ];
}

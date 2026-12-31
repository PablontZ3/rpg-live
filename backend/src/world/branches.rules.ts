/**
 * branches.rules.ts — las ramas del mundo público (sin NestJS ni Prisma). Una rama
 * es una lista de hazañas: `Deed.branches` dice en cuáles ha pasado cada una. Dos se
 * separan cuando dos partidas hacen a la vez algo que choca, y se unen en cuanto
 * nada de lo que solo ha pasado en una choca con lo que solo ha pasado en la otra.
 */
import { Figure, Outcome, ofName } from './chronicle.rules';

/** La línea principal: existe siempre y nunca se une a otra */
export const MAIN_BRANCH = 'main';

/** Volver antes de esto es seguir con la misma sesión; más tarde, el mundo ha seguido sin ellos */
export const SAME_SESSION_MS = 30 * 60_000;

export interface BranchDeed {
  id: string;
  campaignId?: string | null;
  subjectId: string;
  subjectName: string;
  outcomeId: string;
  rulesId: string | null;
  ruledId?: string | null;
  branches: string[];
  createdAt: Date;
}

type Session = { campaignId: string; playingSince: Date | null; told: Set<string> };

/** En qué chocan: en cómo está alguien, o en quién gobierna `territoryId` */
export interface Clash<T extends BranchDeed = BranchDeed> {
  subjectName: string;
  territoryId: string | null;
  /** Lo último que ha pasado en cada una */
  here: T;
  there: T;
}

type Ending = Pick<Outcome, 'id' | 'leaves' | 'dethrones'>;

/** Lo que ve una campaña de lo que se comparte: lo de su rama del mundo público, o solo lo suyo */
export const worldScope = ({ id, sharedWorld, branchId }: { id: string; sharedWorld: boolean; branchId: string }) =>
  (sharedWorld ? { shared: true, branches: { has: branchId } } : { shared: false, campaignId: id });

export const isPlaying = (status: string) => status === 'EXPLORATION' || status === 'COMBAT';

/** Cómo deja a alguien ese desenlace. Uno que ya no está en outcomes.json solo es igual a sí mismo */
export const endState = (outcomeId: string, outcomes: Ending[]) => outcomes.find((o) => o.id === outcomeId)?.leaves ?? outcomeId;

const hasLost = (deed: BranchDeed, outcomes: Ending[]) => outcomes.some((o) => o.id === deed.outcomeId && o.dethrones);

/** Lo hizo otra partida mientras este grupo ya estaba jugando, y su máster no lo ha contado: no lo pueden saber */
export const isParallel = (deed: Pick<BranchDeed, 'id' | 'campaignId' | 'createdAt'>, { campaignId, playingSince, told }: Session) =>
  playingSince !== null && deed.createdAt >= playingSince && deed.campaignId !== campaignId && !told.has(deed.id);

/** Lo último que ha pasado y este grupo no puede saber. `line` va de lo más nuevo a lo más viejo */
export function unknownTo<T extends Pick<BranchDeed, 'id' | 'campaignId' | 'createdAt'>>(line: T[], session: Session): T[] {
  const firstKnown = line.findIndex((deed) => !isParallel(deed, session));
  return firstKnown === -1 ? line : line.slice(0, firstKnown);
}

/**
 * Lo que se queda fuera de una rama al dejar fuera `without`: eso y lo que las mismas partidas hicieron después,
 * que puede venir de ahí. Si no, el rey que se ha salvado aquí tendría ya sucesora.
 */
export function withConsequences<T extends Pick<BranchDeed, 'id' | 'campaignId' | 'createdAt'>>(line: T[], without: string[], session: Session): string[] {
  const causes = line.filter((d) => without.includes(d.id));
  const follows = (d: T) => causes.some((c) => c.campaignId && c.campaignId === d.campaignId && d.createdAt >= c.createdAt);
  return line.filter((d) => causes.includes(d) || (isParallel(d, session) && follows(d))).map((d) => d.id);
}

/**
 * Lo que se repite sobre alguien que ya había acabado, que solo pasa al unir dos ramas: `version` si acaba igual
 * («otros dicen que fue de otra manera») y `contradiction` si no puede ser, como salvarse después de muerto.
 */
export function afterlives<T extends BranchDeed>(line: T[], outcomes: Pick<Outcome, 'id' | 'leaves' | 'ends' | 'restores'>[]): Map<string, 'version' | 'contradiction'> {
  const ended = new Map<string, string>();
  const repeated = new Map<string, 'version' | 'contradiction'>();
  for (const deed of [...line].reverse()) {
    const outcome = outcomes.find((o) => o.id === deed.outcomeId);
    const end = ended.get(deed.subjectId);
    if (outcome?.restores) ended.delete(deed.subjectId);
    else if (end !== undefined) repeated.set(deed.id, outcome?.leaves === end ? 'version' : 'contradiction');
    else if (outcome?.ends) ended.set(deed.subjectId, outcome.leaves);
  }
  return repeated;
}

/** La hazaña con la que subió al trono quien gobierna ahora, si sigue en él. `line` va de lo más nuevo a lo más viejo */
export function reigning<T extends BranchDeed>(line: T[], territoryId: string, outcomes: Ending[]): T | null {
  const i = line.findIndex((d) => d.rulesId === territoryId);
  if (i === -1) return null;
  return line.slice(0, i).some((d) => d.subjectId === line[i].subjectId && hasLost(d, outcomes)) ? null : line[i];
}

/** Quién gobierna un territorio en esa línea: el último que subió al trono, o el de siempre. null = nadie, o no se sabe */
export function rulerOf(line: BranchDeed[], territoryId: string, figures: Figure[], outcomes: Ending[]): string | null {
  if (line.some((d) => d.rulesId === territoryId)) return reigning(line, territoryId, outcomes)?.subjectName ?? null;
  if (line.some((d) => d.ruledId === territoryId)) return null; // al de siempre ya lo echó alguien que tampoco sigue
  const usual = figures.find((f) => f.rules && f.territory === territoryId);
  const last = line.find((d) => d.subjectId === `figure:${usual?.id}`);
  return usual && !(last && hasLost(last, outcomes)) ? usual.name : null;
}

/**
 * En qué chocan dos ramas: a quién le han pasado cosas en las dos por separado y ha acabado distinto, o
 * qué territorio ha cambiado de gobernante en las dos y no es el mismo. `deeds` va de lo más nuevo a lo más viejo.
 */
export function clashesBetween<T extends BranchDeed>(deeds: T[], hereId: string, thereId: string, outcomes: Ending[]): Clash<T>[] {
  const onlyIn = (id: string, otherId: string) => deeds.filter((d) => d.branches.includes(id) && !d.branches.includes(otherId));
  const [mine, theirs] = [onlyIn(hereId, thereId), onlyIn(thereId, hereId)];
  const both = (key: (d: T) => string | null) => {
    const others = new Set(theirs.map(key));
    return [...new Set(mine.map(key))].filter((k): k is string => k !== null && others.has(k));
  };
  return [
    ...both((d) => d.subjectId).flatMap((subjectId) => {
      const [here, there] = [mine, theirs].map((line) => line.find((d) => d.subjectId === subjectId)!);
      return endState(here.outcomeId, outcomes) === endState(there.outcomeId, outcomes) ? [] : [{ subjectName: here.subjectName, territoryId: null, here, there }];
    }),
    ...both((d) => d.rulesId).flatMap((territoryId) => {
      const [here, there] = [mine, theirs].map((line) => reigning(line, territoryId, outcomes));
      // Un trono vacío no choca: se queda en él quien lo tenga en la otra
      return !here || !there || here.subjectId === there.subjectId ? [] : [{ subjectName: here.subjectName, territoryId, here, there }];
    }),
  ];
}

/** Algo que ha acabado distinto en esa rama y en otras, con la hazaña que lo decidió en cada una */
export interface Decision<T extends BranchDeed = BranchDeed> {
  subjectName: string;
  territoryId: string | null;
  here: T;
  others: { deed: T; branches: string[] }[];
}

/** Lo que separa una rama de todas las demás abiertas (`ids`), sin repetir lo que en varias pasó igual */
export function decisionsOf<T extends BranchDeed>(deeds: T[], id: string, ids: string[], outcomes: Ending[]): Decision<T>[] {
  const decisions: Decision<T>[] = [];
  for (const otherId of ids.filter((other) => other !== id)) {
    for (const { subjectName, territoryId, here, there } of clashesBetween(deeds, id, otherId, outcomes)) {
      let decision = decisions.find((d) => d.here.id === here.id && d.territoryId === territoryId);
      if (!decision) decisions.push((decision = { subjectName, territoryId, here, others: [] }));
      const same = decision.others.find((o) => o.deed.id === there.id);
      if (same) same.branches.push(otherId);
      else decision.others.push({ deed: there, branches: [otherId] });
    }
  }
  return decisions;
}

/**
 * Las coronaciones que dejan de contar al unir dos ramas: si en una el trono está vacío y en la otra no,
 * se queda quien lo tiene, aunque el que cayó en la otra subiera más tarde.
 */
export function lostThrones(deeds: BranchDeed[], a: string, b: string, outcomes: Ending[]): string[] {
  const onlyIn = (id: string, otherId: string) => deeds.filter((d) => d.branches.includes(id) && !d.branches.includes(otherId));
  const [inA, inB] = [onlyIn(a, b), onlyIn(b, a)];
  const lost = (line: BranchDeed[], other: BranchDeed[]) =>
    line.filter((d) => d.rulesId && !reigning(line, d.rulesId, outcomes) && reigning(other, d.rulesId, outcomes)).map((d) => d.id);
  return [...lost(inA, inB), ...lost(inB, inA)];
}

/** La primera pareja de ramas que ya no choca: la más nueva se une a la otra. `ids` va de la más vieja a la más nueva */
export function nextMerge(deeds: BranchDeed[], ids: string[], outcomes: Ending[]): { from: string; into: string } | null {
  for (let newer = ids.length - 1; newer > 0; newer--) {
    const into = ids.slice(0, newer).find((id) => clashesBetween(deeds, ids[newer], id, outcomes).length === 0);
    if (into) return { from: ids[newer], into };
  }
  return null;
}

/** «La salvación del rey Rodrik» */
export function branchName(outcome: Pick<Outcome, 'noun' | 'denies'> | undefined, subjectName: string): string {
  if (outcome?.denies) return `Todo sigue igual para ${subjectName}`;
  const name = outcome ? `${outcome.noun} ${ofName(subjectName)}` : `lo que le pasó a ${subjectName}`.replace(/ a el /, ' al ');
  return name.charAt(0).toUpperCase() + name.slice(1);
}

interface PlaySession { playingSince: Date | null; awaySince: Date | null; masterLeftAt: Date | null }

/** La sesión de juego, ahora que el máster está conectado y sin pausa: sigue la de antes o empieza otra */
export function resume({ playingSince, awaySince, masterLeftAt }: PlaySession, now: Date): PlaySession {
  if (playingSince && !(masterLeftAt && now.getTime() - masterLeftAt.getTime() > SAME_SESSION_MS)) return { playingSince, awaySince, masterLeftAt: null };
  return { playingSince: now, awaySince: playingSince ? masterLeftAt : awaySince, masterLeftAt: null };
}

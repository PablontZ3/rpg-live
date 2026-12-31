/**
 * chronicle.rules.ts — la crónica del mundo (sin NestJS ni Prisma): a quién o a
 * qué le ha pasado cada cosa, si cuadra con lo anterior, y cuándo y cómo llega la
 * noticia a otro sitio. Los personajes conocidos están en content/figures.json y
 * lo que puede pasar, en content/outcomes.json.
 */
import { Point, WorldData } from './world.rules';

export const SUBJECT_KINDS = ['person', 'group', 'place', 'thing'] as const;
export type SubjectKind = (typeof SUBJECT_KINDS)[number];

/** Alguien con nombre en el mundo, que cualquier partida puede encontrarse */
export interface Figure {
  id: string;
  name: string; // como va en mitad de una frase: «el rey Rodrik»
  kind: SubjectKind;
  territory: string;
  place: string;
  rules?: boolean; // gobierna su territorio mientras la crónica no diga otra cosa
}

/** Qué le puede pasar a alguien o a algo */
export interface Outcome {
  id: string;
  name: string; // «Muere»
  noun: string; // «la muerte»: se le añade «de» y el nombre
  kinds: SubjectKind[];
  ends?: boolean; // después ya no le puede pasar nada más…
  restores?: boolean; // …salvo esto
  leaves: string; // cómo lo deja: dos partidas que lo dejan igual no chocan (branches.rules.ts)
  crowns?: boolean; // con esto puede pasar a gobernar un territorio
  denies?: boolean; // en esta rama no pasó lo que en la otra. No se apunta a mano: lo pone `deny`
  dethrones?: boolean; // si gobernaba, deja de hacerlo
}

export interface Subject {
  id: string;
  name: string;
  kind: SubjectKind;
  /** Dónde está, si es de un sitio */
  at: Point | null;
}

/** Quién participó, como era ese día */
export interface Hero {
  characterId: string;
  ownerId: string; // para avisar si ese jugador está en la partida que recibe la noticia; no se enseña
  name: string;
  race: string;
  className: string;
  appearance?: string;
}

interface ChronicleContent { worlds: WorldData[]; figures: Figure[]; outcomes: Outcome[] }

/** Lo que corre una noticia en un día de la partida, en días a caballo: va de boca en boca más deprisa que un viajero */
const NEWS_PER_DAY = 3;
/** Y en una hora de verdad mientras no juegan: el mundo sigue sin ellos y se cruza entero en menos de dos días */
const NEWS_PER_HOUR = 5;
/** A menos de esto se sabe quién fue y qué pasó; más lejos llega como un rumor */
const KNOWN_WITHIN = 30;
const HERE = 1;
const MAX_LOOK = 160;

const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

const slug = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^(el|la|los|las) /, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** «del rey Rodrik», «de la reina Ysolda» */
export const ofName = (name: string) => (/^el /i.test(name) ? `del ${name.slice(3)}` : `de ${name}`);

/** Alguien o algo del mundo por su id, o null si no existe. Los inventados no están aquí: viven en la crónica */
export function findSubject(id: string, { worlds: [world], figures }: Pick<ChronicleContent, 'worlds' | 'figures'>): Subject | null {
  const [type, key] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)];
  const placeAt = (placeId: string | undefined): Point | null => {
    const place = world.places.find((p) => p.id === placeId);
    return place ? { x: place.x, y: place.y } : null;
  };
  if (type === 'figure') {
    const figure = figures.find((f) => f.id === key);
    return figure ? { id, name: figure.name, kind: figure.kind, at: placeAt(figure.place) } : null;
  }
  if (type === 'place') {
    const place = world.places.find((p) => p.id === key);
    return place ? { id, name: place.name, kind: 'place', at: placeAt(key) } : null;
  }
  if (type === 'territory') {
    const territory = world.territories.find((t) => t.id === key);
    return territory ? { id, name: territory.name, kind: 'place', at: { x: territory.label[0], y: territory.label[1] } } : null;
  }
  return null;
}

/**
 * Alguien que se inventa el máster. Con el mismo nombre y en el mismo territorio es el mismo, lo escriba
 * quien lo escriba; así un «alcalde» de Harvenia no es el de Qasira.
 */
export function ownSubjectId(name: string, kind: SubjectKind, territoryId: string | null): string | null {
  const key = slug(name);
  return key ? `own:${territoryId ?? 'nowhere'}:${kind}:${key}` : null;
}

/** Por qué no puede pasarle eso a quien ya le pasó lo último, o null */
export function outcomeProblem(subject: Pick<Subject, 'name' | 'kind'>, outcome: Outcome, last: Outcome | null): string | null {
  if (!outcome.kinds.includes(subject.kind)) return `«${outcome.name}» no vale para ${subject.name}.`;
  if (last?.ends && !outcome.restores) return `En este mundo la crónica ya recoge ${last.noun} ${ofName(subject.name)}. Solo puede volver, o elige a otro.`;
  return null;
}

export interface Reach {
  /** null = no se sabe a qué distancia pasó */
  distance: number | null;
  isKnown: boolean;
  /** Días de la partida que faltan para que llegue; 0 = ya ha llegado */
  daysLeft: number;
}

/** El tiempo de quien escucha */
export interface Clock {
  now: Date;
  /** Desde cuándo están jugando y, si el máster se ha ido, hasta cuándo; null = no están jugando */
  playingSince: Date | null;
  masterLeftAt?: Date | null;
  /** Días que han pasado en su partida desde ese momento */
  daysSince: (when: Date) => number;
}

/** Horas de verdad desde ese momento, sin contar las que llevan jugando: en esas manda el calendario de la partida */
function hoursAway(when: Date, { now, playingSince, masterLeftAt }: Clock): number {
  const played = playingSince ? Math.max(0, (masterLeftAt ?? now).getTime() - Math.max(when.getTime(), playingSince.getTime())) : 0;
  return Math.max(0, now.getTime() - when.getTime() - played) / 3_600_000;
}

/** Cómo llega la noticia a donde está un grupo. Si no está en el mapa, o no se sabe dónde pasó, llega ya, pero como rumor */
export function newsReach(happened: { at: Point | null; when: Date }, listener: Point | null, clock: Clock): Reach {
  if (!happened.at || !listener) return { distance: null, isKnown: false, daysLeft: 0 };
  const distance = gap(happened.at, listener);
  const covered = hoursAway(happened.when, clock) * NEWS_PER_HOUR + clock.daysSince(happened.when) * NEWS_PER_DAY;
  return { distance, isKnown: distance <= KNOWN_WITHIN, daysLeft: distance <= HERE ? 0 : Math.max(0, (distance - covered) / NEWS_PER_DAY) };
}

const list = (names: string[]) => new Intl.ListFormat('es', { type: 'conjunction' }).format(names);

/** Sin el nombre, para que quien lo llevaba se reconozca */
function describeHero({ race, className, appearance }: Hero): string {
  const look = appearance?.replace(/\s+/g, ' ').trim();
  const short = look && look.length > MAX_LOOK ? `${look.slice(0, MAX_LOOK).replace(/\s\S*$/, '')}…` : look;
  return `alguien con pinta de ${className.toLowerCase()} ${race.toLowerCase()}${short ? ` («${short.replace(/\.$/, '')}»)` : ''}`;
}

/** La noticia, como se oye en ese sitio. `where` es dónde pasó: «Valtor», «Castrania» */
export function newsText(deed: { text: string; subjectName: string; heroes: Hero[] }, outcome: Outcome, { distance, isKnown }: Reach, where: string | null): string {
  const { text, subjectName, heroes } = deed;
  if (isKnown) {
    const opening = distance! <= HERE ? 'Aquí no se habla de otra cosa' : `Llegan noticias de ${where ?? 'los alrededores'}`;
    return `${opening}. ${text}${heroes.length > 0 ? ` Se habla de ${list(heroes.map((h) => h.name))}.` : ''}`;
  }
  const people = heroes.length === 0 ? 'Nadie sabe quién estuvo detrás.'
    : `Nadie sabe ${heroes.length === 1 ? 'su nombre' : 'sus nombres'}, pero en el rumor sale ${list(heroes.map(describeHero))}.`;
  return `Llega un rumor de lejos${where && where !== subjectName ? `, de ${where}` : ''}: se habla ${ofName(outcome.noun)} ${ofName(subjectName)}. ${people}`;
}

/** Errores típicos al editar figures.json, outcomes.json y los `deed` de adventures.json a mano */
export function chronicleProblems({ worlds, figures, outcomes }: ChronicleContent, adventures: { id: string; scenes?: { quest?: { deed?: { text: string; subjectId: string; outcome: string } } }[] }[]): string[] {
  const [world] = worlds;
  const isKind = (kind: SubjectKind) => SUBJECT_KINDS.includes(kind);
  return [
    ...figures.flatMap((f) => [
      ...(f.name && isKind(f.kind) ? [] : [`necesita \`name\` y un \`kind\` (${SUBJECT_KINDS.join(', ')})`]),
      ...(world.places.some((p) => p.id === f.place) ? [] : [`no existe el lugar "${f.place}"`]),
      ...(world.territories.some((t) => t.id === f.territory) ? [] : [`no existe el territorio "${f.territory}"`]),
    ].map((problem) => `figures.json, "${f.id}": ${problem}`)),
    ...world.territories.filter((t) => figures.filter((f) => f.rules && f.territory === t.id).length > 1).map((t) => `figures.json: "${t.id}" tiene más de uno con \`rules\``),
    ...outcomes.filter((o) => !o.name || !o.noun || !o.leaves || !o.kinds?.length || !o.kinds.every(isKind)).map((o) => `outcomes.json, "${o.id}": necesita \`name\`, \`noun\`, \`leaves\` y \`kinds\` (${SUBJECT_KINDS.join(', ')})`),
    ...SUBJECT_KINDS.filter((kind) => outcomes.some((o) => o.ends && o.kinds?.includes(kind)) && !outcomes.some((o) => o.restores && o.kinds?.includes(kind))).map((kind) => `outcomes.json: a "${kind}" se le puede acabar, pero nada lo devuelve`),
    ...adventures.flatMap((adventure) => (adventure.scenes ?? []).flatMap(({ quest }) => {
      if (!quest?.deed) return [];
      const { text, subjectId, outcome: outcomeId } = quest.deed;
      const [subject, outcome] = [findSubject(subjectId, { worlds, figures }), outcomes.find((o) => o.id === outcomeId)];
      const problem = !text ? 'necesita `text`' : !subject ? `no existe "${subjectId}"` : !outcome ? `no existe el desenlace "${outcomeId}"` : outcomeProblem(subject, outcome, null);
      return problem ? [`adventures.json, "${adventure.id}", \`deed\`: ${problem}`] : [];
    })),
  ];
}

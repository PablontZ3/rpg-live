/**
 * world.rules.ts — geografía del mundo (sin NestJS ni Prisma): qué hay en cada
 * punto del mapa y cuánto se tarda en ir de uno a otro. Los datos están en
 * content/world.json. Una unidad del mapa es un día a caballo; `x` crece hacia
 * el este e `y`, hacia el sur. La altura va aparte.
 */
export const PLACE_KINDS = ['capital', 'city', 'village', 'hamlet', 'inn', 'tower', 'ruin', 'site'] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];

const INHABITED: PlaceKind[] = ['capital', 'city', 'village', 'hamlet', 'inn'];

/** Con qué sitio de places.json se pelea en cada tipo de lugar; en los demás, en la calle */
const SITES: Partial<Record<PlaceKind, string>> = { inn: 'house', tower: 'house', ruin: 'dungeon', site: 'clearing' };

export interface Territory {
  id: string;
  /** Con qué letra sale en `rows` */
  symbol: string;
  name: string;
  people: string;
  /** Id de content/zones.json: qué terreno hay en sus peleas */
  zone: string;
  /** Dónde va su nombre en el mapa */
  label: [number, number];
}

export interface WorldPlace {
  id: string;
  name: string;
  kind: PlaceKind;
  territory: string;
  x: number;
  y: number;
  /** Qué tiene de particular, en una frase */
  text?: string;
}

export interface Route {
  from: string;
  to: string;
  by: 'road' | 'sea';
  days: number;
  /** Por dónde pasa, de punta a punta */
  path: [number, number][];
}

export interface WorldData {
  id: string;
  name: string;
  width: number;
  height: number;
  /** Cuántas casillas de `rows` hay por unidad */
  cellsPerDay: number;
  territories: Territory[];
  places: WorldPlace[];
  routes: Route[];
  seas: { name: string; x: number; y: number; angle: number }[];
  /** De quién es cada casilla, de norte a sur: «12.3a» son doce de mar y tres del territorio `a` */
  rows: string[];
}

export interface Point { x: number; y: number }
/** `z`: 0 en la superficie, -1 bajo tierra, 1 en un piso alto */
export interface Position extends Point { z: number }
export const LEVELS = [-1, 0, 1];

export const MEANS = ['road', 'field', 'sea'] as const;
export type Means = (typeof MEANS)[number];
export interface Leg { by: Means; to: string | null; days: number }
export interface Journey {
  days: number;
  legs: Leg[];
  /** Por dónde se va: x, y y cuántos días se llevan al llegar ahí */
  path: [number, number, number][];
}

export interface Whereabouts extends Position {
  /** El lugar en el que se está justo, o null */
  placeId: string | null;
  /** Qué tiene de particular ese lugar, o null */
  about: string | null;
  territory: string | null;
  /** «Valtor (Valtoria)» o «a 2 días de Valtor, en el camino a Arcos (Valtoria)» */
  text: string;
  /** Con qué zona y sitio se prepara una pelea ahí (zones.json y places.json) */
  zone: string;
  site: string;
}

const SEA = '.';
/** A menos de esto de un lugar o de un camino, se está en él */
const AT_PLACE = 0.6;
const ON_ROUTE = 0.4;
/** Lo que cuesta de más cada terreno */
const SLOWNESS: Record<string, number> = { mountain: 1.35, jungle: 1.35, swamp: 1.3, ice: 1.2, volcano: 1.2, forest: 1.15, desert: 1.15 };
const OFF_ROAD = 1.5;
const ON_FOOT = 2;
/** Un barco hace dos unidades al día */
const SAILING = 0.5;

const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const point = ([x, y]: [number, number]): Point => ({ x, y });
const round = (n: number, step = 0.1) => Math.round(n / step) * step;
const tidy = (n: number) => Number(round(n).toFixed(1));

/** Los días que se dicen: enteros, salvo si no llega a uno */
export const spokenDays = (days: number) => (days < 0.75 ? days : Math.round(days));

/** «menos de un día», «1 día» o «14 días» */
export function daysText(days: number): string {
  if (days < 0.75) return 'menos de un día';
  const whole = spokenDays(days);
  return `${whole} ${whole === 1 ? 'día' : 'días'}`;
}

/** Deshace «12.3a» */
const unpack = (row: string) => row.replace(/(\d+)(\D)/g, (_, count, symbol) => symbol.repeat(Number(count)));

interface Edge { to: number; days: number; by: Means; path: Point[] }
interface Spot { route: Route; distance: number; at: Point; /** qué parte del camino lleva hecha, de 0 a 1 */ share: number; segment: number }

export class World {
  private readonly rows: string[];
  private readonly bySymbol: Map<string, Territory>;
  private readonly byId: Map<string, Territory>;
  private readonly placeIndex: Map<string, number>;
  /** Los lugares a los que llega un camino o un barco. Una aldea que solo está al lado de uno no cuenta */
  private readonly linked: Set<string>;

  constructor(readonly data: WorldData, rows?: string[]) {
    this.rows = rows ?? data.rows.map(unpack);
    this.bySymbol = new Map(data.territories.map((t) => [t.symbol, t]));
    this.byId = new Map(data.territories.map((t) => [t.id, t]));
    this.placeIndex = new Map(data.places.map((p, i) => [p.id, i]));
    this.linked = new Set(data.routes.flatMap((r) => [r.from, r.to]));
  }

  /** El mismo mundo con más lugares: los que han puesto los másteres */
  with(places: WorldPlace[]): World {
    return places.length === 0 ? this : new World({ ...this.data, places: [...this.data.places, ...places] }, this.rows);
  }

  has({ x, y }: Point): boolean {
    return x >= 0 && y >= 0 && x <= this.data.width && y <= this.data.height;
  }

  /** null = mar */
  territoryAt({ x, y }: Point): Territory | null {
    const cell = (n: number, max: number) => Math.min(max * this.data.cellsPerDay - 1, Math.max(0, Math.floor(n * this.data.cellsPerDay)));
    return this.bySymbol.get(this.rows[cell(y, this.data.height)]?.[cell(x, this.data.width)] ?? SEA) ?? null;
  }

  placeAt(at: Point): WorldPlace | null {
    const near = this.nearest(at);
    return near && gap(near, at) <= AT_PLACE ? near : null;
  }

  nearest(at: Point): WorldPlace | null {
    return this.data.places.reduce<WorldPlace | null>((best, p) => (!best || gap(p, at) < gap(best, at) ? p : best), null);
  }

  /** Dónde pueden cuidar de alguien: ahí mismo si hay gente o, si no, en el sitio habitado más cercano, mejor del mismo territorio */
  refuge(at: Point): WorldPlace | null {
    const inhabited = this.data.places.filter((p) => INHABITED.includes(p.kind));
    const land = this.territoryAt(at)?.id;
    const here = inhabited.filter((p) => p.territory === land);
    return (here.length > 0 ? here : inhabited).reduce<WorldPlace | null>((best, p) => (!best || gap(p, at) < gap(best, at) ? p : best), null);
  }

  /** Justo encima de un lugar si se está a sus puertas: así, al volver, es exactamente el mismo punto */
  settle({ x, y, z }: Position): Position {
    const place = this.placeAt({ x, y });
    return place ? { x: place.x, y: place.y, z } : { x: tidy(x), y: tidy(y), z };
  }

  /** El punto de un camino que queda más cerca */
  private spotOn(route: Route, at: Point): Spot {
    const points = route.path.map(point);
    const lengths = points.slice(1).map((p, i) => gap(points[i], p));
    const total = lengths.reduce((sum, n) => sum + n, 0);
    let best: Spot | null = null;
    let before = 0;
    lengths.forEach((length, i) => {
      const [a, b] = [points[i], points[i + 1]];
      const t = length === 0 ? 0 : Math.min(1, Math.max(0, ((at.x - a.x) * (b.x - a.x) + (at.y - a.y) * (b.y - a.y)) / length ** 2));
      const on = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      const distance = gap(on, at);
      if (!best || distance < best.distance) best = { route, distance, at: on, share: (before + t * length) / total, segment: i };
      before += length;
    });
    return best!;
  }

  describe(position: Position): Whereabouts {
    const at = this.settle(position);
    const place = this.placeAt(at);
    const land = this.territoryAt(at);
    const territory = place ? this.byId.get(place.territory)! : land;
    const road = place ? null : this.data.routes.map((r) => this.spotOn(r, at)).filter((s) => s.distance <= ON_ROUTE && (s.route.by === 'sea') === !land)
      .sort((a, b) => a.distance - b.distance)[0];
    const level = at.z < 0 ? ', bajo tierra' : at.z > 0 ? ', en un piso alto' : '';

    let where = '';
    if (place) where = place.name === territory!.name ? place.name : `${place.name} (${territory!.name})`;
    else {
      const [from, to] = road ? [road.route.from, road.route.to].map((id) => this.data.places[this.placeIndex.get(id)!]) : [];
      if (road) {
        const [near, far, share] = road.share <= 0.5 ? [from, to, road.share] : [to, from, 1 - road.share];
        where = `a ${daysText(share * road.route.days)} de ${near.name}, en ${land ? 'el camino' : 'el barco'} a ${far.name}`;
      } else {
        const near = this.nearest(at)!;
        where = land ? `a ${daysText(this.straight(at, near, 'field'))} de ${near.name}, campo a través` : `en el mar, a ${daysText(gap(at, near) * SAILING)} de ${near.name}`;
      }
      if (territory) where += ` (${territory.name})`;
    }
    return {
      ...at,
      placeId: place?.id ?? null,
      about: place?.text ?? null,
      territory: territory?.name ?? null,
      text: where + level,
      zone: at.z < 0 ? 'underground' : territory?.zone ?? 'coast',
      site: at.z < 0 ? 'cave' : at.z > 0 ? 'house' : place ? SITES[place.kind] ?? 'street' : !land ? 'deck' : road ? 'clearing' : 'open_field',
    };
  }

  /** Días en línea recta, a caballo o en barco */
  private straight(a: Point, b: Point, by: 'field' | 'sea'): number {
    if (by === 'sea') return gap(a, b) * SAILING;
    const slow = [a, b].map((p) => SLOWNESS[this.territoryAt(p)?.zone ?? ''] ?? 1);
    return gap(a, b) * OFF_ROAD * ((slow[0] + slow[1]) / 2);
  }

  /** Cómo se puede ir en línea recta: todo por tierra, todo por mar (salvo la orilla) o de ninguna manera */
  private lineOfTravel(a: Point, b: Point): 'field' | 'sea' | null {
    const SHORE = 1.5;
    const steps = Math.max(1, Math.ceil(gap(a, b) * this.data.cellsPerDay));
    let [land, sea] = [true, true];
    for (let i = 0; i <= steps; i++) {
      const p = { x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps };
      if (!this.territoryAt(p)) land = false;
      else if (Math.min(gap(p, a), gap(p, b)) > SHORE) sea = false;
    }
    return land ? 'field' : sea ? 'sea' : null;
  }

  /** El viaje más corto, por caminos, campo a través y en barco. null = no se puede llegar */
  journey(start: Point, end: Point, onFoot = false): Journey | null {
    const { places, routes } = this.data;
    const [FROM, TO] = [places.length, places.length + 1];
    const edges: Edge[][] = Array.from({ length: places.length + 2 }, () => []);
    const link = (a: number, b: number, days: number, by: Means, path: Point[]) => {
      const cost = by !== 'sea' && onFoot ? days * ON_FOOT : days;
      edges[a].push({ to: b, days: cost, by, path });
      edges[b].push({ to: a, days: cost, by, path: [...path].reverse() });
    };
    for (const r of routes) link(this.placeIndex.get(r.from)!, this.placeIndex.get(r.to)!, r.days, r.by, r.path.map(point));

    const spots = [start, end].map((at) => routes.map((r) => this.spotOn(r, at)));
    // De un punto al camino que tenga al lado o, por el campo, a cualquiera al que se llegue en línea recta
    const access = (at: Point, spot: Spot) => {
      if (spot.distance <= ON_ROUTE) return { days: 0, by: spot.route.by as Means };
      if (spot.route.by === 'sea') return null; // un barco no recoge a nadie a medio camino
      return this.lineOfTravel(at, spot.at) === 'field' ? { days: this.straight(at, spot.at, 'field'), by: 'field' as Means } : null;
    };
    // El lugar en el que se está, si de él sale algún camino. Desde los demás se va como desde un punto cualquiera
    const crossroads = (at: Point) => {
      const place = this.placeAt(at);
      return place && this.linked.has(place.id) ? place : null;
    };
    [start, end].forEach((at, i) => {
      const node = [FROM, TO][i];
      const place = crossroads(at);
      if (place) {
        link(node, this.placeIndex.get(place.id)!, 0, 'road', [at, place]);
        return;
      }
      places.forEach((p, index) => {
        if (!this.linked.has(p.id)) return;
        const by = this.lineOfTravel(at, p);
        if (by) link(node, index, this.straight(at, p, by), by, [at, p]);
      });
      for (const spot of spots[i]) {
        const way = access(at, spot);
        if (!way) continue;
        const points = spot.route.path.map(point);
        const join = this.addJunction(edges);
        link(node, join, way.days, way.by, [at, spot.at]);
        link(join, this.placeIndex.get(spot.route.from)!, spot.share * spot.route.days, spot.route.by, [spot.at, ...points.slice(0, spot.segment + 1).reverse()]);
        link(join, this.placeIndex.get(spot.route.to)!, (1 - spot.share) * spot.route.days, spot.route.by, [spot.at, ...points.slice(spot.segment + 1)]);
      }
    });
    if (!crossroads(start) || !crossroads(end)) {
      const by = this.lineOfTravel(start, end);
      if (by) link(FROM, TO, this.straight(start, end, by), by, [start, end]);
      // Los dos en el mismo camino: sin ir hasta una punta y volver
      routes.forEach((route, i) => {
        const [a, b] = [spots[0][i], spots[1][i]];
        const [wayA, wayB] = [access(start, a), access(end, b)];
        if (!wayA || !wayB) return;
        const [low, high] = a.share <= b.share ? [a, b] : [b, a];
        const between = [low.at, ...route.path.slice(low.segment + 1, high.segment + 1).map(point), high.at];
        const [joinA, joinB] = [this.addJunction(edges), this.addJunction(edges)];
        link(FROM, joinA, wayA.days, wayA.by, [start, a.at]);
        link(joinA, joinB, Math.abs(a.share - b.share) * route.days, route.by, low === a ? between : between.reverse());
        link(joinB, TO, wayB.days, wayB.by, [b.at, end]);
      });
    }

    const best = this.shortest(edges, FROM, TO);
    return best && this.asJourney(best);
  }

  private addJunction(edges: Edge[][]): number {
    return edges.push([]) - 1;
  }

  /** Dijkstra. Con pocos cientos de cruces no hace falta un montículo */
  private shortest(edges: Edge[][], from: number, to: number): Edge[] | null {
    const reached: { days: number; via?: Edge; before?: number; done?: boolean }[] = edges.map((_, i) => ({ days: i === from ? 0 : Infinity }));
    for (;;) {
      let next = -1;
      reached.forEach((r, i) => { if (!r.done && r.days < Infinity && (next < 0 || r.days < reached[next].days)) next = i; });
      if (next < 0) return null;
      if (next === to) break;
      reached[next].done = true;
      for (const edge of edges[next]) {
        const days = reached[next].days + edge.days;
        if (days < reached[edge.to].days) reached[edge.to] = { days, via: edge, before: next };
      }
    }
    const steps: Edge[] = [];
    for (let at = to; reached[at].via; at = reached[at].before!) steps.unshift(reached[at].via!);
    return steps;
  }

  private asJourney(steps: Edge[]): Journey {
    const path: Journey['path'] = [];
    const legs: Leg[] = [];
    let days = 0;
    for (const { to, by, days: cost, path: points } of steps) {
      const lengths = points.slice(1).map((p, i) => gap(points[i], p));
      const total = lengths.reduce((sum, n) => sum + n, 0);
      if (path.length === 0) path.push([points[0].x, points[0].y, 0]);
      let gone = 0;
      lengths.forEach((length, i) => {
        if (length === 0) return;
        gone += length;
        path.push([points[i + 1].x, points[i + 1].y, days + (cost * gone) / total]);
      });
      days += cost;
      if (cost === 0) continue;
      const name = this.data.places[to]?.name ?? null;
      const last = legs[legs.length - 1];
      if (last && last.by === by && last.to === null) Object.assign(last, { to: name, days: last.days + cost });
      else legs.push({ by, to: name, days: cost });
    }
    return { days, legs, path };
  }

  /** Dónde se está tras `days` días de ese viaje */
  along({ path }: Journey, days: number): Point {
    const next = path.findIndex(([, , d]) => d >= days);
    if (next <= 0) return point((next === 0 ? path[0] : path[path.length - 1]).slice(0, 2) as [number, number]);
    const [[ax, ay, ad], [bx, by, bd]] = [path[next - 1], path[next]];
    const t = bd === ad ? 1 : (days - ad) / (bd - ad);
    return { x: ax + (bx - ax) * t, y: ay + (by - ay) * t };
  }
}

/** Con qué semilla sale el mapa de pelea de ese punto: siempre el mismo */
export const battleSeed = (worldId: string, { x, y, z }: Position) => `${worldId}/${x},${y},${z}`;

/** Errores típicos al editar world.json a mano */
export function worldProblems(worlds: WorldData[], zoneIds: string[]): string[] {
  return worlds.flatMap((data) => {
    const [territories, places] = [new Set(data.territories.map((t) => t.id)), new Set(data.places.map((p) => p.id))];
    const symbols = new Set([SEA, ...data.territories.map((t) => t.symbol)]);
    const rows = data.rows.map(unpack);
    const world = new World(data);
    return [
      ...(territories.size < data.territories.length || symbols.size <= data.territories.length ? ['hay territorios con el mismo id o la misma letra'] : []),
      ...(places.size < data.places.length ? ['hay lugares con el mismo id'] : []),
      ...data.territories.filter((t) => !zoneIds.includes(t.zone)).map((t) => `"${t.id}": no existe la zona "${t.zone}"`),
      ...data.places.filter((p) => !PLACE_KINDS.includes(p.kind)).map((p) => `"${p.id}": \`kind\` tiene que ser uno de ${PLACE_KINDS.join(', ')}`),
      ...data.places.filter((p) => !territories.has(p.territory)).map((p) => `"${p.id}": no existe el territorio "${p.territory}"`),
      ...data.places.filter((p) => !world.has(p) || !world.territoryAt(p)).map((p) => `"${p.id}" no está en tierra`),
      ...data.routes.filter((r) => !places.has(r.from) || !places.has(r.to) || !(r.days > 0) || r.path.length < 2).map((r) => `la ruta de "${r.from}" a "${r.to}" está mal`),
      ...(rows.length !== data.height * data.cellsPerDay || rows.some((row) => row.length !== data.width * data.cellsPerDay) ? ['`rows` no mide lo que dicen `width`, `height` y `cellsPerDay`'] : []),
      ...(rows.some((row) => [...row].some((s) => !symbols.has(s))) ? ['en `rows` hay letras que no son de ningún territorio'] : []),
    ].map((problem) => `world.json, "${data.id}": ${problem}`);
  });
}

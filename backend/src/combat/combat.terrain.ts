/**
 * combat.terrain.ts — reglas puras del terreno del mapa: qué hay en cada casilla,
 * qué cuesta pisarla y qué se ve desde ella. Los tipos de terreno viven en
 * content/terrain.json y los mapas hechos, en content/maps.json.
 * Réplica en frontend/src/lib/terrain.ts: si cambia uno, cambia el otro.
 */
import { Cell, MAP_SIZE, MAX_MAP_SIZE, MIN_MAP_SIZE, allCells, isInsideMap } from './combat.grid';

export interface Terrain {
  id: string;
  /** La letra con la que se dibuja en un mapa */
  symbol: string;
  name: string;
  description?: string;
  /** No se puede estar en ella ni atravesarla */
  blocksMovement?: boolean;
  /** No se ve ni se dispara a través */
  blocksSight?: boolean;
  /** Movimiento que cuesta entrar (1 si falta) */
  moveCost?: number;
  /** Quien ataca desde ella tira dos veces y se queda con la peor */
  disadvantage?: boolean;
  /** Vida que quita al entrar y a quien empieza el turno en ella (combat.status.ts:perTurnAmount) */
  damage?: { value?: number; maxHpRatio?: number; maxValue?: number };
}

/** Una casilla sin nada */
export const FLOOR = '.';

export class Ground {
  private readonly kinds: Map<string, Terrain>;
  /** Cuántas casillas mide el mapa */
  readonly width: number;
  readonly height: number;

  /** `ignores`: los terrenos que no afectan a quien se mueve (vuela, vive en la lava). No le dejan atravesar muros */
  constructor(private readonly rows: string[] | null, kinds: Terrain[], private readonly ignores: string[] = []) {
    this.kinds = new Map(rows && !isBare(rows) ? kinds.map((k) => [k.symbol, k]) : []);
    this.width = rows?.[0]?.length ?? MAP_SIZE;
    this.height = rows?.length ?? MAP_SIZE;
  }

  /** `false` en los combates sin terreno: ahí todo es como si no existiera */
  get isRough(): boolean {
    return this.kinds.size > 0;
  }

  at(cell: Cell): Terrain | undefined {
    return this.kinds.get(this.rows?.[cell.y]?.[cell.x] ?? FLOOR);
  }

  private affecting(cell: Cell): Terrain | undefined {
    const terrain = this.at(cell);
    return terrain && !this.ignores.includes(terrain.id) ? terrain : undefined;
  }

  blocks(cell: Cell): boolean {
    return !!this.at(cell)?.blocksMovement;
  }

  cost(cell: Cell): number {
    return this.affecting(cell)?.moveCost ?? 1;
  }

  /** Lo que hace daño en esa casilla, si lo hay */
  harm(cell: Cell): Terrain | undefined {
    const terrain = this.affecting(cell);
    return terrain?.damage ? terrain : undefined;
  }

  /** Lo que estorba para atacar desde esa casilla, si lo hay */
  hampers(cell: Cell): Terrain | undefined {
    const terrain = this.affecting(cell);
    return terrain?.disadvantage ? terrain : undefined;
  }

  /**
   * Si desde el centro de una casilla se ve el de la otra: ningún muro corta la
   * línea recta. Rozar una esquina no la corta; colarse entre dos muros que se
   * tocan en diagonal, sí. Vale igual en los dos sentidos.
   */
  sees(from: Cell, to: Cell): boolean {
    if (!this.isRough) return true;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const opaque = (x: number, y: number) => !!this.at({ x, y })?.blocksSight;
    for (let y = Math.min(from.y, to.y); y <= Math.max(from.y, to.y); y++) {
      for (let x = Math.min(from.x, to.x); x <= Math.max(from.x, to.x); x++) {
        if (!opaque(x, y) || (x === from.x && y === from.y) || (x === to.x && y === to.y)) continue;
        // De qué lado de la línea cae cada esquina de la casilla
        const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([cx, cy]) => ({ cx, cy, side: dx * (2 * (y - from.y) + cy) - dy * (2 * (x - from.x) + cx) }));
        if (corners.some((c) => c.side > 0) && corners.some((c) => c.side < 0)) return false;
        if (corners.some((c) => c.side === 0 && opaque(x + c.cx, y + c.cy))) return false;
      }
    }
    return true;
  }
}

/** Qué está mal en un terreno pintado por el máster, o null */
export function terrainProblem(rows: unknown, kinds: Terrain[]): string | null {
  const fits = (length: number) => length >= MIN_MAP_SIZE && length <= MAX_MAP_SIZE;
  if (!Array.isArray(rows) || !fits(rows.length) || rows.some((r) => typeof r !== 'string' || !fits(r.length) || r.length !== rows[0].length)) {
    return `El terreno del mapa debe tener entre ${MIN_MAP_SIZE} y ${MAX_MAP_SIZE} filas, todas igual de largas y de entre ${MIN_MAP_SIZE} y ${MAX_MAP_SIZE} casillas.`;
  }
  const known = new Set([FLOOR, ...kinds.map((k) => k.symbol)]);
  if ((rows as string[]).some((row) => [...row].some((symbol) => !known.has(symbol)))) return 'El mapa tiene un terreno que no existe.';
  return null;
}

/** Sin nada pintado */
export const isBare = (rows: string[]) => rows.every((row) => [...row].every((symbol) => symbol === FLOOR));

/** Lo que se guarda en el combate: `null` si es el mapa de siempre, llano y de diez por diez */
export const storedTerrain = (rows: string[]) => (isBare(rows) && rows.length === MAP_SIZE && rows[0].length === MAP_SIZE ? null : rows);

/** Las casillas donde se está a salvo, y a cuáles de ellas se llega desde la primera sin cruzar algo que hace daño */
export function safeCells(ground: Ground): { safe: Cell[]; reached: Cell[] } {
  const isSafe = (c: Cell) => !ground.blocks(c) && !ground.harm(c);
  const safe = allCells(ground).filter(isSafe);
  const reached = safe.slice(0, 1);
  const seen = new Set(reached.map((c) => `${c.x},${c.y}`));
  for (const { x, y } of reached) {
    for (const next of [{ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }]) {
      const key = `${next.x},${next.y}`;
      if (!isInsideMap(next, ground) || seen.has(key) || !isSafe(next)) continue;
      seen.add(key);
      reached.push(next);
    }
  }
  return { safe, reached };
}

/** Errores típicos al editar terrain.json a mano */
export function terrainKindProblems(kinds: Terrain[]): string[] {
  return kinds.flatMap((kind) => [
    ...(kind.name ? [] : ['le falta `name`']),
    ...(typeof kind.symbol === 'string' && kind.symbol.length === 1 && kind.symbol !== FLOOR ? [] : [`\`symbol\` es una sola letra, distinta de "${FLOOR}"`]),
    ...(kinds.some((other) => other !== kind && other.symbol === kind.symbol) ? [`el símbolo "${kind.symbol}" está repetido`] : []),
    ...(kind.moveCost === undefined || (Number.isInteger(kind.moveCost) && kind.moveCost >= 1) ? [] : ['`moveCost` es un número entero desde 1']),
    ...(kind.blocksSight && !kind.blocksMovement ? ['si no deja ver, tampoco puede dejar pasar (`blocksMovement`)'] : []),
  ].map((problem) => `terrain.json, "${kind.id}": ${problem}`));
}

/** Errores de maps.json: además del formato, que se pueda ir a todas partes sin pisar lo que hace daño y que quepa la gente */
export function mapProblems(maps: { id: string; name: string; rows: string[] }[], kinds: Terrain[]): string[] {
  return maps.flatMap(({ id, name, rows }) => [...(name ? [] : ['le falta `name`']), ...rowsProblems(rows, kinds)].map((problem) => `maps.json, "${id}": ${problem}`));
}

/** Lo mismo, para las filas de un mapa cualquiera */
export function rowsProblems(rows: string[], kinds: Terrain[]): string[] {
  const wrong = terrainProblem(rows, kinds);
  if (wrong) return [wrong];
  const { safe, reached } = safeCells(new Ground(rows, kinds));
  const enough = (rows.length * rows[0].length) / 2;
  return [
    ...(safe.length >= enough ? [] : [`solo tiene ${safe.length} casillas donde estar a salvo: hacen falta ${enough}`]),
    ...(reached.length === safe.length ? [] : ['hay casillas a las que no se llega sin cruzar algo que hace daño']),
  ];
}

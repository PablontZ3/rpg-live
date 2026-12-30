/**
 * combat.terrain.ts — reglas puras del terreno del mapa: qué hay en cada casilla,
 * qué cuesta pisarla y qué se ve desde ella. Los tipos de terreno viven en
 * content/terrain.json y los mapas hechos, en content/maps.json.
 * Réplica en frontend/src/lib/terrain.ts: si cambia uno, cambia el otro.
 */
import { Cell, MAP_SIZE, isInsideMap } from './combat.grid';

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

  /** `ignores`: los terrenos que no afectan a quien se mueve (vuela, vive en la lava). No le dejan atravesar muros */
  constructor(private readonly rows: string[] | null, kinds: Terrain[], private readonly ignores: string[] = []) {
    this.kinds = new Map(rows ? kinds.map((k) => [k.symbol, k]) : []);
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
  if (!Array.isArray(rows) || rows.length !== MAP_SIZE || rows.some((r) => typeof r !== 'string' || r.length !== MAP_SIZE)) {
    return `El terreno del mapa debe tener ${MAP_SIZE} filas de ${MAP_SIZE} casillas.`;
  }
  const known = new Set([FLOOR, ...kinds.map((k) => k.symbol)]);
  if ((rows as string[]).some((row) => [...row].some((symbol) => !known.has(symbol)))) return 'El mapa tiene un terreno que no existe.';
  return null;
}

/** Un mapa sin nada pintado es un combate sin terreno */
export const isBare = (rows: string[]) => rows.every((row) => [...row].every((symbol) => symbol === FLOOR));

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
  const MIN_SAFE = 50;
  return maps.flatMap(({ id, name, rows }) => {
    const wrong = terrainProblem(rows, kinds);
    if (wrong) return [`maps.json, "${id}": ${wrong}`];
    const ground = new Ground(rows, kinds);
    const cells = Array.from({ length: MAP_SIZE ** 2 }, (_, i) => ({ x: i % MAP_SIZE, y: Math.floor(i / MAP_SIZE) }));
    const safe = cells.filter((c) => !ground.blocks(c) && !ground.harm(c));
    const reached = safe.slice(0, 1);
    const seen = new Set(reached.map((c) => `${c.x},${c.y}`));
    for (const { x, y } of reached) {
      for (const next of [{ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }]) {
        const key = `${next.x},${next.y}`;
        if (!isInsideMap(next) || seen.has(key) || ground.blocks(next) || ground.harm(next)) continue;
        seen.add(key);
        reached.push(next);
      }
    }
    return [
      ...(name ? [] : ['le falta `name`']),
      ...(safe.length >= MIN_SAFE ? [] : [`solo tiene ${safe.length} casillas donde estar a salvo: hacen falta ${MIN_SAFE}`]),
      ...(reached.length === safe.length ? [] : ['hay casillas a las que no se llega sin cruzar algo que hace daño']),
    ].map((problem) => `maps.json, "${id}": ${problem}`);
  });
}

import { Cell, cellToEnter, cellFarthestFrom, cellInRange, cellToFlee, cellToShoot, cellToward, isInsideMap, manhattan, nearestFreeCell, pathTo, placeCombatants, roomFor } from './combat.grid';
import { Ground, Terrain } from './combat.terrain';

const free = { standing: [], fallen: [] };
const at = (x: number, y: number) => ({ x, y });
const stepsBetween = (from: Cell, to: Cell, standing: Cell[]) => pathTo(from, to, { standing, fallen: [] })?.steps ?? null;

describe('caminos por el mapa', () => {
  const wall = Array.from({ length: 9 }, (_, y) => at(4, y)); // solo deja paso por abajo

  it('rodea a quien está en pie, y cuesta lo que se anda', () => {
    expect(stepsBetween(at(3, 5), at(5, 5), [])).toBe(2);
    expect(stepsBetween(at(3, 5), at(5, 5), [at(4, 5)])).toBe(4);
    expect(stepsBetween(at(3, 0), at(5, 0), wall)).toBe(20);
    expect(stepsBetween(at(3, 0), at(5, 0), [...wall, at(4, 9)])).toBeNull();
  });

  it('recorre lo justo para llegar a alcance', () => {
    expect(cellInRange(at(1, 1), at(1, 2), 1, free)).toMatchObject({ cell: at(1, 1), steps: 0 });
    expect(cellInRange(at(0, 0), at(5, 0), 3, { standing: [at(5, 0)], fallen: [] })).toMatchObject({ cell: at(2, 0), steps: 2 });
  });

  it('pasa sobre un caído, pero no acaba encima', () => {
    const step = cellInRange(at(0, 0), at(3, 0), 1, { standing: [at(3, 0), at(0, 1), at(1, 1)], fallen: [at(2, 0)] })!;
    expect(step.cell).not.toEqual(at(2, 0));
    expect(stepsBetween(at(0, 0), step.cell, [at(3, 0), at(0, 1), at(1, 1)])).toBe(step.steps);
  });

  it('se acerca lo que puede si no llega, o si el objetivo está rodeado', () => {
    const far = cellToward(at(0, 0), at(9, 9), 1, 4, { standing: [at(9, 9)], fallen: [] });
    expect(far.steps).toBe(4);
    expect(manhattan(far.cell, at(9, 9))).toBe(14);
    const ring = [at(5, 5), at(4, 5), at(6, 5), at(5, 4), at(5, 6)];
    expect(cellInRange(at(0, 5), at(5, 5), 1, { standing: ring, fallen: [] })).toBeNull();
    expect(manhattan(cellToward(at(0, 5), at(5, 5), 1, 9, { standing: ring, fallen: [] }).cell, at(5, 5))).toBe(2);
  });

  it('huye a donde la amenaza queda más lejos, sin atravesar a nadie', () => {
    expect(cellToFlee(at(1, 0), [at(0, 0)], 3, { standing: [at(0, 0)], fallen: [] }).steps).toBe(3);
    expect(cellToFlee(at(0, 0), [at(1, 0)], 5, { standing: [at(1, 0), at(0, 1)], fallen: [] })).toMatchObject({ cell: at(0, 0), steps: 0 });
  });
});

describe('cellToShoot', () => {
  it('se aleja lo que le deja su alcance', () => {
    const spot = cellToShoot(at(5, 0), at(3, 0), 5, [at(3, 0)], 10, free)!;
    expect(manhattan(spot.cell, at(3, 0))).toBe(5);
    expect(spot.steps).toBe(3);
  });

  it('se acerca si hace falta, y no elige nada si no llega', () => {
    expect(cellToShoot(at(9, 0), at(0, 0), 5, [at(0, 0)], 6, free)!.cell).toEqual(at(5, 0));
    expect(cellToShoot(at(9, 0), at(0, 0), 5, [at(0, 0)], 2, free)).toBeNull();
  });

  it('no se queda en una casilla ocupada', () => {
    const spot = cellToShoot(at(1, 0), at(0, 0), 2, [at(0, 0)], 1, { standing: [at(2, 0)], fallen: [at(1, 1)] })!;
    expect(spot).toMatchObject({ cell: at(1, 0), steps: 0 });
  });
});

describe('placeCombatants', () => {
  it('coloca a todos dentro del mapa sin repetir casilla, respetando las manuales', () => {
    const chars = Array.from({ length: 14 }, (_, i) => `c${i}`);
    const enemies = Array.from({ length: 35 }, (_, i) => `e${i}`);
    const cells = placeCombatants(chars, enemies, { c3: { x: 8, y: 0 }, e0: { x: 0, y: 0 }, e1: { x: 0, y: 0 }, c1: { x: 40, y: 2 } });
    expect(cells.c3).toEqual({ x: 8, y: 0 });
    expect(cells.e0).toEqual({ x: 0, y: 0 });
    expect(Object.values(cells).every((c) => isInsideMap(c))).toBe(true);
    expect(new Set(Object.values(cells).map((c) => `${c.x},${c.y}`)).size).toBe(49);
  });
});

describe('cellToEnter', () => {
  it('entra por el borde, lejos de todos y sin pisar a nadie', () => {
    expect(cellToEnter([at(0, 0)], [at(0, 0)])).toEqual(at(9, 9));
    expect(cellToEnter([at(0, 0)], [at(0, 0), at(9, 9)])).not.toEqual(at(9, 9));
    const { x, y } = cellToEnter([at(5, 5)], [at(5, 5)])!;
    expect([x, y].some((n) => n === 0 || n === 9)).toBe(true);
  });

  it('no entra en una zona cerrada por muros', () => {
    const wall: Terrain = { id: 'wall', name: 'Muro', symbol: '#', blocksMovement: true } as any;
    const rows = ['......#.', '......#.', '......#.', '......#.', '......#.', '......#.', '......#.', '......#.'];
    expect(cellToEnter([at(0, 0)], [at(0, 0)], new Ground(rows, [wall]))!.x).toBeLessThan(6);
  });
});

describe('cellFarthestFrom', () => {
  it('escapa a la esquina opuesta', () => {
    expect(cellFarthestFrom([{ x: 0, y: 0 }], [{ x: 0, y: 0 }])).toEqual({ x: 9, y: 9 });
  });

  it('elige otra si esa casilla está ocupada', () => {
    const cell = cellFarthestFrom([{ x: 0, y: 0 }], [{ x: 0, y: 0 }, { x: 9, y: 9 }])!;
    expect(manhattan(cell, { x: 0, y: 0 })).toBe(17);
  });
});

describe('caminos con terreno', () => {
  const kinds: Terrain[] = [
    { id: 'wall', symbol: '#', name: 'Muro', blocksMovement: true, blocksSight: true },
    { id: 'water', symbol: '~', name: 'Agua', moveCost: 2, disadvantage: true },
    { id: 'lava', symbol: '!', name: 'Lava', damage: { value: 3 } },
  ];
  /** Las primeras filas; el resto, suelo */
  const on = (rows: string[], ignores: string[] = []) => ({ standing: [], fallen: [], ground: new Ground(Array.from({ length: 10 }, (_, y) => (rows[y] ?? '').padEnd(10, '.')), kinds, ignores) });

  it('rodea los muros y paga el agua doble', () => {
    expect(pathTo(at(0, 0), at(2, 0), on(['.#', '.#']))!.steps).toBe(6);
    expect(pathTo(at(0, 0), at(2, 0), on(['.~', '.~', '.~']))!.steps).toBe(3);
    expect(pathTo(at(0, 0), at(2, 0), on(['.~'], ['water']))!.steps).toBe(2);
    expect(pathTo(at(0, 0), at(1, 0), on(['.#']))).toBeNull();
  });

  it('esquiva la lava si le llega el movimiento, y si no, la cruza', () => {
    const lava = on(['.!', '.!']);
    expect(pathTo(at(0, 0), at(2, 0), lava, 6)).toMatchObject({ steps: 6, harms: 0 });
    expect(pathTo(at(0, 0), at(2, 0), lava, 5)).toMatchObject({ steps: 2, harms: 1 });
    expect(pathTo(at(0, 0), at(2, 0), lava, 1)).toMatchObject({ steps: 2 }); // no llega: lo que le costaría como poco
  });

  it('para disparar busca una casilla con el tiro limpio', () => {
    const wall = on(['..#']);
    expect(cellInRange(at(0, 0), at(4, 0), 6, wall)!.cell).not.toEqual(at(0, 0));
    expect(cellInRange(at(0, 0), at(4, 0), 6, wall)!.steps).toBeLessThanOrEqual(2);
  });

  it('ataca desde tierra firme si le llega el movimiento', () => {
    const river = { ...on(['..~.', '..~.']), standing: [at(3, 0)] };
    expect(cellInRange(at(0, 0), at(3, 0), 1, river, { movement: 6 })!.cell).toEqual(at(3, 1));
    expect(cellInRange(at(0, 0), at(3, 0), 1, river, { movement: 3 })!.cell).toEqual(at(2, 0));
  });

  it('la IA rodea la lava aunque tarde más, y no se para en ella salvo que no haya otra', () => {
    const partial = on(Array(9).fill('...!'));
    expect(cellToward(at(2, 0), at(5, 0), 1, 4, partial)).toMatchObject({ steps: 4, harms: 0 });
    const across = on(Array(10).fill('..!!'));
    expect(cellToward(at(0, 0), at(6, 0), 1, 3, across).cell).toEqual(at(1, 0)); // espera en la orilla
    expect(cellToward(at(1, 0), at(6, 0), 1, 1, across).cell).toEqual(at(2, 0)); // no hay otra
    expect(cellToward(at(1, 0), at(6, 0), 1, 4, across)).toMatchObject({ cell: at(5, 0), harms: 2 });
  });

  it('quien huye o guarda la distancia no se mete en la lava, y si está en ella, sale', () => {
    const lava = on(['.!!!!!!!!!', '!!!!!!!!!!']);
    expect(cellToFlee(at(0, 0), [at(0, 5)], 5, lava).cell).toEqual(at(0, 0));
    expect(cellToFlee(at(0, 0), [at(5, 0)], 1, on(['!'])).cell).not.toEqual(at(0, 0));
  });

  it('nadie aparece dentro de un muro ni en la lava, ni al otro lado', () => {
    const { ground } = on(Array(10).fill('.#.'));
    expect(nearestFreeCell(at(0, 0), [at(0, 0)], ground)).toEqual(at(0, 1));
    const cells = Object.values(placeCombatants(['a', 'b', 'c'], ['x', 'y'], { a: at(1, 0) }, () => 0.5, on(Array(10).fill('!#.!!..~#!')).ground));
    expect(cells.every((c) => ['.', '~'].includes('!#.!!..~#!'[c.x]))).toBe(true);
    expect(cells[0].x).toBe(2); // donde la puso el máster hay un muro
  });
});

describe('cuántos caben en el mapa', () => {
  const wall: Terrain = { id: 'muro', symbol: '#', name: 'Muro', blocksMovement: true } as Terrain;

  it('cuenta las casillas en las que puede haber alguien', () => {
    expect(roomFor()).toBe(100);
    expect(roomFor(new Ground(['.#.', '...'], [wall]))).toBe(5);
  });
});

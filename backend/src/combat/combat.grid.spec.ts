import { cellFarthestFrom, cellInRange, cellToFlee, cellToShoot, cellToward, isInsideMap, manhattan, placeCombatants, stepsBetween } from './combat.grid';

const free = { standing: [], fallen: [] };
const at = (x: number, y: number) => ({ x, y });

describe('caminos por el mapa', () => {
  const wall = Array.from({ length: 9 }, (_, y) => at(4, y)); // solo deja paso por abajo

  it('rodea a quien está en pie, y cuesta lo que se anda', () => {
    expect(stepsBetween(at(3, 5), at(5, 5), [])).toBe(2);
    expect(stepsBetween(at(3, 5), at(5, 5), [at(4, 5)])).toBe(4);
    expect(stepsBetween(at(3, 0), at(5, 0), wall)).toBe(20);
    expect(stepsBetween(at(3, 0), at(5, 0), [...wall, at(4, 9)])).toBeNull();
  });

  it('recorre lo justo para llegar a alcance', () => {
    expect(cellInRange(at(1, 1), at(1, 2), 1, free)).toEqual({ cell: at(1, 1), steps: 0 });
    expect(cellInRange(at(0, 0), at(5, 0), 3, { standing: [at(5, 0)], fallen: [] })).toEqual({ cell: at(2, 0), steps: 2 });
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
    expect(cellToFlee(at(0, 0), [at(1, 0)], 5, { standing: [at(1, 0), at(0, 1)], fallen: [] })).toEqual({ cell: at(0, 0), steps: 0 });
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
    expect(spot).toEqual({ cell: at(1, 0), steps: 0 });
  });
});

describe('placeCombatants', () => {
  it('coloca a todos dentro del mapa sin repetir casilla, respetando las manuales', () => {
    const chars = Array.from({ length: 14 }, (_, i) => `c${i}`);
    const enemies = Array.from({ length: 35 }, (_, i) => `e${i}`);
    const cells = placeCombatants(chars, enemies, { c3: { x: 8, y: 0 }, e0: { x: 0, y: 0 }, e1: { x: 0, y: 0 }, c1: { x: 40, y: 2 } });
    expect(cells.c3).toEqual({ x: 8, y: 0 });
    expect(cells.e0).toEqual({ x: 0, y: 0 });
    expect(Object.values(cells).every(isInsideMap)).toBe(true);
    expect(new Set(Object.values(cells).map((c) => `${c.x},${c.y}`)).size).toBe(49);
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

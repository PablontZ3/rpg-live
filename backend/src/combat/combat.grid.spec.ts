import { bestCellToward, cellFarthestFrom, isInsideMap, manhattan, placeCombatants } from './combat.grid';

describe('bestCellToward', () => {
  it('se queda quieto si ya está a alcance', () => {
    expect(bestCellToward({ x: 1, y: 1 }, { x: 1, y: 2 }, 1, 5, [])).toEqual({ x: 1, y: 1 });
  });

  it('recorre lo justo para llegar a alcance', () => {
    const cell = bestCellToward({ x: 0, y: 0 }, { x: 5, y: 0 }, 3, 10, [{ x: 5, y: 0 }]);
    expect(cell).toEqual({ x: 2, y: 0 });
  });

  it('se acerca lo que puede si no llega', () => {
    const cell = bestCellToward({ x: 0, y: 0 }, { x: 9, y: 9 }, 1, 4, [{ x: 9, y: 9 }]);
    expect(manhattan(cell, { x: 9, y: 9 })).toBe(14);
  });

  it('nunca acaba en una casilla ocupada', () => {
    const occupied = [{ x: 5, y: 5 }, { x: 4, y: 5 }, { x: 5, y: 4 }, { x: 5, y: 6 }];
    expect(bestCellToward({ x: 0, y: 5 }, { x: 5, y: 5 }, 1, 20, occupied)).toEqual({ x: 6, y: 5 });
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

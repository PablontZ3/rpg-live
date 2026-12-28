import { describeDice, parseDice } from './dice.rules';

describe('tiradas a mano', () => {
  it.each([
    ['/d20', { count: 1, sides: 20, modifier: 0 }],
    ['3d8+2', { count: 3, sides: 8, modifier: 2 }],
    ['/2D6 - 1', { count: 2, sides: 6, modifier: -1 }],
  ])('entiende %s', (command, expected) => expect(parseDice(command)).toEqual(expected));

  it.each(['/hola', '/d7', '/0d6', '/21d6', '/999d999', '/d20+', '/1d6+1d4', ''])('rechaza "%s"', (command) => {
    expect(parseDice(command)).toHaveProperty('error');
  });

  it('enseña lo que ha salido en cada dado', () => {
    expect(describeDice({ count: 1, sides: 20, modifier: 0 }, [14])).toBe('d20');
    expect(describeDice({ count: 3, sides: 8, modifier: 2 }, [4, 7, 1])).toBe('3d8+2 (4 + 7 + 1)');
    expect(describeDice({ count: 1, sides: 20, modifier: -1 }, [9])).toBe('d20−1 (9)');
  });
});

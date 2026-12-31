import { recovered, restedVitals } from './rest.rules';

const max = { hp: 41, mp: 10 };

describe('descansos', () => {
  it('el largo lo devuelve todo, también a un caído', () => {
    expect(restedVitals('long', { hp: 0, mp: 0 }, max)).toEqual(max);
  });

  it('el corto devuelve la mitad del máximo, sin pasarse', () => {
    expect(restedVitals('short', { hp: 5, mp: 8 }, max)).toEqual({ hp: 26, mp: 10 });
  });

  it('el corto no levanta a un caído', () => {
    expect(restedVitals('short', { hp: 0, mp: 0 }, max)).toEqual({ hp: 0, mp: 5 });
  });
});

it('al volver en sí tras una derrota nadie pierde vida', () => {
  expect([recovered(0, 41, 0.25), recovered(30, 41, 0.25)]).toEqual([11, 30]);
});
